import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { addUsage, checkProposal, client, CoachUsage, NO_USAGE } from '../coach';
import { COACH_MODELS } from '../coachAccess';
import { addDays, dayName, formatDuration, isValidISO, parseTime, startOfWeek, todayISO } from '../dates';
import { INTENSITY_FR } from '../sports';
import type { AppData, Session } from '../types';
import { BLOCKING } from './regles';
import { Order, planWeek, WeekPlan, Window } from './semaine';

// Palier 1 : la petite IA lit la demande et remplit une commande ; le moteur fait la semaine ; le code contrôle.
// Elle n'écrit aucune séance. Au moindre doute, rien n'est rendu et c'est le grand coach qui répond.

const SportKey = z.enum(['swim', 'bike', 'run', 'strength']);
const DAY = 'AAAA-MM-JJ';

const Demande = z.object({
  suite: z.enum(['semaine', 'coach']).describe('« semaine » si tu peux remplir la commande sans deviner, sinon « coach »'),
  compris: z.string().describe("Ce que tu as compris, en une phrase courte adressée à l'athlète"),
  lundi: z.string().describe(`Lundi de la semaine à changer, ${DAY}`),
  creneaux: z
    .array(z.object({ date: z.string().describe(DAY), de: z.string().describe('HH:MM'), a: z.string().describe('HH:MM'), piscine: z.boolean().describe('Il a dit avoir une piscine hors club sur ce créneau') }))
    .describe('Quand il est libre cette semaine-là : ses disponibilités habituelles, corrigées par son message'),
  completer: z.boolean().describe('Il demande de construire ou de compléter sa semaine'),
  sports: z.array(SportKey).describe('Seulement si sa demande se limite à certains sports, sinon vide'),
  nombre: z.array(z.object({ sport: SportKey, seances: z.number(), en_plus: z.boolean().describe('true : à ajouter à celles prévues ; false : total voulu, club compris') })).describe("Nombre de séances qu'il demande dans un sport, sinon vide"),
  fatigue: z.enum(['aucune', 'un peu', 'beaucoup']),
  calmes: z.array(z.string()).describe(`Jours à garder faciles (examens, grosse journée), ${DAY}`),
  impossibles: z.array(z.string()).describe(`Jours où il ne peut pas s'entraîner, ${DAY}`),
  interdits: z.array(z.object({ sport: SportKey, jusquau: z.string().describe(DAY) })).describe('Sports interdits par ses consignes permanentes, avec le dernier jour (sans date de fin : le dimanche de la semaine)'),
  deplacer: z.array(z.object({ id: z.string(), date: z.string().describe(DAY), heure: z.string().describe('HH:MM') })).describe("Séances du coach qu'il veut mettre à un moment précis"),
  club_leger: z.boolean().describe("Le cap du club demande peu d'intensité cette semaine-là"),
});

const SYSTEM = `Dans une app de triathlon, un programme construit et adapte la semaine d'entraînement. Toi, tu lis le message de l'athlète et tu remplis la commande du programme. Tu ne donnes pas de conseil et tu n'inventes pas de séance.

Réponds « coach » (un coach plus expérimenté prend le relais) quand :
- il parle de santé : douleur, blessure, maladie, avis d'un soignant ;
- il pose une question, demande un avis, un bilan ou un plan sur plus d'une semaine, ou parle de ses objectifs ou de son moral ;
- il veut remplacer une séance du club à laquelle il peut aller, ou changer une séance du club ;
- il demande autre chose que ce que la commande permet (supprimer une séance, changer son contenu…) ;
- il manque une information, ou tu hésites entre deux sens.
Dans ce cas, laisse le reste vide.

Sinon :
- Prends les dates et les identifiants dans le calendrier, ne les calcule pas.
- Heures par défaut : tôt le matin 06:00-08:00, matin 08:00-12:00, midi 12:00-14:00, après-midi 14:00-18:00, soir 18:00-20:30. Une heure qu'il donne passe avant.
- Remplis seulement ce qu'il demande. Une séance qu'il ne peut pas faire tel jour et veut tel autre : mets-la dans « deplacer ».
- Fatigue : « un peu » s'il veut alléger, « beaucoup » s'il est épuisé.
- « compris » reprend sa demande avec les jours retenus, en le tutoyant : « Tu veux alléger la semaine et garder jeudi et vendredi faciles. »`;

const line = (s: Session) =>
  `${s.source === 'ai' ? `id=${s.id}, ` : ''}${s.source === 'club' ? 'CLUB' : s.source === 'ai' ? 'coach' : 'perso'}, ${s.startTime || 'heure libre'}, ${s.sport}, ${s.title}, ${formatDuration(s.durationMin)}${s.intensity ? `, ${INTENSITY_FR[s.intensity]}` : ''}${s.status === 'planned' ? '' : s.status === 'done' ? ', faite' : ', manquée'}`;

/** Le strict nécessaire pour comprendre une demande : ni nom, ni données de santé de la montre */
function calendar(data: AppData, today: string): string {
  const monday = startOfWeek(today);
  const days = Array.from({ length: 21 }, (_, i) => addDays(monday, i));
  const caps = (data.capClub ?? []).filter((c) => c.fin >= today && c.debut <= days[20]);
  return `<contexte>
Aujourd'hui : ${dayName(today)} ${today}
Ses disponibilités habituelles : ${data.profile.availability || 'non précisées'}
Ses consignes permanentes : ${data.coachRules?.join(' ; ') || 'aucune'}
Cap du club : ${caps.map((c) => `du ${c.debut} au ${c.fin}, ${c.texte}`).join(' ; ') || 'aucun'}
Calendrier :
${days
  .map((d) => {
    const list = data.sessions.filter((s) => s.date === d).sort((a, b) => a.startTime.localeCompare(b.startTime));
    return `${dayName(d)} ${d} : ${list.map(line).join(' | ') || 'rien'}`;
  })
  .join('\n')}
</contexte>`;
}

/** Contrôle de la réponse : une seule valeur impossible et la commande est refusée (null), jamais corrigée au hasard */
function toOrder(r: z.infer<typeof Demande>, data: AppData, today: string): Order | null {
  const monday = startOfWeek(today);
  if (r.suite !== 'semaine' || ![0, 7, 14].some((n) => addDays(monday, n) === r.lundi)) return null;
  const sunday = addDays(r.lundi, 6);
  const inWeek = (d: string) => isValidISO(d) && d >= r.lundi && d <= sunday;
  const windows: Window[] = r.creneaux.map((c) => ({ date: c.date, from: parseTime(c.de) ?? '', to: parseTime(c.a) ?? '', pool: c.piscine }));
  const move = r.deplacer.map((m) => ({ id: m.id, date: m.date, startTime: parseTime(m.heure) ?? '' }));
  const movable = (id: string) => data.sessions.some((s) => s.id === id && s.source === 'ai' && s.status === 'planned' && s.date >= today && inWeek(s.date));
  const adding = r.completer || r.nombre.length > 0;
  const ok =
    windows.every((w) => inWeek(w.date) && w.from && w.from < w.to) &&
    move.every((m) => movable(m.id) && inWeek(m.date) && m.date >= today && m.startTime) &&
    [...r.calmes, ...r.impossibles].every(inWeek) &&
    r.interdits.every((b) => isValidISO(b.jusquau)) &&
    r.nombre.every((n) => Number.isInteger(n.seances) && n.seances > 0 && n.seances <= 7) &&
    (!adding || windows.length > 0) &&
    (adding || move.length || r.fatigue !== 'aucune' || r.calmes.length || r.impossibles.length || r.interdits.length);
  if (!ok) return null;
  const planned = (sport: string) => data.sessions.filter((s) => s.sport === sport && s.status !== 'missed' && inWeek(s.date)).length;
  return {
    monday: r.lundi,
    today,
    windows,
    fill: r.completer,
    only: r.sports.length ? r.sports : undefined,
    want: r.nombre.length ? Object.fromEntries(r.nombre.map((n) => [n.sport, n.seances + (n.en_plus ? planned(n.sport) : 0)])) : undefined,
    keep: r.fatigue === 'un peu' ? 0.8 : r.fatigue === 'beaucoup' ? 0.6 : undefined,
    calm: r.calmes,
    off: r.impossibles,
    banned: r.interdits.map((b) => ({ sport: b.sport, until: b.jusquau })),
    move,
    clubEasy: r.club_leger,
  };
}

/** La santé ne passe jamais par la petite IA : ces mots (sans accents) mènent droit au grand coach, avant tout appel */
const HEALTH = /\bmal\b(?! dormi)|doul(?:eur|our)|bless|medecin|docteur|\bkine|osteo|tendin|periost|fractur|entorse|malad|fievre|grippe|covid|rhume|angine|gastro|opere|operation|enceinte|malaise|poitrine|vertige/i;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export interface EngineAnswer {
  /** null : au grand coach de répondre */
  plan: WeekPlan | null;
  /** Ce que la petite IA a compris, à montrer avec la proposition */
  understood: string;
  usage: CoachUsage;
}

/**
 * Une demande courante sans le grand coach.
 * shortcut: lit un message seul, sans la conversation ; une suite (« et vendredi aussi ») part au grand coach. À revoir si c'est fréquent.
 */
export async function askEngine(text: string, data: AppData, today = todayISO()): Promise<EngineAnswer> {
  const answer: EngineAnswer = { plan: null, understood: '', usage: NO_USAGE };
  if (HEALTH.test(plain(text))) return answer;
  let order: Order | null;
  try {
    const c = await client();
    const res = await c.beta.messages.parse({
      model: COACH_MODELS.haiku.id,
      max_tokens: 6000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(Demande) },
      system: SYSTEM,
      messages: [{ role: 'user', content: `${calendar(data, today)}\n\n${text}` }],
    });
    answer.usage = addUsage(NO_USAGE, res.usage, 'haiku');
    if (res.stop_reason !== 'end_turn' || !res.parsed_output) return answer;
    answer.understood = res.parsed_output.compris;
    order = toOrder(res.parsed_output, data, today);
  } catch {
    // Refus, réponse illisible, réseau : le grand coach prend la suite et affiche l'erreur s'il y en a une
    return answer;
  }
  if (!order) return answer;
  const plan = planWeek(data, order);
  const { add, update, remove } = plan.proposal;
  const changes = add.length + update.length + remove.length;
  // Cas délicat : rien ne bouge alors qu'il demande quelque chose, règle importante cassée ou proposition refusée par l'app.
  // Une règle déjà cassée dans un sport hors de la demande ne bloque pas : elle reste dans plan.problems, à afficher.
  const { only } = order;
  const mine = new Set(plan.week.filter((s) => s.source === 'ai' && (!only || only.some((x) => x === s.sport))).map((s) => s.id));
  const delicate = (!changes && !plan.ticks.length) || plan.problems.some((p) => p.weight >= BLOCKING && p.ids.some((id) => mine.has(id))) || (changes > 0 && checkProposal(plan.proposal, data).length > 0);
  if (!delicate) answer.plan = plan;
  return answer;
}
