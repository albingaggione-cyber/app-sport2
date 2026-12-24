import { addDays, dayName, daysBetween, formatDuration, startOfWeek, todayISO } from '../dates';
import { manualActivities } from '../forme';
import { clock, parseClock, parseTargets, predictRun } from '../goalGaps';
import { liveText } from '../liveText';
import { sportInfo } from '../sports';
import type { AppData, Gene, Goal, Sport } from '../types';
import { FORMATS, Format, formatOf, isNovice, overload } from './besoins';
import type { Zone } from './recette';

// Ce que le code sait calculer mieux qu'une IA : allures, temps de course possibles, part de chaque sport.
// La petite IA répond avec ces chiffres, elle n'en invente aucun. Ici aussi : les réponses écrites d'avance (urgence, hors sujet).

const plain = (s: string) =>
  s
    // Fautes courantes : « mollé », « jenou », « épole », « sa tire »
    .replace(/\bmoll?(?:[éè]|er|ai[st])s?(?![\p{L}])/giu, 'mollet')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/gi, 'oe')
    .replace(/[’`]/g, "'")
    .replace(/\b(au|o|le|mon|un|du) moll?(?:e|et)s?\b/gi, '$1 mollet')
    .replace(/\bj(?:e|ai)nou(x?)\b/gi, 'genou$1')
    .replace(/\b(?:epoles?|epaul?les?|epauls?)\b/gi, 'epaule')
    .replace(/\bl(?=(?:epaule|aine|ischio|achille)s?\b)/gi, "l'")
    .replace(/\bcuises?\b/gi, 'cuisse')
    .replace(/\bchevil+es?\b/gi, 'cheville')
    .replace(/\bsa (?=(?:me |m'|ne |n')?(?:tire|lance|pique|brule|fait|gonfle|bloque|coince|craque|empire|gratte|picote)\b)/gi, 'ca ')
    .replace(/(?:ceinture|sangle|capteur)[a-z ]{0,12}poitrine/gi, 'capteur')
    // « Je dors mal », « pas mal fatigué » : de la fatigue, pas une douleur
    .replace(/dor[a-z]* (?:[a-z]+ )?mal\b|\bpas mal\b/gi, 'dors peu');

/** La santé ne passe jamais par la petite IA : ces mots (sans accents) mènent droit au grand coach, avant tout appel */
// Une douleur ou une gêne, qu'on peut suivre d'un message à l'autre (voir « gênes suivies » plus bas)
const PAIN =
  /\bmal\b(?! dormi)|\bmal+e? (?:au|aux|a la|a l')|\bdoul+(?:e|o)u?r|bless|\bblese|tiraill|mollet|genou|cheville|crampe|contracture|\b(?:je|j.en) boite\b|boiter|boitill|\b(?:une|la|cette|ma|petite|legere) gene\b|\bse repare|\bme gene.{0,20}(?:cuisse|jambe|dos|hanche|epaule|coude|nuque|aine|pied|tendon)|elancement|picot(?:e|te|ement)|\bca (?:me |m')?(?:lance|elance)\b(?! (?:bien |parfaitement )?(?:la|le|les|ma|mon|mes) )|\bca (?:me )?tire\b(?! (?:sur|vers|en longueur))|\bca (?:a |s'?est )?empire/i;
// Le reste : maladie, soignant, médicament, signe grave. Jamais au code, même pour une gêne déjà connue
const CARE =
  /med[ei]?cin|medcin|docteur|\bkine|osteo|t[ea]ndin|periost|fractur|fracass|entorse|malad|fievr|\bgripp?e|covid|rhume|angine|sciatique|lumbago|claquage|elongation|dechir|hernie|gastro|opere|operation|enceinte|vertige|commotion|asthm|antibio|maigri|regime|vomi|naus[ei]|diarrh|migraine|perdre.{0,15}(?:kg|kilo|poids)|depress|\b(?:mes|plus de|pas de|sans) regles\b|amenorrh|menstru|malaise|saign|crache.{0,8}sang|touss|\btoux|bronchite|sinusite|infection|inflamm|(?:la|une) creve\b|nez (?:bouche|qui coule)|\bgorge\b|tordu|foulure|me suis (?:foule|casse|luxe|blesse|claque|bloque|coince) (?!(?:sur|dans) )|hematome|\bplatre|bequille|attelle|(?:ete|suis|me suis) (?:tombe|renverse)e?\b(?! sur\b)|\bchute\b|fait renverser|tete (?:qui )?tourne|\birm\b|radiographie|echographie|scanner|ibuprof|doliprane|paracetamol|anti.?inflammatoire|medicament|traitement|betabloquant|vaccin|diabet|epilep|cardiolog|(?:probleme|souffle|trouble)s? (?:au coeur|cardiaque)|coeur bat|hypertension|\bma tension|de la tension|anemi|ferritine|ampoule|\bcloque|insolation|fourmi|engourdi|burn.?out|gueri|cicatris|ne mange (?:presque |quasi )?plus|en vrac|rotul|syndrome|menisque|ligament|aponevros|arthrose|pubalgie|fasciite/i;

const PART = String.raw`(?:bas du dos|dos|lombaires?|nuque|cervicales?|cou|epaules?|coudes?|bras|poignets?|mains?|hanches?|aine|fessiers?|psoas|adducteurs?|ischios?|quadri\w*|cuisses?|mollets?|genoux?|tendons?|achille|tibias?|chevilles?|talons?|pieds?|orteils?|voute|jambe|ventre)`;
/** « Le bas du dos qui tire » : une partie du corps et ce qu'elle fait */
const BODY = new RegExp(String.raw`\b(?:${PART})\b.{0,30}\b(?:tire|tirent|pince\w*|lance|lancent|brule\w*|coince\w*|bloque\w*|gonfle\w*|enfle\w*|craque\w*|claque\w*|pique|piquent|gene|genent|gratte|raides?|pire|toute? (?:dure|chaude|rouge|bleue?)|(?:va|vont|est|c'est|sont) (?:beaucoup |un peu |bien )?mieux|(?:est|tres) (?:chaude|rouge))\b`, 'i');
/** L'inverse : « ça tire à l'épaule », « ça me pique dans le dos », « bloqué le dos » ; seulement des petits mots entre les deux */
const REVERSE = new RegExp(String.raw`\b(?:tire|tirent|pince\w*|lance|elance|brule|coince\w*|bloque\w*|gonfle\w*|enfle\w*|craque\w*|claque\w*|pique|piquent|raideur|tension|pointe|bleus?|plus (?:de|aucune) force|(?:sens|sent) (?:plus|pas)(?: rien)?)\b(?:[ ,]+(?:a|au|aux|dans|sur|sous|derriere|devant|vers|entre|cote|bas|haut|du|de|la|le|les|un|une|peu|mon|ma|mes|trop|fort|encore|toujours|gauche|droite?|hier)|[ ,]+(?:a |dans |sur |de )?l'(?!\w* ?crawl)){1,6}[ ]?(?:${PART})\b(?! crawl)|\b(?:me lance|me tire|me brule)\b.{0,12}\b(?:${PART})\b(?! crawl)`, 'i');
/** Son corps ne répond plus */
const STUCK = new RegExp(String.raw`\b(?:arrive|peux|peut|reussis)\w* (?:meme |presque |quasi )?(?:plus|pas) (?:a )?(?:(?:re)?marcher|appuyer|poser le pied|tenir debout|(?:monter|descendre) les (?:escaliers|marches)|(?:bouger|plier|lever|tendre) (?:mon |ma |le |la |l')?(?:${PART}))\b|\bjambes? (?:a |ont |est |sont |s'est )?(?:tres |toutes? |bien )?(?:gonfl|enfl)`, 'i');
/** Une gêne qui commence ainsi ne revient jamais au code, même traitée hier */
const GRAVE = /gonfle|enfle|craque|claque|engourdi|fourmi|\bbleus?\b|hematome|plus (?:de|aucune) (?:force|sensation)|sens plus/i;
/** Des mots de santé qui n'en parlent pas : retirés, et le reste est relu */
const HARMLESS =
  /peur de (?:me|se|m'y) faire (?:du )?mal|(?:montees? (?:de |des )?)?genoux? hauts?|montees? (?:de |des )genoux?|(?:renfo|renforcement|renforcer|muscler|etirer|etirements?) (?:de |des |du |les |mes )?(?:mollets?|chevilles?)(?: et (?:les |des )?(?:mollets?|chevilles?))?(?! (?:gauche|droit|qui|depuis))|traitement de texte|kine du club (?=(?:organise|anime|court|roule|nage) |propose un)|du mal a (?:m'organiser|m'y mettre|me motiver|comprendre|trouver|caser)|\bmal (?:compris|choisi|note|place|regle|cale|organise|gere|ecrit|lu)(?:e?s?)\b/gi;
const HEART = /poitrine|thorax|malaise|evanoui|perdu connaissance|syncope|palpitation|crache.{0,8}sang|coeur (?:qui )?(?:s.emball|bat trop|serr|saut|rate)|essouffle.{0,12}repos|coup de chaleur/i;
// « Cette séance va me tuer » n'en est pas : il faut l'envie ou la vie dans la phrase
const LIFE = /suicid|envie de mourir|en finir avec (?:la vie|tout)|fin a mes jours|(?:envie de|veux|vais) me tuer|envie de me faire (?:du )?mal|plus envie de vivre/i;

export function isHealth(text: string): boolean {
  const t = plain(text).replace(/\bje (?:me lance|tire)\b/gi, '');
  const rest = t.replace(HARMLESS, ' ');
  return PAIN.test(rest) || CARE.test(rest) || BODY.test(rest) || REVERSE.test(rest) || STUCK.test(rest) || !!urgent(text);
}

// ---------- Gênes suivies : déclarées, déjà traitées par le grand coach, et assez récentes pour que le code épargne la zone ----------

const LOW: [string, RegExp][] = [
  ['cuisse', /cuisse|quadri|ischio|adducteur/i],
  ['mollet', /mollet|achille|\btendon/i],
  ['genou', /genou|rotul/i],
  ['cheville', /cheville|\bpieds?\b|talon|voute|orteil/i],
  ['tibia', /tibia|periost/i],
  ['hanche', /hanche|\baine\b|fessier|psoas/i],
  ['jambe', /\bjambes?\b/i],
];
const HIGH: [string, RegExp][] = [
  ['dos', /\bdos\b|lombaire|lumbago/i],
  ['nuque', /nuque|\bcou\b|cervical/i],
  ['epaule', /epaule/i],
  ['bras', /\bbras\b|coude|biceps|triceps/i],
  ['main', /poignet|\bmains?\b/i],
];
const partsOf = (t: string, list = [...LOW, ...HIGH]) => list.filter(([, re]) => re.test(t)).map(([id]) => id);
const isLow = (id: string) => LOW.some(([x]) => x === id);

/** Le dos porte tout : aucune zone n'est à l'abri */
export const zonesOf = (genes: Gene[]): Zone[] => [...new Set(genes.flatMap((g): Zone[] => (g.id === 'dos' ? ['jambes', 'haut'] : isLow(g.id) ? ['jambes'] : ['haut'])))];

/** Jours pendant lesquels une gêne déjà traitée peut rester au code */
const GENE_DAYS = 7;
/** Sans en reparler pendant ce temps, la même zone est une nouvelle gêne */
const GENE_FORGET = 14;
const recent = (g: Gene, today: string) => daysBetween(g.vu, today) <= GENE_DAYS && daysBetween(g.depuis, today) <= GENE_DAYS;
export const activeGenes = (data: AppData, today = todayISO()): Gene[] => (data.genes ?? []).filter((g) => recent(g, today));

/** Après une réponse du grand coach sur sa santé : la zone dont il s'est plaint, pour la suivre quelques jours */
export function noteGenes(genes: Gene[] | undefined, text: string, today = todayISO()): Gene[] {
  const t = plain(text);
  const said = t.split(/[,.;!?\n]| et | mais /).filter(isHealth).flatMap((x) => partsOf(x));
  const parts = [...new Set(said.length ? said : partsOf(t).length === 1 ? partsOf(t) : [])];
  const kept = (genes ?? []).filter((g) => daysBetween(g.vu, today) <= GENE_FORGET);
  const grave = GRAVE.test(t) || STUCK.test(t) || CARE.test(t.replace(HARMLESS, ' '));
  return [
    ...kept.filter((g) => !parts.includes(g.id)),
    ...parts.map((id): Gene => {
      const old = kept.find((g) => g.id === id);
      return { id, depuis: old?.depuis ?? today, vu: today, ...(grave || old?.grave ? { grave: true } : {}) };
    }),
  ];
}

/** Ce qu'il peut redire d'une gêne connue sans rien y ajouter : la consigne de prudence qu'il a reçue */
const KNOWN = /t'inquiete|(?:(?:pour que|que|le temps que|en attendant que) )?(?:ca|elle|il) se repare(?: bien)?|\b(?:avec|vu|a cause de|pour) (?:ma|cette) (?:petite |legere )?gene\b/gi;
/** Le moindre signe, la moindre question sur ce qu'il peut faire : la petite IA n'y touche pas */
const SIGN =
  /\bmal\b|doul|claqu|craqu|gonfl|enfl|\bbleus?\b|\blance|piqu|picot|gratt|\bpire|empir|augment|revien|\bboit|marche|\bnuit|reveil|fourmi|engourd|force dans|plus de force|bloqu|mieux|gueri|plus rien|\btire|encore plus|sensation|\bsens\b|chaud|rouge|\bdure?\b|raide|toujours|semaines\b|medecin|docteur|kine|medicament|autre (?:jambe|cote|bras)|\baussi\b.{0,10}$|je (?:peux|dois|devrais|risque)|puis.je|j'ai le droit|est.ce que c'est|faut.il|risque|normal|grave|inquiet|peur/i;
/** « Merci », « ma séance de demain ? » : il lit, il ne demande aucun changement */
const READING = /^\W*(?:(?:ok|okay|merci|super|parfait|top|nickel|cool|genial|d'accord|ca marche|bien recu|note|c'est note|compris|bonjour|salut|bonne (?:nuit|soiree|journee)|a demain|beaucoup|bien|t'es (?:top|au top)|coach)[ ,.!]*)+$|^\W*(?:salut |coucou |dis )?(?:c'est quoi|quelle? (?:est|sont)|quand est|c'est quand|rappelle|montre|j'ai quoi|qu'est.ce que j'ai|a quelle heure)\b.{0,25}\b(?:seances?|programme|planning|semaine|entrainements?|demain|aujourd'hui|ce soir|week.?end)\b.{0,25}$/i;
export const isReading = (text: string) => !isHealth(text) && !/\bmieux\b|je peux|je dois/i.test(plain(text)) && READING.test(plain(text).trim());

/**
 * Premier verrou : son texte peut rester au code malgré une gêne connue. Adulte, gêne récente et sans signe grave, déjà vue par
 * le grand coach ; aucun signe, aucune question, aucune autre zone. `before` : ses messages d'avant, relus pour la même raison.
 */
export function guardable(text: string, before: string, data: AppData, today = todayISO()): boolean {
  const genes = activeGenes(data, today);
  const p = data.profile;
  // L'année seule est connue : à 18 ans « par l'année », il peut en avoir 17
  if (!genes.length || genes.some((g) => g.grave) || !p.birthYear || +today.slice(0, 4) - p.birthYear < 19) return false;
  const known = (id: string) => genes.some((g) => g.id === id || (id === 'jambe' && isLow(g.id)));
  const t = plain(text).replace(KNOWN, ' ');
  // Une zone du haut sans signe est un thème de séance (« pecs et dos »), sauf « mon épaule » ; une autre zone du bas est un doute
  const other = partsOf(t).filter((id) => !known(id));
  const own = other.some((id) => !isLow(id) && new RegExp(`(?<!(?:travailler|muscler|renforcer|bosser|faire) )\\b(?:mon|ma|mes) (?:\\w+ )?(?:${[...HIGH].find(([x]) => x === id)![1].source})`, 'i').test(t));
  if (isHealth(t) || SIGN.test(t) || own || other.some((id) => isLow(id) && id !== 'jambe')) return false;
  const past = plain(before);
  return !isHealth(before) || (!urgent(before) && !CARE.test(past.replace(HARMLESS, ' ')) && !GRAVE.test(past) && !STUCK.test(past) && partsOf(past, LOW).every(known));
}

/** Troisième verrou, une fois par jour : deux boutons, et la carte n'apparaît qu'après un oui */
export const GENE_CHECK = "Rien de nouveau ? Tu marches normalement, ce n'est ni gonflé ni pire qu'hier ?";
export const GENE_STOP = 'Si la gêne monte pendant une séance, arrête-toi et dis-le-moi.';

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
  const genes = activeGenes(data, today);
  if (genes.length) out.push(`Gêne en cours, déjà vue avec le grand coach : ${genes.map((g) => `${g.id}, depuis ${dayName(g.depuis)}`).join(' ; ')}. Aucune séance en plus pour cette zone`);
  const jump = overload(data, monday);
  if (jump) out.push(`Attention, volume passé d'un coup d'environ ${formatDuration(Math.round(jump.usual))} à ${formatDuration(Math.round(jump.now))} par semaine${jump.weeks > 1 ? ` depuis ${jump.weeks} semaines` : ''} : risque de blessure, on allège`);

  out.push(
    'Fraîcheur = condition moins fatigue. Entre -10 et -30 : charge normale quand on prépare une course. Sous -30 : trop, 2 à 3 jours légers. Au-dessus de 5 : frais. Au-dessus de 15 longtemps : la condition baisse',
    'Manger et boire à l’effort : moins de 1h15, de l’eau suffit. De 1h15 à 2h30 : 30 à 60 g de glucides par heure. Plus long : 60 à 90 g par heure si le ventre est habitué. Boire à la soif, souvent 500 ml par heure. À essayer à l’entraînement, jamais le jour J',
    'Manger avant : 2 à 3 h avant une séance longue ou dure, un repas riche en glucides (pâtes, riz, pain), avec peu de gras et de fibres. Tôt le matin : une petite collation facile à digérer, banane ou pain et miel',
    'Froid : courir est possible, en couches, mains et tête couvertes, départ très doux. Verglas : dedans ou un autre jour. Chaleur : tôt le matin, à l’effort et pas à l’allure, boire plus',
    'L’app : montre Garmin reliée par Intervals.icu (Réglages > Montre et données), les activités arrivent ensuite toutes seules. Séances du club : Réglages > Séances du club, avec Epeak. Google Agenda, notifications, sauvegarde et compte : Réglages. Objectifs, disponibilités et repères : onglet Moi. Plan de saison, renfo guidé et « Une remarque, une idée ? » (bug, question sur l’app) : menu aux trois barres. Séance faite sans montre : « Je l’ai faite » sur sa fiche',
    'Un premier triathlon court se fait très bien en VTC, avec un casque attaché, des freins en état et des pneus lisses bien gonflés',
    // Questions simples qui revenaient sans cesse à l'IA moyenne (usage d'entraîneurs) ; chaque ligne se paie à chaque message
    'Footing facile : on peut parler. Sinon ralentir, ou marcher 1 min toutes les 5 min, c’est normal au début. Pas tous les jours : un jour sans rien par semaine',
    'Sans montre ni capteur, effort sur 10 : facile 3 à 4, tempo 5 à 6, seuil 7 à 8, VMA 9',
    'Âge : après 60 ans, l’intensité reste utile si on y est habitué, une fois par semaine, avec 2 à 3 jours faciles derrière ; la muscu 2 fois par semaine aide beaucoup. À 16 ans, muscu oui, la technique avant la charge, avec quelqu’un',
    'Muscu des jambes : pas la veille d’une séance dure ou longue. Haut du corps : possible',
    'Jambes en bois après le vélo : normal. Une fois par semaine, 10 à 15 min à pied juste après, départ calme. Caler en fin de vélo : souvent parti trop vite ou pas assez mangé',
    'Dernière semaine avant une course : aucune grosse sortie, du court avec quelques accélérations',
    'Nage : à bout de souffle après 50 m, partir plus lentement et souffler dans l’eau. Plaquettes : peu, une fois la technique propre. Sans pull-buoy : nager normalement. Bassin de 50 m : moins de murs, donc un peu plus lent. La brasse est permise en triathlon',
    'Eau libre : jamais seul, entrer doucement ; sous 16 °C, combinaison et nage courte. Combinaison : l’essayer une ou deux fois avant la course. Panique : se mettre sur le dos, souffler longtemps',
  );
  return liveText(out.map((x) => `- ${x}`).join('\n'), data);
}

const UNITS: [string, string, number][] = [
  // Écrit, famille, facteur vers l'unité de la famille
  ['km/h', 'kmh', 1], ['/km', 'km-pace', 1], ['kilomètres?', 'm', 1000], ['km', 'm', 1000], ['mètres?', 'm', 1], ['m', 'm', 1],
  ['heures?', 'min', 60], ['h', 'min', 60], ['minutes?', 'min', 1], ['min', 'min', 1], ['mn', 'min', 1], ['secondes?', 's', 1], ['sec', 's', 1], ['s', 's', 1],
  ['%', '%', 1], ['watts?', 'w', 1], ['w', 'w', 1], ['bpm', 'bpm', 1], ['kg', 'g', 1000], ['kilos?', 'g', 1000], ['grammes?', 'g', 1], ['mg', 'g', 0.001], ['g', 'g', 1],
  ['ml', 'l', 0.001], ['cl', 'l', 0.01], ['litres?', 'l', 1], ['l', 'l', 1], ['rpm', 'rpm', 1], ['°c?', '°', 1], ['degrés?', '°', 1], ['kcal', 'kcal', 1], ['calories?', 'kcal', 1], ['€|euros?', '€', 1],
];
const AMOUNT = new RegExp(`(\\d+(?:[.,:'h]\\d+)*)(?:'(?!\\d))?[\\s\u00a0\u202f]*(?:(${UNITS.map(([u]) => u).join('|')})(?![\\p{L}\\d]))?`, 'giu');
interface Amount { raw: string; key?: string; family?: string }
function amounts(text: string): Amount[] {
  const found = [...text.replace(/[’′]/g, "'").matchAll(AMOUNT)];
  const out = found.map((m): Amount & { end: number; at: number } => {
    const raw = m[1].replace(',', '.').replace(':', "'");
    const unit = m[2] && UNITS.find(([u]) => new RegExp(`^(?:${u})$`, 'i').test(m[2]));
    const clock = raw.match(/^(\d+)h(\d\d)$/);
    // « 1h30 » et « 90 min » disent la même chose
    const [family, n] = clock ? ['min', +clock[1] * 60 + +clock[2]] : unit && Number.isFinite(+raw) ? [unit[1], +raw * unit[2]] : [];
    return { raw, at: m.index, end: m.index + m[1].length, ...(family ? { family, key: `${+n!.toFixed(4)} ${family}` } : {}) };
  });
  // « 30 à 60 g » : l'unité vaut pour les deux
  for (let i = out.length - 2; i >= 0; i--) {
    const next = out[i + 1];
    if (!out[i].family && next.family && Number.isFinite(+out[i].raw) && Number.isFinite(+next.raw) && /^\s*(?:à|a|-|ou|et)\s*$/i.test(text.slice(out[i].end, next.at))) Object.assign(out[i], { family: next.family, key: `${+(+out[i].raw * (+next.key!.split(' ')[0] / +next.raw)).toFixed(4)} ${next.family}` });
  }
  return out;
}
/** Petits comptes de tous les jours : « deux ou 3 minutes », « 10 s » */
const SMALL = ['min', 's'];

/** Nombres d'une réponse absents de ce que l'IA a reçu, ou écrits là-bas avec une autre unité (« 250 g » pour une FTP de 250 W) */
export function inventedNumbers(reply: string, source: string): string[] {
  const list = amounts(`${source} ${source.replace(/\b0?(\d+):(\d\d)\b/g, '$1h$2')} ${source.replace(/\b0?(\d+):00\b/g, '$1 h')}`);
  const raws = new Set(list.map((x) => x.raw));
  const bare = new Set(list.filter((x) => !x.family).map((x) => x.raw));
  const keys = new Set(list.flatMap((x) => x.key ?? []));
  return amounts(reply)
    .filter((x) => {
      // « 3h20 » pour un objectif écrit 3h20'00
      if (raws.has(`${x.raw}'00`)) return false;
      const small = /^\d+$/.test(x.raw) && +x.raw <= 12;
      if (!x.family) return !raws.has(x.raw) && !small;
      return !keys.has(x.key!) && !bare.has(x.raw) && !(small && SMALL.includes(x.family)) && !(/h/.test(x.raw) && raws.has(x.raw));
    })
    .map((x) => x.raw);
}

/** Les phrases qui ne contiennent aucun de ces nombres */
export const withoutNumbers = (reply: string, bad: string[]): string => {
  const has = (t: string) => amounts(t).some((x) => bad.includes(x.raw));
  return reply.split('\n').map((l) => l.split(/(?<=[.!?])\s+/).filter((x) => !has(x)).join(' ').trim()).filter(Boolean).join('\n');
};
