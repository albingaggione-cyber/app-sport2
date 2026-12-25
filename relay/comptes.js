// Comptes d'AT coach : qui a quel code, quel rôle, ce qu'il a dépensé, ses données enregistrées et le cap du club.
// Tout tient dans un seul Durable Object (base SQLite, stockée dans l'UE), créé par `wrangler deploy`.
// Un seul objet, et tout ce qui suit la lecture de la demande se fait d'un trait (sans await) : pas d'écriture perdue quand
// deux téléphones envoient en même temps.
// Rôles : athlete (ses données), club (coachs et dirigeants : publient le cap, voient des totaux), admin (gère les comptes).
// Aucune route ne rend les données d'un autre, même à l'admin : il peut seulement remettre un enregistrement d'avant. Mais il
// crée les codes, donc il pourrait ouvrir un compte à la place de la personne : c'est dit dans l'accord.

const SCHEMA = `
CREATE TABLE IF NOT EXISTS personnes (
  id TEXT PRIMARY KEY, nom TEXT NOT NULL UNIQUE, code TEXT NOT NULL UNIQUE, role TEXT NOT NULL, plafond REAL NOT NULL,
  actif INTEGER NOT NULL DEFAULT 1, cree TEXT NOT NULL, vu TEXT, etat TEXT, erreur TEXT,
  accord TEXT, version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS importes (code TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS depenses (personne TEXT, mois TEXT, usd REAL NOT NULL, PRIMARY KEY (personne, mois));
CREATE TABLE IF NOT EXISTS donnees (personne TEXT, version INTEGER, date TEXT NOT NULL, contenu TEXT NOT NULL, garde INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (personne, version));
CREATE TABLE IF NOT EXISTS directives (id INTEGER PRIMARY KEY AUTOINCREMENT, auteur TEXT NOT NULL, texte TEXT NOT NULL, debut TEXT NOT NULL, fin TEXT NOT NULL, publie TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
`;

const ROLES = ['athlete', 'club', 'admin'];
/** Jours de retour en arrière gardés pour chaque personne (un enregistrement par jour) */
const JOURS_GARDES = 14;
/** Une ligne SQLite de Durable Object est limitée à 2 Mo */
const TAILLE_MAX = 1_800_000;
const CAPS_MAX = 5;

/** Un seul coach pour tous, réglé dans wrangler.toml */
export const coachUnique = (env) => env.COACH_UNIQUE === '1';

const mois = () => new Date().toISOString().slice(0, 7);
const ilYA = (jours) => new Date(Date.now() - jours * 864e5).toISOString();
const court = (v, n) => String(v ?? '').trim().slice(0, n);
/** Nom ou directive : part dans le contexte du coach IA de chacun, donc une seule ligne, sans balise ni guillemet qui la referme */
const uneLigne = (v, n) => court(String(v ?? '').replace(/[<>«»\s]+/g, ' '), n);
/** L'entrée d'un code dans RELAY_CODES, ou null (« constructor » n'est pas un code) */
const deRelayCodes = (env, code) => {
  const codes = JSON.parse(env.CODES || '{}');
  return Object.hasOwn(codes, code) ? codes[code] : null;
};
const estJour = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Les codes ne sont jamais gardés en clair. Tirés au hasard (60 bits), une empreinte simple suffit. */
async function empreinte(code) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Code d'accès lisible, sans caractères qui se confondent (0 et o, 1 et l) : « k3fd-9xwm-7tqe » */
function nouveauCode() {
  const A = '23456789abcdefghijkmnpqrstuvwxyz'; // 32 caractères : 5 bits chacun, sans biais
  return [...crypto.getRandomValues(new Uint8Array(12))].map((b, i) => (i && i % 4 === 0 ? '-' : '') + A[b & 31]).join('');
}

const rep = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const refus = (status, message) => rep({ type: 'error', error: { type: 'comptes', message } }, status);

export class Comptes {
  constructor(ctx, env) {
    this.stockage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.env = env;
    ctx.blockConcurrencyWhile(() => this.importer());
  }

  tous(q, ...v) {
    return this.sql.exec(q, ...v).toArray();
  }
  un(q, ...v) {
    return this.tous(q, ...v)[0];
  }

  /**
   * Reprend chaque code de RELAY_CODES une seule fois (les testeurs d'avant les comptes), avec la dépense du mois
   * gardée dans le KV. Un nom déjà connu avec un code nouveau = son code est remplacé. Un code changé ou supprimé
   * dans l'app ne revient donc jamais. Sortie de secours d'Albin : un code nouveau à son nom, ou « admin » ajouté au
   * sien, lui rend ses droits au déploiement suivant.
   */
  async importer() {
    this.sql.exec(SCHEMA);
    if (!(await this.stockage.getAlarm())) await this.stockage.setAlarm(Date.now() + 7 * 864e5);
    for (const [code, v] of Object.entries(JSON.parse(this.env.CODES || '{}'))) {
      const h = await empreinte(code);
      const cle = v.admin ? `${h}:admin` : h;
      if (this.un('SELECT 1 FROM importes WHERE code = ?', cle)) continue;
      const usd = Number((await this.env.SPEND?.get(`${mois()}:${v.nom}`)) ?? 0);
      const connu = this.un('SELECT id FROM personnes WHERE nom = ?', v.nom);
      if (connu) this.sql.exec('UPDATE personnes SET code = ? WHERE id = ?', h, connu.id);
      else {
        const id = this.ajouter(v.nom, h, v.admin ? 'admin' : 'athlete', Number(v.plafond ?? 10));
        if (usd) this.depenser(id, usd);
      }
      if (v.admin) this.sql.exec("UPDATE personnes SET role = 'admin', actif = 1 WHERE nom = ?", v.nom);
      for (const c of new Set([h, cle])) this.sql.exec('INSERT OR IGNORE INTO importes (code) VALUES (?)', c);
    }
  }

  /** Une fois par semaine : les données plus ouvertes depuis un an sont effacées (promesse faite dans l'accord) */
  async alarm() {
    for (const x of this.tous('SELECT id FROM personnes WHERE accord IS NOT NULL AND coalesce(vu, cree) < ?', ilYA(365))) this.effacer(x.id);
    await this.stockage.setAlarm(Date.now() + 7 * 864e5);
  }

  ajouter(nom, h, role, plafond) {
    const id = crypto.randomUUID();
    this.sql.exec('INSERT INTO personnes (id, nom, code, role, plafond, cree) VALUES (?, ?, ?, ?, ?, ?)', id, nom, h, role, plafond, new Date().toISOString());
    return id;
  }

  depense(id) {
    return this.un('SELECT usd FROM depenses WHERE personne = ? AND mois = ?', id, mois())?.usd ?? 0;
  }
  /**
   * Budget du mois. Coach unique : doublé le premier mois, celui où l'on fait connaissance avec le grand coach.
   * Compte créé dans les 15 derniers jours d'un mois : le mois suivant compte aussi comme le premier.
   */
  budget(p) {
    const debut = new Date(`${mois()}-01T00:00:00Z`).getTime() - 15 * 864e5;
    return p.plafond * (coachUnique(this.env) && p.role !== 'admin' && Date.parse(p.cree) >= debut ? 2 : 1);
  }
  depenser(id, usd) {
    this.sql.exec('INSERT INTO depenses (personne, mois, usd) VALUES (?, ?, max(0, ?)) ON CONFLICT DO UPDATE SET usd = max(0, usd + ?)', id, mois(), usd, usd);
  }

  /** La personne derrière un code, ou undefined */
  async personne(code) {
    return code ? this.un('SELECT * FROM personnes WHERE code = ? AND actif = 1', await empreinte(code)) : undefined;
  }

  async fetch(req) {
    const { pathname: chemin, searchParams } = new URL(req.url);
    // Appels du relais lui-même. Le Worker n'envoie ici que /v1/compte/*, donc personne ne les atteint de l'extérieur.
    if (chemin === '/interne/qui') return rep(await this.qui((await req.json()).code));
    if (chemin === '/interne/depense') return rep(this.compter(await req.json()));

    let p = await this.personne(req.headers.get('x-api-key'));
    const inconnu = () => refus(401, "Code d'accès inconnu. Recopie-le, tirets compris.");
    if (!p) return inconnu();
    // L'app dit à quel compte l'appareil est relié : après un changement de code, ses données n'iraient pas chez quelqu'un d'autre
    const relie = searchParams.get('compte');
    if (relie && relie !== p.id) return refus(403, "Ce code est celui d'un autre compte : l'enregistrement est arrêté sur cet appareil. Tes données restent ici.");
    if (Number(req.headers.get('content-length') ?? 0) > TAILLE_MAX * 1.5) return refus(413, 'Trop de données pour être enregistrées.');
    const corps = ['POST', 'PUT'].includes(req.method) ? await req.json().catch(() => null) : {};
    if (!corps || typeof corps !== 'object') return refus(400, 'Demande illisible.');
    // Relu : pendant l'arrivée des données, un autre appareil a pu enregistrer, tout effacer, ou l'admin changer le code
    p = this.un('SELECT * FROM personnes WHERE id = ? AND code = ? AND actif = 1', p.id, p.code);
    if (!p) return inconnu();
    return this.route(p, req.method, chemin.slice('/v1/compte/'.length).split('/'), corps);
  }

  route(p, methode, [quoi, cible, action], corps) {
    const r = `${methode} ${quoi}`;
    // ---------- Chacun, pour lui-même ----------
    if (r === 'POST moi') return this.moi(p, corps);
    if (r === 'POST accord') {
      this.sql.exec('UPDATE personnes SET accord = ? WHERE id = ?', new Date().toISOString(), p.id);
      return rep({ ok: true });
    }
    if (r === 'GET donnees') return this.lire(p);
    if (r === 'PUT donnees') return this.ecrire(p, corps);
    if (r === 'DELETE donnees') {
      this.effacer(p.id);
      return rep({ ok: true });
    }
    if (r === 'GET jours') return rep(this.jours(p.id));
    if (r === 'POST revenir') return this.revenir(p.id, corps.version);

    // ---------- Coachs, dirigeants et admin : le cap du club ----------
    if (['club', 'directives'].includes(quoi)) {
      if (p.role === 'athlete') return refus(403, 'Réservé aux coachs et dirigeants du club.');
      if (r === 'GET club') return rep({ directives: this.caps(ilYA(60)), totaux: this.totaux() });
      if (r === 'POST directives') return this.publier(p, corps);
      if (r === 'DELETE directives') {
        this.sql.exec('DELETE FROM directives WHERE id = ?', Number(cible));
        return rep({ ok: true });
      }
    }

    // ---------- Admin : la semaine type du club ----------
    if (r === 'PUT semaine') return p.role === 'admin' ? this.changerSemaine(corps) : refus(403, "Réservé à l'admin.");

    // ---------- Admin : les comptes ----------
    if (quoi === 'personnes') {
      if (p.role !== 'admin') return refus(403, "Réservé à l'admin.");
      if (!cible) return methode === 'GET' ? rep(this.liste()) : methode === 'POST' ? this.creer(corps) : refus(404, 'Inconnu.');
      const qui = this.un('SELECT * FROM personnes WHERE id = ?', cible);
      if (!qui) return refus(404, "Ce compte n'existe plus.");
      if (methode === 'GET' && action === 'jours') return rep(this.jours(qui.id));
      if (methode === 'POST' && action === 'revenir') return this.revenir(qui.id, corps.version);
      if (methode === 'POST' && !action) return this.modifier(p, qui, corps);
      if (methode === 'DELETE' && !action) {
        if (qui.id === p.id) return refus(400, 'Tu ne peux pas supprimer ton propre compte admin.');
        this.effacer(qui.id);
        this.sql.exec('DELETE FROM depenses WHERE personne = ?', qui.id);
        this.sql.exec('DELETE FROM personnes WHERE id = ?', qui.id);
        return this.effacerRemarques(qui.nom).then(() => rep({ ok: true }));
      }
    }
    return refus(404, 'Inconnu.');
  }

  /** À chaque ouverture de l'app : l'état technique arrive, le compte et le cap du club repartent */
  moi(p, c) {
    const etat = { version: court(c.version, 20), plateforme: court(c.plateforme, 10), intervals: !!c.intervals, epeak: !!c.epeak, erreur: court(c.erreur, 200) };
    this.sql.exec('UPDATE personnes SET vu = ?, etat = ? WHERE id = ?', new Date().toISOString(), JSON.stringify(etat), p.id);
    return rep({ id: p.id, nom: p.nom, role: p.role, plafond: this.budget(p), coachUnique: coachUnique(this.env), depense: this.depense(p.id), accord: p.accord, version: p.version, enregistre: this.dernier(p.id), caps: this.caps(new Date().toISOString()), semaine: this.semaine() });
  }

  // ---------- Données enregistrées ----------

  dernier(id) {
    return this.un('SELECT version, date FROM donnees WHERE personne = ? ORDER BY version DESC LIMIT 1', id) ?? null;
  }
  jours(id) {
    return this.tous('SELECT version, date, length(contenu) AS taille FROM donnees WHERE personne = ? ORDER BY version DESC', id);
  }
  lire(p) {
    const d = this.un('SELECT version, date, contenu FROM donnees WHERE personne = ? ORDER BY version DESC LIMIT 1', p.id);
    return d ? rep(d) : refus(404, "Ce compte n'a pas encore de données.");
  }

  /** L'app dit de quelle version elle part : si une autre est arrivée entre-temps, refus (409) et l'app réunit les deux */
  ecrire(p, { version, contenu }) {
    if (!p.accord) return refus(403, "L'enregistrement a été arrêté depuis un autre appareil. Tes données restent ici.");
    if (typeof contenu !== 'string' || !contenu.startsWith('{')) return refus(400, 'Données illisibles.');
    if (new TextEncoder().encode(contenu).length > TAILLE_MAX) return refus(413, 'Trop de données pour être enregistrées.');
    if (version !== p.version) return refus(409, 'Un autre appareil a enregistré entre-temps.');
    const date = new Date().toISOString();
    const d = this.un('SELECT version, date, garde FROM donnees WHERE personne = ? ORDER BY version DESC LIMIT 1', p.id);
    // Le même jour, on remplace ; un nouveau jour (ou un enregistrement à garder) ajoute une ligne
    if (d && !d.garde && d.date.slice(0, 10) === date.slice(0, 10)) this.sql.exec('DELETE FROM donnees WHERE personne = ? AND version = ?', p.id, d.version);
    this.poser(p.id, version + 1, date, contenu);
    return rep({ version: version + 1 });
  }
  poser(id, version, date, contenu) {
    this.sql.exec('INSERT INTO donnees (personne, version, date, contenu) VALUES (?, ?, ?, ?)', id, version, date, contenu);
    this.sql.exec('UPDATE personnes SET version = ? WHERE id = ?', version, id);
    const garder = 'SELECT version FROM donnees WHERE personne = ? AND date >= ? ORDER BY version DESC LIMIT ?';
    this.sql.exec(`DELETE FROM donnees WHERE personne = ? AND version NOT IN (${garder})`, id, id, ilYA(JOURS_GARDES), JOURS_GARDES * 2);
  }

  /** Remet un enregistrement d'avant. L'état remplacé est gardé : on peut toujours revenir dessus. */
  revenir(id, version) {
    const ancien = this.un('SELECT contenu FROM donnees WHERE personne = ? AND version = ?', id, Number(version));
    const p = this.un('SELECT version, accord FROM personnes WHERE id = ?', id);
    if (!ancien || !p.accord) return refus(404, "Cet enregistrement n'existe plus.");
    this.sql.exec('UPDATE donnees SET garde = 1 WHERE personne = ?', id);
    this.poser(id, p.version + 1, new Date().toISOString(), ancien.contenu);
    return rep({ version: p.version + 1 });
  }

  /** Le compteur de version reste : un appareil encore relié ne peut pas confondre avec un enregistrement futur */
  effacer(id) {
    this.sql.exec('DELETE FROM donnees WHERE personne = ?', id);
    this.sql.exec('UPDATE personnes SET accord = NULL WHERE id = ?', id);
  }

  /** Les remarques envoyées par une personne supprimée (gardées dans le KV sous « remarque:date:nom ») */
  async effacerRemarques(nom) {
    const { keys } = await this.env.SPEND.list({ prefix: 'remarque:' });
    await Promise.all(keys.filter((k) => k.name.endsWith(`Z:${nom}`)).map((k) => this.env.SPEND.delete(k.name)));
  }

  // ---------- Cap du club ----------

  caps(depuis) {
    return this.tous('SELECT * FROM directives WHERE fin >= ? ORDER BY debut, id', depuis.slice(0, 10));
  }
  publier(p, c) {
    const texte = uneLigne(c.texte, 400);
    if (texte.length < 10) return refus(400, 'Écris une consigne un peu plus précise.');
    if (!estJour(c.debut) || !estJour(c.fin) || c.fin < c.debut) return refus(400, 'Il faut une date de début et une date de fin.');
    if (Date.parse(c.fin) - Date.parse(c.debut) > 366 * 864e5) return refus(400, 'Une directive dure un an au plus.');
    if (this.caps(new Date().toISOString()).length >= CAPS_MAX) return refus(400, `${CAPS_MAX} directives au plus en même temps : retire-en une d'abord.`);
    this.sql.exec('INSERT INTO directives (auteur, texte, debut, fin, publie) VALUES (?, ?, ?, ?, ?)', p.nom, texte, c.debut, c.fin, new Date().toISOString());
    return rep({ ok: true });
  }
  /** Créneaux habituels du club, ou null tant que l'admin n'a rien changé (l'app a les siens) */
  semaine() {
    const x = this.un("SELECT valeur FROM reglages WHERE cle = 'semaine'");
    return x ? JSON.parse(x.valeur) : null;
  }
  /** Part dans l'app et le contexte du coach IA de chacun : seuls les champs connus sont gardés, vérifiés un à un */
  changerSemaine(c) {
    if (!Array.isArray(c.creneaux) || !Array.isArray(c.fermetures) || c.creneaux.length > 40 || c.fermetures.length > 20) return refus(400, 'Semaine illisible.');
    const heure = (h) => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
    const sport = (s) => ['swim', 'bike', 'run', 'strength'].includes(s);
    if (!c.creneaux.every((x) => x && [1, 2, 3, 4, 5, 6, 7].includes(x.jour) && sport(x.sport) && heure(x.debut) && heure(x.fin) && x.debut < x.fin)) return refus(400, 'Un créneau est incomplet.');
    if (!c.fermetures.every((x) => x && estJour(x.debut) && estJour(x.fin) && x.debut <= x.fin && (x.sport === undefined || sport(x.sport)))) return refus(400, 'Une fermeture est incomplète.');
    const semaine = {
      creneaux: c.creneaux.map((x) => ({ jour: x.jour, debut: x.debut, fin: x.fin, sport: x.sport, lieu: uneLigne(x.lieu, 60) })),
      fermetures: c.fermetures.map((x) => ({ debut: x.debut, fin: x.fin, ...(x.sport ? { sport: x.sport } : {}) })),
    };
    this.sql.exec("INSERT INTO reglages (cle, valeur) VALUES ('semaine', ?) ON CONFLICT DO UPDATE SET valeur = excluded.valeur", JSON.stringify(semaine));
    return rep({ ok: true });
  }
  totaux() {
    return this.un(
      'SELECT count(*) AS comptes, coalesce(sum(vu >= ?), 0) AS actifs, coalesce(sum(accord IS NOT NULL), 0) AS enregistrent, (SELECT coalesce(sum(usd), 0) FROM depenses WHERE mois = ?) AS depense FROM personnes WHERE actif = 1',
      ilYA(7),
      mois(),
    );
  }

  // ---------- Espace admin ----------

  liste() {
    return this.tous('SELECT id, nom, role, plafond, actif, cree, vu, etat, erreur, accord FROM personnes ORDER BY nom COLLATE NOCASE').map((x) => ({
      ...x,
      budget: this.budget(x),
      actif: !!x.actif,
      etat: x.etat ? JSON.parse(x.etat) : null,
      erreur: x.erreur ? JSON.parse(x.erreur) : null,
      depense: this.depense(x.id),
      enregistre: this.dernier(x.id),
    }));
  }
  async creer(c) {
    const nom = uneLigne(c.nom, 40);
    if (!nom) return refus(400, 'Il faut un nom.');
    if (!ROLES.includes(c.role)) return refus(400, 'Rôle inconnu.');
    const plafond = Number(c.plafond);
    if (!(plafond >= 0 && plafond <= 100)) return refus(400, 'Plafond entre 0 et 100 $.');
    const code = nouveauCode();
    const h = await empreinte(code);
    if (this.un('SELECT 1 FROM personnes WHERE nom = ? COLLATE NOCASE', nom)) return refus(400, `« ${nom} » existe déjà : ajoute une initiale.`);
    return rep({ id: this.ajouter(nom, h, c.role, plafond), code });
  }
  async modifier(moi, qui, c) {
    if (qui.id === moi.id && (c.role !== undefined || c.actif !== undefined)) return refus(400, 'Tu ne peux pas te retirer tes propres droits.');
    if (c.role !== undefined && !ROLES.includes(c.role)) return refus(400, 'Rôle inconnu.');
    if (c.plafond !== undefined && !(Number(c.plafond) >= 0 && Number(c.plafond) <= 100)) return refus(400, 'Plafond entre 0 et 100 $.');
    const code = c.nouveauCode ? nouveauCode() : null;
    const h = code && (await empreinte(code));
    if (c.role !== undefined) this.sql.exec('UPDATE personnes SET role = ? WHERE id = ?', c.role, qui.id);
    if (c.plafond !== undefined) this.sql.exec('UPDATE personnes SET plafond = ? WHERE id = ?', Number(c.plafond), qui.id);
    if (c.actif !== undefined) this.sql.exec('UPDATE personnes SET actif = ? WHERE id = ?', c.actif ? 1 : 0, qui.id);
    if (h) this.sql.exec('UPDATE personnes SET code = ? WHERE id = ?', h, qui.id);
    return rep({ ok: true, code });
  }

  // ---------- Appels du relais ----------

  async qui(code) {
    const p = await this.personne(code);
    return p ? { id: p.id, nom: p.nom, plafond: this.budget(p), role: p.role, admin: p.role === 'admin' } : null;
  }
  /** reserve : refuse si le plafond (plus la marge) est déjà atteint, sinon compte tout de suite. Sinon ajoute l'écart (négatif possible). */
  compter({ id, usd, reserve, marge = 0, erreur }) {
    if (erreur) this.sql.exec('UPDATE personnes SET erreur = ? WHERE id = ?', JSON.stringify({ date: new Date().toISOString(), texte: court(erreur, 200) }), id);
    const p = reserve && this.un('SELECT plafond, role, cree FROM personnes WHERE id = ?', id);
    if (reserve && (!p || this.depense(id) >= this.budget(p) + marge)) return { ok: false };
    if (usd) this.depenser(id, usd);
    return { ok: true };
  }
}

// ---------- Ce que le relais utilise (index.js). Sans le Durable Object, tout retombe sur RELAY_CODES et le KV. ----------

const base = (env) => {
  const eu = env.COMPTES.jurisdiction('eu');
  return eu.get(eu.idFromName('club'));
};
const appel = async (env, chemin, corps) => {
  const r = await base(env).fetch(`https://comptes/interne/${chemin}`, { method: 'POST', body: JSON.stringify(corps) });
  if (!r.ok) throw new Error(`comptes ${r.status}`);
  return r.json();
};

/** Routes /v1/compte/* */
export function comptes(req, env) {
  return env.COMPTES ? base(env).fetch(req) : refus(404, 'Les comptes ne sont pas encore ouverts.');
}

/** La personne derrière un code : { nom, plafond, admin, id, role }, ou null */
export async function qui(env, code) {
  const secours = () => deRelayCodes(env, code);
  if (!env.COMPTES) return secours();
  // shortcut: base en panne = on accepte les codes de RELAY_CODES pour que le coach réponde quand même (un code bloqué
  // depuis l'app repasserait pendant la panne, limité par son plafond) ; à fermer si les comptes deviennent payants.
  return appel(env, 'qui', { code }).catch(secours);
}

/** Compte un coût estimé avant l'appel à Claude ; false = plafond du mois atteint */
export async function reserver(env, who, usd, marge = 0) {
  if (who.id) return (await appel(env, 'depense', { id: who.id, usd, marge, reserve: true })).ok;
  const cle = `${mois()}:${who.nom}`;
  const deja = Number((await env.SPEND.get(cle)) ?? 0);
  if (deja >= Number(who.plafond ?? 10) + marge) return false;
  await env.SPEND.put(cle, String(deja + usd));
  return true;
}

/** Remplace l'estimation par le coût réel (écart, négatif possible), et note une erreur de Claude pour l'espace admin */
export async function corriger(env, who, usd, erreur) {
  if (who.id) return void (await appel(env, 'depense', { id: who.id, usd, erreur }));
  const cle = `${mois()}:${who.nom}`;
  await env.SPEND.put(cle, String(Math.max(0, Number((await env.SPEND.get(cle)) ?? 0) + usd)));
}
