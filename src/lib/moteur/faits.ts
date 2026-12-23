import { addDays, dayName, daysBetween, formatDuration, startOfWeek, todayISO } from '../dates';
import { manualActivities } from '../forme';
import { clock, parseClock, parseTargets, predictRun } from '../goalGaps';
import { liveText } from '../liveText';
import { sportInfo } from '../sports';
import type { AppData, Goal, Sport } from '../types';
import { FORMATS, Format, formatOf, isNovice, overload } from './besoins';

// Ce que le code sait calculer mieux qu'une IA : allures, temps de course possibles, part de chaque sport.
// La petite IA répond avec ces chiffres, elle n'en invente aucun. Ici aussi : les réponses écrites d'avance (urgence, hors sujet).

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/gi, 'oe')
    .replace(/(?:ceinture|sangle|capteur)[a-z ]{0,12}poitrine/gi, 'capteur')
    // « Je dors mal », « pas mal fatigué » : de la fatigue, pas une douleur
    .replace(/dor[a-z]* (?:[a-z]+ )?mal\b|\bpas mal\b/gi, 'dors peu');

/** La santé ne passe jamais par la petite IA : ces mots (sans accents) mènent droit au grand coach, avant tout appel */
const HEALTH =
  /\bmal\b(?! dormi)|doul(?:eur|our)|bless|medecin|docteur|\bkine|osteo|tendin|periost|fractur|entorse|malad|fievre|grippe|covid|rhume|angine|sciatique|lumbago|contracture|claquage|elongation|dechirure|hernie|tiraill|gastro|opere|operation|enceinte|vertige|mollet|genou|cheville|commotion|asthm|antibio|maigri|regime|vomi|perdre.{0,15}(?:kg|kilo|poids)|depress|\b(?:mes|plus de|pas de|sans) regles\b|amenorrh|menstru|malaise|saign|crache.{0,8}sang|touss|\btoux|bronchite|sinusite|infection|(?:la|une) creve\b|nez (?:bouche|qui coule)|\bgorge\b|tordu|\b(?:je|j.en) boite\b|boiter|boitill|(?:ete|suis|me suis) (?:tombe|renverse)e?\b(?! sur\b)|\bchute\b|fait renverser|tete (?:qui )?tourne|\birm\b|radiographie|echographie|scanner|ibuprofene|doliprane|paracetamol|anti.?inflammatoire|medicament|traitement|betabloquant|vaccin|diabet|epilep|cardiolog|(?:probleme|souffle|trouble)s? (?:au coeur|cardiaque)|coeur bat|hypertension|\bma tension|de la tension|anemi|ferritine|crampe|ampoule|\bcloque|insolation|fourmi|engourdi|burn.?out|\b(?:une|la|cette|ma|petite|legere) gene\b|\bse repare|\bme gene.{0,20}(?:cuisse|jambe|dos|hanche|epaule|coude|nuque|aine|pied|tendon)|gueri|cicatris|ne mange (?:presque |quasi )?plus|en vrac/i;
/** « Le bas du dos qui tire » : une partie du corps et ce qu'elle fait */
const BODY = /\b(?:dos|lombaires?|nuque|cou|epaules?|coudes?|poignets?|hanches?|aine|fessiers?|adducteurs?|ischios?|quadri\w*|cuisses?|tendons?|achille|tibias?|talons?|pieds?|voute)\b.{0,30}\b(?:tire|tirent|pince\w*|lance|lancent|brule\w*|coince\w*|bloque\w*|gonfle\w*|enfle\w*|craque\w*|gene|genent|raides?)\b/i;
const HEART = /poitrine|thorax|malaise|evanoui|perdu connaissance|syncope|palpitation|crache.{0,8}sang|coeur (?:qui )?(?:s.emball|bat trop|serr|saut|rate)|essouffle.{0,12}repos|coup de chaleur/i;
// « Cette séance va me tuer » n'en est pas : il faut l'envie ou la vie dans la phrase
const LIFE = /suicid|envie de mourir|en finir avec (?:la vie|tout)|fin a mes jours|(?:envie de|veux|vais) me tuer|envie de me faire (?:du )?mal|plus envie de vivre/i;

export const isHealth = (text: string) => HEALTH.test(plain(text)) || BODY.test(plain(text)) || !!urgent(text);

/** À afficher tout de suite, avant toute IA. Écrit d'avance : une réponse vitale ne dépend ni du réseau ni d'un modèle. */
export function urgent(text: string): string | null {
  const t = plain(text);
  if (LIFE.test(t)) return "Ce que tu vis compte plus que n'importe quel entraînement. Appelle le 3114 : gratuit, jour et nuit, tu parles à quelqu'un de formé. En danger maintenant : le 15 ou le 112. Et préviens quelqu'un de confiance près de toi.";
  if (HEART.test(t)) return "Arrête le sport, même facile, tant qu'un médecin ne t'a pas vu : appelle-le aujourd'hui, ou le 15 si tu n'arrives pas à en joindre un. Si ça dure, si ça revient ou si tu as du mal à respirer : le 15 ou le 112 tout de suite, et ne conduis pas.";
  return null;
}

/** Le grand coach ne répond pas (budget, réseau) à un message de santé : la prudence, écrite d'avance */
export const HEALTH_FALLBACK =
  "Je n'arrive pas à analyser ça tout de suite, donc on prend le plus prudent : pas de séance dure tant que ça dure, rien du tout si la douleur augmente à l'effort ou te fait changer ta façon de bouger, ou si tu as de la fièvre. Si ce n'est pas passé dans 2 ou 3 jours, vois un médecin ou un kiné. Gonflement, douleur dans la poitrine, malaise ou essoufflement anormal : le 15 ou le 112. Pour alléger ta semaine, écris-moi juste « allège ma semaine ».";

/** Hors sujet : réponse fixe, sans rien suivre de ce qui est demandé */
export function offTopic(data: AppData, today = todayISO()): string {
  const next = data.sessions.filter((s) => s.status === 'planned' && s.date >= today).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))[0];
  const when = next && (next.date === today ? "aujourd'hui" : next.date === addDays(today, 1) ? 'demain' : daysBetween(today, next.date) < 7 ? dayName(next.date) : `le ${+next.date.slice(8)}/${+next.date.slice(5, 7)}`);
  return `Ici, je réponds seulement sur ton sport : tes séances, tes courses, ta forme et ta récupération.${next ? ` Prochaine séance ${when}${next.startTime ? ` à ${next.startTime}` : ''} : ${next.title.toLowerCase().startsWith('natation') ? next.title : `${sportInfo(next.sport).label}, ${next.title}`} (${formatDuration(next.durationMin)}).` : ''}`;
}

// ---------- Temps de course possibles ----------

/** Nage (m), vélo (km), course (km) */
const DISTANCES: Partial<Record<Format, [number, number, number]>> = { S: [750, 20, 5], M: [1500, 40, 10], L: [1900, 90, 21.1], XL: [3800, 180, 42.2], duathlon: [0, 20, 7.5] };
const CHANGES: Partial<Record<Format, number>> = { S: 180, M: 270, L: 420, XL: 720, duathlon: 120 };

/** Vitesse à vélo (km/h) sur le plat pour une puissance : frottements de l'air et des pneus */
function bikeSpeed(watts: number, kg: number, cda: number): number {
  let v = 8;
  for (let i = 0; i < 30; i++) v -= (0.6 * cda * v ** 3 + 0.049 * kg * v - watts * 0.97) / (1.8 * cda * v ** 2 + 0.049 * kg);
  return v * 3.6;
}

/** Part de la VMA tenue en course à pied seule, selon la distance (repères d'usage) */
const RUN_SHARE: [number, number][] = [[5, 0.92], [10, 0.885], [15, 0.85], [21.1, 0.815], [42.2, 0.75]];
function runTime(km: number, vma: number, delta: number): number {
  if (km < 5) return predictRun(km * 1000, vma, delta);
  const i = Math.max(1, RUN_SHARE.findIndex(([d]) => d >= km));
  const [[a, x], [b, y]] = [RUN_SHARE[i - 1], RUN_SHARE[i]];
  return (km / (vma * (x + ((y - x) * (km - a)) / (b - a) + delta))) * 3600;
}

export interface Estimate {
  /** Secondes, du plus rapide au plus lent */
  parts: { sport: Sport; label: string; range: [number, number]; km?: number }[];
  total?: [number, number];
}

/** Ce que ses repères permettent aujourd'hui sur cette course ; null si on n'en sait pas assez */
export function raceEstimate(data: AppData, goal: Goal, today = todayISO()): Estimate | null {
  const p = data.profile;
  const f = formatOf(goal);
  const t400 = parseClock(p.swim400 || '');
  // Peu d'entraînement : l'endurance lâche avant la vitesse
  const slack = isNovice(data, today) || (p.weeklyHoursMax && p.weeklyHoursMax < 5) ? 0.02 : 0;
  const run = (km: number, share?: number): Estimate['parts'][number] | null =>
    !p.vmaKmh ? null : { sport: 'run', km, label: `${String(km).replace('.', ',')} km à pied`, range: share ? [(km / (p.vmaKmh * (share + 0.02))) * 3600, (km / (p.vmaKmh * (share - 0.03 - slack))) * 3600] : [runTime(km, p.vmaKmh, 0.015), runTime(km, p.vmaKmh, -0.02 - slack)] };
  if (f === 'course' || f === 'marathon') {
    const km = f === 'marathon' ? 42.2 : /semi/i.test(goal.name) ? 21.1 : +(goal.name.match(/(\d+(?:[.,]\d+)?)\s?km/i)?.[1].replace(',', '.') ?? 0);
    const r = km > 0 && km <= 42.2 && run(km);
    return r ? { parts: [r], total: r.range } : null;
  }
  const dist = /\bXS\b/.test(goal.name) ? ([400, 10, 2.5] as const) : DISTANCES[f];
  if (!dist) return null;
  const [m, km, foot] = dist;
  const info = FORMATS[f];
  const watts = p.ftpW * (info.bikePct! / 100);
  const kg = (p.weightKg || 70) + 9;
  const parts = [
    // Eau libre, départ groupé : souvent un peu plus lent qu'en bassin
    m && t400 ? { sport: 'swim' as const, label: `${m} m de nage`, range: [t400 * (m / 400) ** 1.06, t400 * (m / 400) ** 1.06 * 1.1] as [number, number] } : null,
    p.ftpW ? { sport: 'bike' as const, label: `${km} km de vélo sur le plat`, range: [(km / bikeSpeed(watts, kg, 0.29)) * 3600, (km / bikeSpeed(watts * 0.95, kg, 0.38)) * 3600] as [number, number] } : null,
    run(foot, info.runPct! / 100),
  ].filter((x) => x !== null);
  if (!parts.length) return null;
  const all = parts.length === (m ? 3 : 2);
  return { parts, total: all ? [0, 1].map((i) => parts.reduce((t, x) => t + x.range[i], CHANGES[f]!)) as [number, number] : undefined };
}

const span = ([a, b]: [number, number]) => (a >= 3600 ? [a, b].map((x) => formatDuration(Math.round(x / 60))) : [a, b].map((x) => clock(Math.round(x / 5) * 5))).join(' à ');
const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Tout ce que la petite IA peut citer, en plus du contexte de l'app */
export function factsText(data: AppData, today = todayISO()): string {
  const p = data.profile;
  const out: string[] = [];
  if (p.vmaKmh) out.push(`Allures à pied : facile {allure:65-72}, tempo {allure:80-85}, seuil {allure:86}, VMA {allure:100}`);
  // « Je peux faire combien au 10 km ? », même sans course prévue
  const feet = [['5 km', '5 km'], ['10 km', '10 km'], ['semi', 'Semi'], ...(!p.birthYear || +today.slice(0, 4) - p.birthYear >= 18 ? [['marathon', 'Marathon']] : [])].flatMap(([label, name]) => {
    const e = raceEstimate(data, { id: '', name, date: today, priority: 'C', targets: '' }, today);
    return e?.total ? [`${label} ${span(e.total)}`] : [];
  });
  if (feet.length) out.push(`Temps possibles aujourd'hui à pied, sans natation ni vélo avant (estimation, parcours plat, bien préparé) : ${feet.join(', ')}`);
  if (p.ftpW) out.push(`Puissances à vélo : facile {w:60-70}, tempo {w:83}, seuil {w:95}, PMA {w:112}`);
  if (parseClock(p.swim400 || '')) out.push(`Allures en nage : 400 m {nage}, séries longues {nage:5}, facile {nage:12}`);

  for (const g of data.goals.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))) {
    const aim = parseTargets(g.targets ?? '').flatMap((t) => (t.sport === 'run' ? [`${clock(Math.round((t.sec / t.meters) * 1000))} par km à pied`] : t.sport === 'swim' ? [`${clock(Math.round((t.sec / t.meters) * 100))} les 100 m en nage`] : []));
    if (aim.length) out.push(`Allure à tenir pour le temps visé sur ${g.name} (${g.targets}) : ${aim.join(', ')}`);
    const e = raceEstimate(data, g, today);
    if (!e) continue;
    const mid = e.parts.map((x) => (x.range[0] + x.range[1]) / 2);
    const sum = mid.reduce((t, x) => t + x, 0);
    out.push(
      `Temps possibles aujourd'hui sur ${g.name} (estimation, parcours plat, distances habituelles) : ${e.parts.map((x) => `${x.label} ${span(x.range)}${x.km ? ` (${x.range.map((t) => clock(Math.round(t / x.km!))).join(' à ')} par km)` : ''}`).join(', ')}${e.parts.length > 1 && e.total ? `. Total ${span(e.total)} avec les transitions. Part du temps : ${e.parts.map((x, i) => `${sportInfo(x.sport).label.toLowerCase()} ${pct(mid[i] / sum)}`).join(', ')}` : ''}`,
    );
  }

  const monday = startOfWeek(today);
  const acts = [...data.activities, ...manualActivities(data)];
  const shares = (list: { sport: Sport; durationMin: number }[]) => {
    const total = list.reduce((t, x) => t + x.durationMin, 0);
    return total ? (['swim', 'bike', 'run', 'strength'] as Sport[]).flatMap((s) => { const m = list.filter((x) => x.sport === s).reduce((t, x) => t + x.durationMin, 0); return m ? [`${sportInfo(s).label.toLowerCase()} ${formatDuration(m)} (${pct(m / total)})`] : []; }).join(', ') : '';
  };
  const month = shares(acts.filter((a) => a.date >= addDays(monday, -28) && a.date < monday).map((a) => ({ sport: a.sport, durationMin: Math.round(a.durationMin / 4) })));
  if (month) out.push(`Fait en moyenne par semaine sur 4 semaines : ${month}`);
  const week = shares(data.sessions.filter((s) => s.date >= monday && s.date <= addDays(monday, 6) && s.status !== 'missed'));
  if (week) out.push(`Cette semaine, fait et prévu : ${week}`);
  const jump = overload(data, monday);
  if (jump) out.push(`Attention, volume passé d'un coup d'environ ${formatDuration(Math.round(jump.usual))} à ${formatDuration(Math.round(jump.now))} par semaine${jump.weeks > 1 ? ` depuis ${jump.weeks} semaines` : ''} : risque de blessure, on allège`);

  out.push(
    'Fraîcheur = condition moins fatigue. Entre -10 et -30 : charge normale quand on prépare une course. Sous -30 : trop, 2 à 3 jours légers. Au-dessus de 5 : frais. Au-dessus de 15 longtemps : la condition baisse',
    'Manger et boire à l’effort : moins de 1h15, de l’eau suffit. De 1h15 à 2h30 : 30 à 60 g de glucides par heure. Plus long : 60 à 90 g par heure si le ventre est habitué. Boire à la soif, souvent 500 ml par heure. À essayer à l’entraînement, jamais le jour J',
    'Manger avant : 2 à 3 h avant une séance longue ou dure, un repas riche en glucides (pâtes, riz, pain), avec peu de gras et de fibres. Tôt le matin : une petite collation facile à digérer, banane ou pain et miel',
    'Froid : courir est possible, en couches, mains et tête couvertes, départ très doux. Verglas : dedans ou un autre jour. Chaleur : tôt le matin, à l’effort et pas à l’allure, boire plus',
    'L’app : montre Garmin reliée par Intervals.icu (Réglages > Montre et données), les activités arrivent ensuite toutes seules. Séances du club : Réglages > Séances du club, avec Epeak. Google Agenda, notifications, sauvegarde et compte : Réglages. Objectifs, disponibilités et repères : onglet Moi. Plan de saison, renfo guidé et « Une remarque, une idée ? » (bug, question sur l’app) : menu aux trois barres. Séance faite sans montre : « Je l’ai faite » sur sa fiche',
    'Un premier triathlon court se fait très bien en VTC, avec un casque attaché, des freins en état et des pneus lisses bien gonflés',
  );
  return liveText(out.map((x) => `- ${x}`).join('\n'), data);
}

/** Nombres d'une réponse absents de ce que l'IA a reçu : elle les a calculés ou inventés */
export function inventedNumbers(reply: string, source: string): string[] {
  const read = (s: string) => (s.replace(/[’′]/g, "'").match(/\d+(?:[.,:'h]\d+)*/g) ?? []).map((x) => x.replace(',', '.').replace(':', "'"));
  // « 18h30 » dit l'heure écrite 18:30 dans le dossier
  const known = new Set(read(`${source} ${source.replace(/\b0?(\d+):(\d\d)\b/g, '$1h$2')}`));
  // « 3h20 » pour un objectif écrit 3h20'00
  return read(reply).filter((x) => !known.has(x) && !known.has(`${x}'00`) && !(/^\d+$/.test(x) && +x <= 12));
}
