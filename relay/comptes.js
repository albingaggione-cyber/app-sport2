import { chiffrer, dechiffrer, envoyerNumero, mailOuvert } from './coffre.js';

// Comptes d'AT coach : qui a quel code, quel rôle, ce qu'il a dépensé, ses données enregistrées et le cap du club.
// Tout tient dans un seul Durable Object (base SQLite, stockée dans l'UE), créé par `wrangler deploy`.
// Un seul objet, et tout ce qui suit la lecture de la demande se fait d'un trait (sans await) : pas d'écriture perdue quand
// deux téléphones envoient en même temps.
// Rôles : athlete (ses données), club (coachs et dirigeants : publient le cap, voient des totaux), admin (gère les comptes).
// Entrer : le code du club ouvre le compte une seule fois, avec un e-mail. Ensuite un numéro reçu par mail connecte chaque
// appareil, qui garde son propre jeton. Tant que l'envoi de mails n'est pas réglé (coffre.js), le code sert de connexion ;
// il s'arrête quand un e-mail est ajouté au compte.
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
CREATE TABLE IF NOT EXISTS mails (mail TEXT PRIMARY KEY, personne TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS motsdepasse (personne TEXT PRIMARY KEY, empreinte TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS appareils (jeton TEXT PRIMARY KEY, personne TEXT NOT NULL, vu TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS numeros (mail TEXT PRIMARY KEY, numero TEXT NOT NULL, fin INTEGER NOT NULL, essais INTEGER NOT NULL, envois INTEGER NOT NULL, debut INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS journal (id INTEGER PRIMARY KEY, date TEXT NOT NULL, type TEXT NOT NULL, texte TEXT NOT NULL, personne TEXT NOT NULL, qui TEXT NOT NULL, fois INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS codes (personne TEXT PRIMARY KEY, contenu TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS connexions (personne TEXT, service TEXT, contenu TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (personne, service));
CREATE TABLE IF NOT EXISTS accords_connexions (personne TEXT PRIMARY KEY, date TEXT NOT NULL);
`;

const ROLES = ['athlete', 'club', 'admin'];
/** Jours de retour en arrière gardés pour chaque personne (un enregistrement par jour) */
const JOURS_GARDES = 14;
/** Une ligne SQLite de Durable Object est limitée à 2 Mo */
const TAILLE_MAX = 1_800_000;
const CAPS_MAX = 5;

const MINUTE = 60_000;
/** Numéro reçu par mail : 5 essais, 5 mails par heure et par adresse */
const ESSAIS = 5;
/** Par connexion internet et par heure : tout le club peut s'inscrire le même soir sur le wifi du local */
const PAR_IP = 60;
const SERVICES = ['intervals', 'epeak'];
/** Même enregistrement que l'app (src/lib/epeak.ts) */
const EPEAK = { client_id: '87111767a05cef9df9952f577934fc74', resource: 'https://api.epeak.co/mcp' };
const adresse = (v) => {
  const m = String(v ?? '').trim().toLowerCase();
  return m.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(m) ? m : null;
};
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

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
const lu = (texte) => {
  try {
    const v = JSON.parse(texte);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
};
const estJour = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Les codes ne sont jamais gardés en clair. Tirés au hasard (60 bits), une empreinte simple suffit. */
async function empreinte(code) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return hex(new Uint8Array(h));
}

/** Code du club lisible, sans caractères qui se confondent (0 et o, 1 et l) : « k3fd-9xwm-7tqe » */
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
    this.ips = new Map();
    this.renouvellements = new Map();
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
      if (connu) {
        this.sql.exec('UPDATE personnes SET code = ? WHERE id = ?', h, connu.id);
        this.deconnecter(connu.id);
      }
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
    this.sql.exec('DELETE FROM appareils WHERE vu < ?', ilYA(365));
    this.sql.exec('DELETE FROM journal WHERE date < ?', ilYA(30));
    this.oublierNumeros();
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

  /**
   * La personne derrière l'empreinte d'un jeton d'appareil ou d'un code, ou undefined. Accès coupé par l'admin : elle garde
   * ses données, sans aucun droit de plus (actif = 0, et le coach est refusé dans index.js).
   */
  par(h) {
    const p = this.un('SELECT * FROM personnes WHERE code = ? OR id = (SELECT personne FROM appareils WHERE jeton = ?)', h, h);
    return p && !p.actif ? { ...p, role: 'athlete' } : p;
  }

  // ---------- Journal : ce que l'admin a à régler ----------

  /** Type : connexion, synchro, coach, app, serveur. Le même souci de la même personne compte une ligne. 30 jours, 500 lignes. */
  noter(type, texte, { personne, mail } = {}) {
    const p = personne ?? (mail && this.un('SELECT personne FROM mails WHERE mail = ?', mail)?.personne) ?? '';
    // Sans compte : juste de quoi reconnaître quelqu'un qui appelle à l'aide, pas son adresse
    const qui = p || !mail ? '' : mail.replace(/^(.)[^@]*/, '$1…');
    const t = court(texte, 300);
    const date = new Date().toISOString();
    const deja = this.un('SELECT id FROM journal WHERE type = ? AND texte = ? AND personne = ? AND qui = ?', type, t, p, qui);
    if (deja) return void this.sql.exec('UPDATE journal SET fois = fois + 1, date = ? WHERE id = ?', date, deja.id);
    this.sql.exec('INSERT INTO journal (date, type, texte, personne, qui, fois) VALUES (?, ?, ?, ?, ?, 1)', date, type, t, p, qui);
    this.sql.exec('DELETE FROM journal WHERE id NOT IN (SELECT id FROM journal ORDER BY date DESC LIMIT 500)');
  }

  // ---------- Entrer avec son e-mail ----------

  oublierNumeros() {
    this.sql.exec('DELETE FROM numeros WHERE fin < ? AND debut < ?', Date.now(), Date.now() - 60 * MINUTE);
  }

  /** Envoie un numéro de connexion. Même réponse que l'adresse ait un compte ou non. */
  async numero(c, ip) {
    const mail = adresse(c.mail);
    if (!mail) return refus(400, 'Cette adresse e-mail a l’air fausse. Relis-la.');
    const numero = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    const h = await empreinte(`${mail}:${numero}`);
    this.oublierNumeros();
    const t = Date.now();
    // Gardé en mémoire seulement : l'adresse internet de personne n'est écrite
    const vus = (this.ips.get(ip) ?? []).filter((x) => x > t - 60 * MINUTE);
    if (this.ips.size > 5000) this.ips.clear();
    this.ips.set(ip, [...vus, t]);
    const avant = this.un('SELECT envois, debut FROM numeros WHERE mail = ? AND debut > ?', mail, t - 60 * MINUTE);
    if (vus.length >= PAR_IP || avant?.envois >= 5) {
      this.noter('connexion', 'Trop de numéros demandés en une heure', { mail });
      return refus(429, 'Trop de demandes. Réessaie dans une heure.');
    }
    this.sql.exec(
      'INSERT INTO numeros (mail, numero, fin, essais, envois, debut) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT DO UPDATE SET numero = excluded.numero, fin = excluded.fin, essais = 0, envois = excluded.envois, debut = excluded.debut',
      mail, h, t + 10 * MINUTE, (avant?.envois ?? 0) + 1, avant?.debut ?? t,
    );
    if (await envoyerNumero(this.env, mail, numero)) return rep({ ok: true });
    this.noter('connexion', "Le mail avec le numéro n'est pas parti : regarde Brevo", { mail });
    return refus(502, "Le mail n'est pas parti. Réessaie dans quelques minutes.");
  }

  /**
   * Le bon numéro connecte l'appareil. Adresse inconnue : il faut en plus un code du club, qui ouvre le compte et s'arrête
   * là. Un compte d'avant les e-mails passe par ici aussi, avec le code gardé sur l'appareil : même personne, mêmes données.
   * L'admin a en plus un mot de passe : le compte Brevo laisse lire les mails envoyés, donc les numéros.
   */
  async entrer(c) {
    const mail = adresse(c.mail);
    const h = await empreinte(`${mail}:${String(c.numero ?? '').replace(/\D/g, '')}`);
    const code = court(c.code, 100);
    const hc = code && (await empreinte(code));
    const mdp = court(c.motDePasse, 200);
    // Mêlé à une clé que la base ne contient pas : une copie de la base ne permet pas de l'essayer
    const hm = mdp && (await empreinte(`${this.env.CLE_COMPTES}:${mdp}`));
    const jeton = hex(crypto.getRandomValues(new Uint8Array(32)));
    const hj = await empreinte(jeton);
    const n = this.un('SELECT * FROM numeros WHERE mail = ?', mail ?? '');
    if (!n || n.fin < Date.now() || n.essais >= ESSAIS) return refus(400, "Ce numéro n'est plus bon. Demande-en un nouveau.");
    if (n.numero !== h) {
      this.sql.exec('UPDATE numeros SET essais = essais + 1 WHERE mail = ?', mail);
      if (n.essais === ESSAIS - 1) this.noter('connexion', `${ESSAIS} numéros faux de suite`, { mail });
      return refus(400, 'Ce n’est pas le bon numéro. Relis le dernier mail reçu.');
    }
    const parMail = this.un('SELECT p.* FROM personnes p JOIN mails m ON m.personne = p.id WHERE m.mail = ?', mail);
    const parCode = hc ? this.un('SELECT * FROM personnes WHERE code = ?', hc) : undefined;
    if (parMail && parCode && parMail.id !== parCode.id) {
      this.noter('connexion', 'Veut mettre sur son compte une adresse qui sert déjà à un autre', { personne: parCode.id });
      return refus(409, 'Cette adresse sert déjà à un autre compte.');
    }
    const p = parMail ?? parCode;
    // Le temps de retrouver son code du club ou son mot de passe, sans redemander un mail
    const attendre = () => this.sql.exec('UPDATE numeros SET fin = ? WHERE mail = ?', Date.now() + 30 * MINUTE, mail);
    if (!p) {
      attendre();
      if (!hc) return rep({ nouveau: true });
      const connu = this.un('SELECT 1 FROM importes WHERE code = ?', hc);
      this.noter('connexion', connu ? 'Code du club déjà utilisé ou remplacé' : 'Code du club inconnu', { mail });
      return this.inconnu(code, hc, 400);
    }
    if (!parMail && !p.actif) return refus(403, 'Ce code du club est bloqué. Demande à Albin.');
    if (p.role === 'admin') {
      // shortcut: un adhérent nommé admin choisit son mot de passe à sa prochaine connexion, à faire tout de suite s'il y a plusieurs admins
      const garde = this.un('SELECT empreinte FROM motsdepasse WHERE personne = ?', p.id)?.empreinte;
      if (!mdp) {
        attendre();
        return rep({ motDePasse: garde ? 'demander' : 'choisir' });
      }
      if (garde && garde !== hm) {
        this.sql.exec('UPDATE numeros SET essais = essais + 1 WHERE mail = ?', mail);
        this.noter('connexion', 'Mauvais mot de passe admin, avec le bon numéro : si ce n’est pas toi, change le mot de passe de Brevo et de ta boîte mail', { personne: p.id });
        return refus(400, 'Ce n’est pas le bon mot de passe admin.');
      }
      if (!garde && mdp.length < 10) return refus(400, 'Choisis un mot de passe de 10 caractères au moins.');
    }
    if (parCode) {
      this.deconnecter(p.id);
      this.sql.exec('INSERT INTO mails (mail, personne) VALUES (?, ?)', mail, p.id);
      // Le code a servi : ce qui le remplace n'est l'empreinte d'aucun code
      this.sql.exec('UPDATE personnes SET code = ? WHERE id = ?', `mail:${p.id}`, p.id);
      this.sql.exec('INSERT OR IGNORE INTO importes (code) VALUES (?)', hc);
      this.sql.exec('DELETE FROM codes WHERE personne = ?', p.id);
    }
    if (p.role === 'admin') this.sql.exec('INSERT OR IGNORE INTO motsdepasse (personne, empreinte) VALUES (?, ?)', p.id, hm);
    this.sql.exec('DELETE FROM numeros WHERE mail = ?', mail);
    this.sql.exec('INSERT INTO appareils (jeton, personne, vu) VALUES (?, ?, ?)', hj, p.id, new Date().toISOString());
    return rep({ jeton });
  }

  /** L'e-mail, les appareils et le mot de passe d'un compte : retirés quand un code du club (re)prend la main */
  deconnecter(id) {
    for (const t of ['mails', 'appareils', 'motsdepasse']) this.sql.exec(`DELETE FROM ${t} WHERE personne = ?`, id);
  }

  inconnu(code, h, status = 401) {
    if (/^[0-9a-f]{64}$/.test(code)) return refus(status, "Cet appareil n'est plus connecté. Reconnecte-toi dans Réglages, « Mon compte ».");
    if (this.un('SELECT 1 FROM importes WHERE code = ?', h)) return refus(status, 'Ce code du club a déjà servi ou a été remplacé. Connecte-toi avec ton e-mail, ou demande un autre code à Albin.');
    return refus(status, 'Code du club inconnu. Recopie-le, tirets compris.');
  }

  async fetch(req) {
    try {
      return await this.repondre(req);
    } catch (e) {
      this.noter('serveur', `${new URL(req.url).pathname.split('/').slice(0, 4).join('/')} : ${e instanceof Error ? e.message : e}`);
      throw e;
    }
  }

  async repondre(req) {
    const { pathname: chemin, searchParams } = new URL(req.url);
    // Appels du relais lui-même. Le Worker n'envoie ici que /v1/compte/*, donc personne ne les atteint de l'extérieur.
    if (chemin === '/interne/qui') return rep(await this.qui((await req.json()).code));
    if (chemin === '/interne/depense') return rep(this.compter(await req.json()));
    if (chemin === '/interne/epeak') return rep({ acces: await this.accesEpeak((await req.json()).code) });

    // Sans compte : savoir si l'e-mail marche, demander un numéro, entrer
    if (chemin === '/v1/compte/ouvert') return rep({ mail: mailOuvert(this.env) });
    if (req.method === 'POST' && ['/v1/compte/numero', '/v1/compte/entrer'].includes(chemin)) {
      if (!mailOuvert(this.env)) return refus(404, "La connexion par e-mail n'est pas encore ouverte.");
      const texte = await req.text();
      const c = texte.length < 1000 ? lu(texte) : null;
      if (!c) return refus(400, 'Demande illisible.');
      return chemin.endsWith('numero') ? this.numero(c, req.headers.get('cf-connecting-ip') ?? '') : this.entrer(c);
    }

    const code = req.headers.get('x-api-key') ?? '';
    const h = await empreinte(code);
    let p = this.par(h);
    if (!p) return this.inconnu(code, h);
    // L'app dit à quel compte l'appareil est relié : après un changement de code, ses données n'iraient pas chez quelqu'un d'autre
    const relie = searchParams.get('compte');
    if (relie && relie !== p.id) return refus(403, "Ce code est celui d'un autre compte : l'enregistrement est arrêté sur cet appareil. Tes données restent ici.");
    if (Number(req.headers.get('content-length') ?? 0) > TAILLE_MAX * 1.5) return refus(413, 'Trop de données pour être enregistrées.');
    const corps = ['POST', 'PUT'].includes(req.method) ? await req.json().catch(() => null) : {};
    if (!corps || typeof corps !== 'object') return refus(400, 'Demande illisible.');
    // Relu : pendant l'arrivée des données, un autre appareil a pu enregistrer, tout effacer, ou l'admin changer le code
    const id = p.id;
    p = this.par(h);
    if (p?.id !== id) return this.inconnu(code, h);
    return this.route(p, req.method, chemin.slice('/v1/compte/'.length).split('/'), corps, h);
  }

  route(p, methode, [quoi, cible, action], corps, h) {
    const r = `${methode} ${quoi}`;
    // ---------- Chacun, pour lui-même ----------
    if (r === 'POST moi') return this.moi(p, corps, h);
    if (r === 'POST accord') {
      this.sql.exec('UPDATE personnes SET accord = ? WHERE id = ?', new Date().toISOString(), p.id);
      // Les connexions ont leur propre accord : celui donné avant qu'elles existent ne les couvre pas
      if (corps.connexions) this.sql.exec('INSERT OR IGNORE INTO accords_connexions (personne, date) VALUES (?, ?)', p.id, new Date().toISOString());
      return rep({ ok: true });
    }
    if (r === 'POST sortir') {
      this.sql.exec('DELETE FROM appareils WHERE jeton = ?', h);
      return rep({ ok: true });
    }
    if (quoi === 'connexions') return this.connexion(p, methode, cible, corps);
    // L'app a planté chez la personne
    if (r === 'POST erreur') {
      const texte = court(corps.texte, 250);
      if (texte) this.noter('app', `${texte} (version ${court(corps.version, 30)})`, { personne: p.id });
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

    // ---------- Admin : ce qui est à régler, puis les comptes ----------
    if (quoi === 'journal') {
      if (p.role !== 'admin') return refus(403, "Réservé à l'admin.");
      if (r === 'GET journal') return rep(this.tous('SELECT * FROM journal ORDER BY date DESC'));
      if (r === 'DELETE journal') {
        this.sql.exec('DELETE FROM journal WHERE id = ?', Number(cible));
        return rep({ ok: true });
      }
    }
    if (quoi === 'personnes') {
      if (p.role !== 'admin') return refus(403, "Réservé à l'admin.");
      if (!cible) return methode === 'GET' ? rep(this.liste()) : methode === 'POST' ? this.creer(corps) : refus(404, 'Inconnu.');
      const qui = this.un('SELECT * FROM personnes WHERE id = ?', cible);
      if (!qui) return refus(404, "Ce compte n'existe plus.");
      if (methode === 'GET' && action === 'jours') return rep(this.jours(qui.id));
      if (methode === 'GET' && action === 'code') return this.relireCode(qui.id);
      if (methode === 'POST' && action === 'revenir') return this.revenir(qui.id, corps.version);
      if (methode === 'POST' && !action) return this.modifier(p, qui, corps);
      if (methode === 'DELETE' && !action) {
        if (qui.id === p.id) return refus(400, 'Tu ne peux pas supprimer ton propre compte admin.');
        this.effacer(qui.id);
        this.deconnecter(qui.id);
        for (const t of ['codes', 'depenses', 'journal']) this.sql.exec(`DELETE FROM ${t} WHERE personne = ?`, qui.id);
        this.sql.exec('DELETE FROM personnes WHERE id = ?', qui.id);
        return this.effacerRemarques(qui.nom).then(() => rep({ ok: true }));
      }
    }
    return refus(404, 'Inconnu.');
  }

  /** À chaque ouverture de l'app : l'état technique arrive, le compte et le cap du club repartent */
  moi(p, c, h) {
    const etat = { version: court(c.version, 20), plateforme: court(c.plateforme, 10), intervals: !!c.intervals, epeak: !!c.epeak, erreur: court(c.erreur, 200) };
    // Un souci qui dure se signale à chaque ouverture : une seule fois ici
    if (etat.erreur && etat.erreur !== lu(p.etat)?.erreur) this.noter('synchro', etat.erreur, { personne: p.id });
    this.sql.exec('UPDATE personnes SET vu = ?, etat = ? WHERE id = ?', new Date().toISOString(), JSON.stringify(etat), p.id);
    this.sql.exec('UPDATE appareils SET vu = ? WHERE jeton = ?', new Date().toISOString(), h);
    // Un code qui sert de connexion est arrivé chez la personne : l'espace admin ne le montre plus
    if (p.code === h) this.sql.exec('DELETE FROM codes WHERE personne = ?', p.id);
    const connexions = Object.fromEntries(this.tous('SELECT service, date FROM connexions WHERE personne = ?', p.id).map((x) => [x.service, x.date]));
    const plus = { mail: this.mail(p.id), mailOuvert: mailOuvert(this.env), actif: !!p.actif, connexions, accordConnexions: this.accordConnexions(p.id) };
    return rep({ ...plus, id: p.id, nom: p.nom, role: p.role, plafond: this.budget(p), coachUnique: coachUnique(this.env), depense: this.depense(p.id), accord: p.accord, version: p.version, enregistre: this.dernier(p.id), caps: this.caps(new Date().toISOString()) });
  }

  mail(id) {
    return this.un('SELECT mail FROM mails WHERE personne = ?', id)?.mail ?? null;
  }

  // ---------- Connexions (Intervals.icu, Epeak), chiffrées ----------

  accordConnexions(id) {
    return !!this.env.CLE_COMPTES && !!this.un('SELECT 1 FROM accords_connexions WHERE personne = ?', id);
  }
  async connexion(p, methode, service, { contenu }) {
    if (!SERVICES.includes(service)) return refus(404, 'Inconnu.');
    if (methode === 'DELETE') {
      this.sql.exec('DELETE FROM connexions WHERE personne = ? AND service = ?', p.id, service);
      return rep({ ok: true });
    }
    if (methode === 'PUT') {
      if (typeof contenu !== 'string' || contenu.length > 10_000 || (service === 'epeak' && !lu(contenu)?.accessToken)) return refus(400, 'Connexion illisible.');
      if (!this.env.CLE_COMPTES) return refus(403, 'Les connexions ne se gardent pas encore.');
      const chiffre = await chiffrer(this.env, `${p.id}:${service}`, contenu);
      // Vérifié après le chiffrement : l'accord a pu être retiré, ou le compte supprimé, pendant ce temps
      if (!this.accordConnexions(p.id)) return refus(403, "Les connexions ne sont pas gardées sur ce compte.");
      const date = new Date().toISOString();
      this.sql.exec('INSERT INTO connexions (personne, service, contenu, date) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET contenu = excluded.contenu, date = excluded.date', p.id, service, chiffre, date);
      return rep({ date });
    }
    // Epeak change son jeton à chaque renouvellement : il reste sur le serveur, seul à s'en servir (accesEpeak)
    if (methode !== 'GET' || service === 'epeak') return refus(404, 'Inconnu.');
    const x = this.un('SELECT contenu, date FROM connexions WHERE personne = ? AND service = ?', p.id, service);
    const clair = x && (await dechiffrer(this.env, `${p.id}:${service}`, x.contenu));
    return clair ? rep({ contenu: clair, date: x.date }) : refus(404, "Cette connexion n'est plus gardée.");
  }

  /** Le jeton Epeak du moment, ou null s'il faut se reconnecter. Deux appareils en même temps partagent un seul renouvellement. */
  async accesEpeak(code) {
    const p = this.par(await empreinte(code ?? ''));
    if (!p) return null;
    const x = this.un("SELECT contenu, date FROM connexions WHERE personne = ? AND service = 'epeak'", p.id);
    const jeton = x && lu(await dechiffrer(this.env, `${p.id}:epeak`, x.contenu));
    if (!jeton) return null;
    if (!jeton.expiresIn || jeton.issuedAt + jeton.expiresIn > Date.now() / 1000 + 60) return jeton.accessToken;
    if (!this.renouvellements.has(p.id)) this.renouvellements.set(p.id, this.renouveler(p.id, jeton, x.contenu).finally(() => this.renouvellements.delete(p.id)));
    return this.renouvellements.get(p.id);
  }
  async renouveler(id, jeton, avant) {
    const res = await fetch('https://api.epeak.co/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: jeton.refreshToken ?? '', ...EPEAK }),
    });
    // Refusé par Epeak (accès retiré, jeton périmé) : à reconnecter. En panne : l'erreur remonte, rien n'est perdu.
    if (res.status >= 500 || res.status === 429) throw new Error(`epeak ${res.status}`);
    const n = res.ok ? await res.json() : null;
    if (!n?.access_token) {
      this.sql.exec("DELETE FROM connexions WHERE personne = ? AND service = 'epeak' AND contenu = ?", id, avant);
      return null;
    }
    const neuf = { accessToken: n.access_token, refreshToken: n.refresh_token ?? jeton.refreshToken, expiresIn: n.expires_in, issuedAt: Math.floor(Date.now() / 1000) };
    const chiffre = await chiffrer(this.env, `${id}:epeak`, JSON.stringify(neuf));
    // Seulement si la personne ne s'est ni déconnectée ni reconnectée entre-temps
    this.sql.exec("UPDATE connexions SET contenu = ? WHERE personne = ? AND service = 'epeak' AND contenu = ?", chiffre, id, avant);
    return neuf.accessToken;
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
    for (const t of ['donnees', 'connexions', 'accords_connexions']) this.sql.exec(`DELETE FROM ${t} WHERE personne = ?`, id);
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
      mail: this.mail(x.id),
      appareils: this.tous('SELECT vu FROM appareils WHERE personne = ? ORDER BY vu DESC', x.id).map((a) => a.vu),
      codeLisible: !!this.un('SELECT 1 FROM codes WHERE personne = ?', x.id),
    }));
  }
  /** Le code du club d'une personne, tant qu'il n'a pas servi */
  async relireCode(id) {
    const x = this.un('SELECT contenu FROM codes WHERE personne = ?', id);
    const code = x && (await dechiffrer(this.env, `${id}:code`, x.contenu));
    return code ? rep({ code }) : refus(404, 'Ce code a déjà servi, ou ne se relit plus. Fais-en un nouveau.');
  }
  /** Garde le code lisible pour l'admin, si c'est encore le bon une fois chiffré */
  async garderCode(id, code, h) {
    if (!this.env.CLE_COMPTES) return;
    const chiffre = await chiffrer(this.env, `${id}:code`, code);
    if (this.un('SELECT 1 FROM personnes WHERE id = ? AND code = ?', id, h)) this.sql.exec('INSERT INTO codes (personne, contenu) VALUES (?, ?) ON CONFLICT DO UPDATE SET contenu = excluded.contenu', id, chiffre);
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
    const id = this.ajouter(nom, h, c.role, plafond);
    await this.garderCode(id, code, h);
    return rep({ id, code });
  }
  async modifier(moi, qui, c) {
    if (qui.id === moi.id && (c.role !== undefined || c.actif !== undefined)) return refus(400, 'Tu ne peux pas te retirer tes propres droits.');
    if (c.role !== undefined && !ROLES.includes(c.role)) return refus(400, 'Rôle inconnu.');
    if (c.plafond !== undefined && !(Number(c.plafond) >= 0 && Number(c.plafond) <= 100)) return refus(400, 'Plafond entre 0 et 100 $.');
    // Une adresse en remplace une autre, sans repasser par un code du club : boîte mail perdue ou changée
    const mail = c.mail === undefined ? null : adresse(c.mail);
    if (c.mail !== undefined) {
      if (!mail) return refus(400, 'Cette adresse e-mail a l’air fausse. Relis-la.');
      if (!this.mail(qui.id)) return refus(400, 'Pas encore d’e-mail sur ce compte : son code du club lui permet de l’ajouter.');
      if (this.un('SELECT 1 FROM mails WHERE mail = ? AND personne <> ?', mail, qui.id)) return refus(409, 'Cette adresse sert déjà à un autre compte.');
      this.sql.exec('UPDATE mails SET mail = ? WHERE personne = ?', mail, qui.id);
    }
    if (c.deconnecter) this.sql.exec('DELETE FROM appareils WHERE personne = ?', qui.id);
    const code = c.nouveauCode ? nouveauCode() : null;
    const h = code && (await empreinte(code));
    if (c.role !== undefined) this.sql.exec('UPDATE personnes SET role = ? WHERE id = ?', c.role, qui.id);
    if (c.plafond !== undefined) this.sql.exec('UPDATE personnes SET plafond = ? WHERE id = ?', Number(c.plafond), qui.id);
    if (c.actif !== undefined) this.sql.exec('UPDATE personnes SET actif = ? WHERE id = ?', c.actif ? 1 : 0, qui.id);
    if (h) {
      this.sql.exec('UPDATE personnes SET code = ? WHERE id = ?', h, qui.id);
      this.sql.exec('DELETE FROM codes WHERE personne = ?', qui.id);
      this.deconnecter(qui.id);
      await this.garderCode(qui.id, code, h);
    }
    return rep({ ok: true, code });
  }

  // ---------- Appels du relais ----------

  async qui(code) {
    const p = code ? this.par(await empreinte(code)) : undefined;
    if (p && !p.actif) return { coupe: true };
    return p ? { id: p.id, nom: p.nom, plafond: this.budget(p), role: p.role, admin: p.role === 'admin' } : null;
  }
  /** reserve : refuse si le plafond (plus la marge) est déjà atteint, sinon compte tout de suite. Sinon ajoute l'écart (négatif possible). */
  compter({ id, usd, reserve, marge = 0, erreur }) {
    if (erreur) this.noter('coach', erreur, { personne: id });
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

/** Le jeton Epeak gardé par le compte, ou null ; une panne lève une erreur */
export const accesEpeak = async (env, code) => (env.COMPTES ? (await appel(env, 'epeak', { code })).acces : null);

/** La personne derrière un code ou un jeton d'appareil : { nom, plafond, admin, id, role }, { coupe }, { panne } ou null */
export async function qui(env, code) {
  const secours = () => deRelayCodes(env, code);
  if (!env.COMPTES) return secours();
  // shortcut: base en panne = on accepte les codes de RELAY_CODES pour que le coach réponde quand même (un code bloqué
  // depuis l'app repasserait pendant la panne, limité par son plafond) ; à fermer si les comptes deviennent payants.
  return appel(env, 'qui', { code }).catch(() => secours() ?? { panne: true });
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
