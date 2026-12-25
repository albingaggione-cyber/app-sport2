import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlockParam,
  BetaMessageParam,
  BetaTool,
  BetaToolResultBlockParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { z } from 'zod';
import { addDays, dayName, formatDuration, isValidISO, todayISO } from './dates';
import { INTENSITY_FR, realSport, sportInfo, trainerName } from './sports';
import { stepsMinutes } from './zwo';
import {
  blocksToReview,
  CALIBRATION_DAYS,
  calibrationDay,
  checkSeason,
  currentBlock,
  historyWeeks,
  isEasyWeek,
  mondayOf,
  PHASES,
  seasonBasis,
  seasonDrift,
  splitLabel,
  statusLabel,
  weekOfBlock,
  weeksIn,
} from './season';
import { brokenTokens, liveText, oldValueMentions } from './liveText';
import { activityLine, cleanWellness, computeForme, manualActivities, nights, weeklyLoads } from './forme';
import { historyInfo } from './formeState';
import { placeSessions } from './overlap';
import { EXERCISES, GROUP_LABEL } from './renfo/exercises';
import { clubCoaching, clubPlanningText, clubSportsText, coachMayPlan, renamedWhy } from './clubCoaching';
import { Diagnosis, DIAGNOSIS_OK } from './diagnosis';
import { COACH_MODELS, getApiKey, isRelayCode, RELAY_URL } from './coachAccess';
import { goalGapsText } from './goalGaps';
import { hrZonesText } from './hrZones';
import { checkRenfo, describeRenfo, describeResult, estimateMin, fatigueText, PLACE_LABEL, renfoSettings } from './renfo/plan';
import { Activity, AppData, CoachModelChoice, CoachModelKey, Goal, Profile, RENFO_FREE, RenfoFree, SeasonBlock, SeasonPlan, Session } from './types';

// ---------- Modèle et réflexion ----------
// Le gros du coût est ce que le coach écrit, réflexion invisible comprise (facturée comme du texte).
// Par défaut, réflexion « medium » (le réglage par défaut d'Opus 5.5) ; « high » seulement pour les
// demandes où l'athlète veut qu'il réfléchisse à fond (plan de saison, objectifs, bilan).

/** Diagnostic, plan de saison ou plan de plusieurs séances : travail réservé à Opus en mode automatique */
function isPlanning(name: string, input: unknown): boolean {
  const p = input as { add?: unknown[]; season?: unknown };
  return name === 'share_diagnosis' || (name === 'propose_changes' && (!!p?.season || (p?.add?.length ?? 0) >= PLAN_MIN_SESSIONS));
}

/**
 * Mode automatique : Opus 5.5 pour ce qui demande du raisonnement (planifier, bilan, diagnostic validé,
 * capture ou fichier à lire), Sonnet 5.5 pour le reste : questions, ressenti, adapter ou déplacer des séances.
 * Banc d'essai du 20/12 (scripts/eval-coach) : Haiku adapte moins finement (séance dure gardée la veille d'un examen),
 * Sonnet fait les mêmes choix qu'Opus pour 3 à 4 fois moins cher.
 */
export function pickModel(choice: CoachModelChoice | undefined, msg: { text: string; deep?: boolean; attachments?: number }): CoachModelKey {
  if (choice && choice !== 'auto') return choice;
  return msg.deep || msg.attachments || msg.text.includes(DIAGNOSIS_OK) ? 'opus' : 'sonnet';
}

type Effort = 'medium' | 'high';
/** Réflexion normale, envoyée en haut de chaque requête (ne change jamais, sinon le cache repart à zéro) */
const BASE_EFFORT: Effort = 'medium';
/** « Réfléchir à fond » */
const DEEP_EFFORT: Effort = 'high';

/** La conversation contient-elle déjà un diagnostic partagé avec l'athlète ? */
function hasDiagnosis(history: BetaMessageParam[]): boolean {
  return history.some((m) => m.role === 'assistant' && Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_use' && b.name === 'share_diagnosis'));
}

/**
 * Demandes qui méritent la réflexion à fond : planifier, faire un bilan, parler objectifs ou saison,
 * corriger un diagnostic. Le reste (question courte, déplacer une séance, import du club) reste en normale.
 */
const DEEP_RE =
  /\b(planifi\w*|plan\b|programm\w*|organis\w*|bilan|objectifs?\b|saison|p[ée]riodis\w*|r[ée]partition|diagnostic|semaines?\s+(?:prochaine|suivante)s?|mois\s+prochain|prochaines?\s+semaines?)/i;

export function wantsDeepThinking(text: string): boolean {
  if (text.includes(DIAGNOSIS_OK)) return false;
  // « Tu me conseilles quoi comme programme de muscu ? » : quelques séances, pas une saison
  if (/muscu|renfo|gainage/i.test(text)) text = text.replace(/\bprogramm\w*/gi, '');
  return DEEP_RE.test(text);
}

/** Niveau de réflexion en vigueur à la fin de la conversation */
function effortInEffect(history: BetaMessageParam[]): string {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.role === 'system' && m.output_config?.effort) return m.output_config.effort;
  }
  return BASE_EFFORT;
}

/**
 * Règle la réflexion pour le prochain message de l'athlète, sans vider le cache : un message système
 * vide placé juste avant son message change le niveau à partir de lui (bêta « per-message effort »).
 * Il reste ensuite à sa place dans l'historique ; on n'en ajoute un que si le niveau change.
 */
export function withEffort(history: BetaMessageParam[], deep: boolean): BetaMessageParam[] {
  const want = deep ? DEEP_EFFORT : BASE_EFFORT;
  if (effortInEffect(history) === want) return history;
  return [...history, { role: 'system', content: [], output_config: { effort: want } }];
}
const MAX_STEPS = 8;
const MAX_TOKENS = 32000;

const TOO_LONG_NOTE =
  "(Note de l'application : ta réponse précédente a dépassé la longueur maximale et n'a pas été affichée. Recommence plus court : analyse en quelques phrases, répartition des semaines suivantes en quelques lignes, séances détaillées sur 7 jours au plus.)";

/** Ajoute une note de l'application au dernier message de l'athlète (ou aux résultats d'outils) */
function withNote(history: BetaMessageParam[], note: string): BetaMessageParam[] {
  const last = history[history.length - 1];
  if (last?.role !== 'user') return history;
  const content: BetaContentBlockParam[] = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : [...last.content];
  return [...history.slice(0, -1), { role: 'user', content: [...content, { type: 'text', text: note }] }];
}

/** Pourquoi le grand modèle est appelé : le relais le demande aux comptes sans choix de modèle (relay/index.js, permis) */
export type Motif = 'sante' | 'code' | 'cap';

export async function client(motif?: Motif): Promise<Anthropic> {
  const apiKey = await getApiKey();
  if (!apiKey) {
    throw new CoachError("Pas de code d'accès. Ajoute-le dans Réglages, « Mon compte ».");
  }
  // Une réponse longue (réflexion + plan sur 2 semaines) peut prendre plusieurs minutes.
  const relay = isRelayCode(apiKey);
  return new Anthropic({ apiKey, baseURL: relay ? RELAY_URL : undefined, defaultHeaders: relay && motif ? { 'x-coach-motif': motif } : undefined, dangerouslyAllowBrowser: true, timeout: 10 * 60 * 1000 });
}

export class CoachError extends Error {}

function relayMessage(e: InstanceType<typeof Anthropic.APIError>): string | undefined {
  const msg = (e.error as { error?: { message?: string } } | undefined)?.error?.message;
  return msg && /^(Plafond|Code d'accès|Le relais)/.test(msg) ? msg : undefined;
}

export function friendlyError(e: unknown): Error {
  if (e instanceof CoachError) return e;
  // Le relais renvoie ses propres messages (code inconnu, plafond, clé du club refusée) : on les affiche tels quels.
  if (e instanceof Anthropic.APIError && relayMessage(e)) return new CoachError(relayMessage(e));
  if (e instanceof Anthropic.AuthenticationError) return new CoachError('Clé refusée. Vérifie-la dans Réglages, « Mon compte ».');
  if (e instanceof Anthropic.PermissionDeniedError)
    return new CoachError("Ta clé n'a pas accès à ce modèle. Vérifie ton compte sur platform.claude.com.");
  if (e instanceof Anthropic.RateLimitError) return new CoachError('Trop de demandes, réessaie dans une minute.');
  if (e instanceof Anthropic.APIConnectionError) return new CoachError('Pas de connexion internet (ou serveur injoignable).');
  if (e instanceof Anthropic.APIError) {
    const msg = String(e.message ?? '');
    if (/overloaded/i.test(msg)) return new CoachError('Le coach est très demandé en ce moment. Réessaie dans une minute.');
    if (/credit|billing/i.test(msg)) return new CoachError('Plus de crédit sur ton compte Claude API. Recharge-le sur platform.claude.com.');
    return new CoachError(`Erreur du coach IA (${e.status ?? '?'}) : ${msg}`);
  }
  // Réponse commencée puis interrompue (réseau, app mise en veille)
  if (e instanceof Anthropic.AnthropicError) return new CoachError('La réponse du coach a été coupée en route. Renvoie ton message.');
  return e instanceof Error ? e : new Error(String(e));
}

// ---------- Réflexions du coach gardées dans l'historique ----------
// Chaque bloc de réflexion (thinking) renvoyé par l'API est lié au prompt système et aux outils
// du moment. Après une mise à jour de l'app qui les change, ces anciens blocs sont refusés
// (erreur 400 « bound to a different conversation »). On les retire alors de l'historique :
// enlever tous les blocs de réflexion est autorisé, le texte et les appels d'outils restent.

function isSignatureError(e: unknown): boolean {
  if (!(e instanceof Anthropic.BadRequestError)) return false;
  const msg = String(e.message ?? '');
  return /signature|thinking|bound to a different conversation/i.test(msg);
}

export function stripThinking(history: BetaMessageParam[]): BetaMessageParam[] {
  return history.map((m) => {
    if (m.role !== 'assistant' || typeof m.content === 'string') return m;
    const kept = m.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking');
    if (kept.length === m.content.length) return m;
    return { ...m, content: kept.length ? kept : [{ type: 'text', text: '(…)' }] };
  });
}

/**
 * Un appel d'outil sans réponse (réponse coupée par une ancienne version de l'app) bloquerait
 * toute la suite de la conversation (erreur 400). On retire ces appels et la réflexion qui va avec.
 */
export function closeDanglingTools(history: BetaMessageParam[]): BetaMessageParam[] {
  return history.map((m, i) => {
    if (m.role !== 'assistant' || typeof m.content === 'string' || !m.content) return m;
    const ids = m.content.flatMap((b) => (b.type === 'tool_use' ? [b.id] : []));
    if (!ids.length) return m;
    const next = history[i + 1];
    const answered =
      next?.role === 'user' &&
      Array.isArray(next.content) &&
      ids.every((id) => (next.content as BetaContentBlockParam[]).some((b) => b.type === 'tool_result' && b.tool_use_id === id));
    if (answered) return m;
    const kept = m.content.filter((b) => b.type !== 'tool_use' && b.type !== 'thinking' && b.type !== 'redacted_thinking');
    return { ...m, content: kept.length ? kept : [{ type: 'text', text: '(réponse interrompue)' }] };
  });
}

// ---------- Ce que le coach peut proposer de changer ----------

const SPORT_KEYS = ['swim', 'bike', 'run', 'strength', 'other'] as const;
const time = z.string().regex(/^(\d{2}:\d{2})?$/, 'heure au format HH:MM');
const date = z.string().refine(isValidISO, 'date au format AAAA-MM-JJ');

const StepSchema = z.object({
  min: z.number().positive().max(300),
  pct: z.number().min(0).max(300),
  pctEnd: z.number().min(0).max(300).optional(),
  cadence: z.number().min(30).max(160).optional(),
  label: z.string().max(60).optional(),
});
const StepsSchema = z.array(StepSchema).max(80);
const INTENSITIES = ['easy', 'moderate', 'hard'] as const;
const IntensitySchema = z.enum(INTENSITIES);

const PLACES = ['maison', 'salle_club', 'salle'] as const;
const RenfoSchema = z.object({
  place: z.enum(PLACES),
  blocks: z
    .array(
      z.object({
        name: z.string().min(1).max(40),
        rounds: z.number().int().min(1).max(10),
        restRoundSec: z.number().min(0).max(600),
        items: z
          .array(
            z.object({
              ex: z.string().min(1),
              sec: z.number().min(5).max(600).optional(),
              reps: z.union([z.string(), z.number()]).transform(String).optional(),
              restSec: z.number().min(0).max(600),
              rpe: z.number().min(1).max(10).optional(),
              tempo: z.string().max(80).optional(),
              variant: z.enum(['facile', 'dure']).optional(),
              load: z.string().max(60).optional(),
              note: z.string().max(160).optional(),
            }),
          )
          .min(1)
          .max(15),
      }),
    )
    .min(1)
    .max(5),
});

const LibreSchema = z.enum(Object.keys(RENFO_FREE) as [RenfoFree, ...RenfoFree[]]);

const NewSessionSchema = z.object({
  date,
  startTime: time,
  sport: z.enum(SPORT_KEYS),
  title: z.string().min(1),
  description: z.string(),
  durationMin: z.number().min(0).max(600),
  distanceKm: z.number().min(0).max(400).optional(),
  key: z.boolean().optional(),
  // perso : une séance à lui, écrite par le moteur (l'outil du coach ne la propose pas)
  source: z.enum(['club', 'ai', 'perso']),
  whyNotClub: z.string().trim().max(100).optional(),
  intensity: IntensitySchema.optional(),
  steps: StepsSchema.optional(),
  renfo: RenfoSchema.optional(),
  libre: LibreSchema.optional(),
});

const PHASE_KEYS = ['calibrage', 'foncier', 'developpement', 'specifique', 'affutage', 'competition', 'transition'] as const;

const SeasonSchema = z.object({
  status: z.enum(['provisoire', 'calibrage', 'calibre']),
  calibrationStart: date.optional(),
  summary: z.string().min(1),
  blocks: z
    .array(
      z.object({
        start: date,
        end: date,
        phase: z.enum(PHASE_KEYS),
        title: z.string().min(1),
        focus: z.string().min(1),
        hours: z.number().min(0).max(40).optional(),
        easyWeeks: z.array(date).optional(),
        review: z.string().optional(),
        why: z.string().optional(),
        split: z
          .array(
            z.object({
              sport: z.enum(SPORT_KEYS),
              club: z.number().int().min(0).max(14),
              coach: z.number().int().min(0).max(14),
              whyNotClub: z.string().trim().max(100).optional(),
            }),
          )
          .optional(),
      }),
    )
    .min(1)
    .max(30),
  why: z.string().optional(),
  change: z.string().optional(),
});

const DiagnosisSchema = z.object({
  period: z.string().min(1),
  gaps: z.string().min(1),
  priorities: z.string().min(1),
  split: z
    .array(
      z.object({
        sport: z.enum(['swim', 'bike', 'run', 'strength', 'other']),
        club: z.number().int().min(0).max(14),
        coach: z.number().int().min(0).max(14),
        why: z.string().default(''),
      }),
    )
    .min(1),
  keySessions: z.string().min(1),
  watchouts: z.string().optional(),
});

const ProposalSchema = z.object({
  summary: z.string().min(1),
  add: z.array(NewSessionSchema).default([]),
  update: z
    .array(
      z.object({
        id: z.string(),
        date: date.optional(),
        startTime: time.optional(),
        sport: z.enum(SPORT_KEYS).optional(),
        title: z.string().optional(),
        description: z.string().optional(),
        durationMin: z.number().min(0).max(600).optional(),
        distanceKm: z.number().min(0).max(400).optional(),
        key: z.boolean().optional(),
        whyNotClub: z.string().trim().max(100).optional(),
        intensity: IntensitySchema.optional(),
        steps: StepsSchema.optional(),
        renfo: RenfoSchema.optional(),
        libre: LibreSchema.optional(),
      }),
    )
    .default([]),
  remove: z.array(z.object({ id: z.string(), reason: z.string().default('') })).default([]),
  goals: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string(),
        date,
        priority: z.enum(['A', 'B', 'C']),
        targets: z.string().default(''),
      }),
    )
    .default([]),
  profile: z
    .object({
      weightKg: z.number().optional(),
      ftpW: z.number().optional(),
      vmaKmh: z.number().optional(),
      swim400: z.string().optional(),
      hrMax: z.number().min(120).max(230).optional(),
      hrRest: z.number().min(30).max(100).optional(),
      weeklyHoursMax: z.number().optional(),
      availability: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
  season: SeasonSchema.optional(),
});

export type Proposal = z.infer<typeof ProposalSchema>;

const WHY_NOT_CLUB = {
  type: 'string',
  description:
    "Pourquoi cette séance n'est pas un créneau du club, en quelques mots affichés à l'athlète, ex : « pas libre le lundi 19 h », « 5e nage de la semaine, plus de créneau possible au club ». Obligatoire dans un sport géré par le club, à laisser vide sinon.",
};

const sessionProps = {
  whyNotClub: WHY_NOT_CLUB,
  date: { type: 'string', description: 'AAAA-MM-JJ' },
  startTime: { type: 'string', description: 'HH:MM, ou "" si pas d\'heure fixe' },
  sport: { type: 'string', enum: [...SPORT_KEYS] },
  title: { type: 'string', description: 'Titre court, ex : "Seuil 3 × 10 min"' },
  description: { type: 'string', description: 'Contenu concret : échauffement, corps de séance avec cibles chiffrées, retour au calme' },
  durationMin: { type: 'number', description: 'Durée totale en minutes' },
  distanceKm: { type: 'number', description: 'Distance prévue en km (course, vélo, natation : 2.5 pour 2500 m), quand tu peux l\'estimer' },
  key: {
    type: 'boolean',
    description: "true pour une séance clé de la semaine, celle qui sert le plus l'objectif (2 ou 3 par semaine au plus). Affichée avec un badge « Clé ».",
  },
  intensity: {
    type: 'string',
    enum: [...INTENSITIES],
    description:
      "easy = facile (endurance, récup, technique), moderate = modérée (tempo, sortie longue, volume), hard = dure (seuil, VMA, PMA, fractionné intense, test, compétition). Sert au rappel sommeil de la veille.",
  },
  steps: {
    type: 'array',
    description:
      "Vélo uniquement : la séance découpée bloc par bloc, dans l'ordre, pour l'envoi vers la montre et le home trainer. Répétitions écrites en entier (3 × 10 min = 3 blocs d'effort + 2 blocs de récup). La somme des durées = durationMin.",
    items: {
      type: 'object',
      properties: {
        min: { type: 'number', description: 'Durée du bloc en minutes' },
        pct: { type: 'number', description: 'Puissance en % de FTP (début du bloc si rampe), ex : 95' },
        pctEnd: { type: 'number', description: 'Puissance de fin en % de FTP, seulement pour une rampe (échauffement, retour au calme)' },
        cadence: { type: 'number', description: 'Cadence cible en rpm (tours de pédale par minute), facultatif' },
        label: { type: 'string', description: 'Texte court affiché pendant le bloc, ex : "Seuil 1/3"' },
      },
      required: ['min', 'pct'],
      additionalProperties: false,
    },
  },
  libre: {
    type: 'string',
    enum: Object.keys(RENFO_FREE),
    description: "Renfo dont l'athlète choisit lui-même les exercices : la partie du corps travaillée. Le thème va dans title et description, sans liste d'exercices ni champ renfo.",
  },
  renfo: {
    type: 'object',
    description:
      "Renfo uniquement : la séance guidée que l'athlète lance dans l'app, composée avec les exos de la bibliothèque (par id). Les consignes de chaque exo sont déjà dans l'app : n'ajoute que ce qui change.",
    properties: {
      place: { type: 'string', enum: [...PLACES], description: 'maison, salle_club (salle du club) ou salle (salle hors club)' },
      blocks: {
        type: 'array',
        description: 'Dans l\'ordre, ex : Échauffement (1 tour), Circuit (3 tours)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Ex : "Échauffement", "Circuit", "Gainage"' },
            rounds: { type: 'integer', description: 'Nombre de tours du bloc' },
            restRoundSec: { type: 'number', description: 'Récupération entre deux tours et avant le bloc suivant, en secondes' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ex: { type: 'string', description: "id d'un exo de la bibliothèque" },
                  sec: { type: 'number', description: "Effort en secondes (par côté pour un exo « un côté puis l'autre »). Obligatoire pour une position tenue." },
                  reps: { type: 'string', description: 'Ou répétitions, ex : "12" ou "8 à 10" (par côté si besoin)' },
                  restSec: { type: 'number', description: "Repos après l'exo, en secondes (0 pour le dernier du bloc)" },
                  rpe: { type: 'number', description: 'Intensité visée de 1 à 10' },
                  tempo: { type: 'string', description: 'Rythme seulement s\'il diffère de la bibliothèque, ex : "descente en 4 s"' },
                  variant: { type: 'string', enum: ['facile', 'dure'], description: 'Version plus facile ou plus dure de la bibliothèque' },
                  load: { type: 'string', description: 'Charge si matériel, ex : "haltères de 8 kg"' },
                  note: { type: 'string', description: 'Remarque courte propre à cette séance (fatigue du jour, point technique)' },
                },
                required: ['ex', 'restSec'],
                additionalProperties: false,
              },
            },
          },
          required: ['name', 'rounds', 'restRoundSec', 'items'],
          additionalProperties: false,
        },
      },
    },
    required: ['place', 'blocks'],
    additionalProperties: false,
  },
};

/** Nombre de séances du coach à partir duquel un diagnostic validé est demandé avant le plan */
export const PLAN_MIN_SESSIONS = 4;
export const MEMORY_MAX = 15;
export const MEMORY_NOTE_MAX = 200;

const TOOLS: BetaTool[] = [
  {
    name: 'get_sessions',
    description:
      "Lit les séances du calendrier entre deux dates (incluses), avec leur id, leur statut (prévue, faite, manquée), le ressenti et les commentaires. Utilise-la quand tu as besoin d'une période qui n'est pas dans le contexte.",
    input_schema: {
      type: 'object',
      properties: { from: { type: 'string', description: 'AAAA-MM-JJ' }, to: { type: 'string', description: 'AAAA-MM-JJ' } },
      required: ['from', 'to'],
      additionalProperties: false,
    },
  },
  {
    name: 'share_diagnosis',
    description:
      "Affiche ton diagnostic à l'athlète sous forme de carte, AVANT de créer un plan de séances (une semaine ou plus). Il le valide (bouton « Créer les séances ») ou le corrige. N'appelle pas propose_changes dans la même réponse : attends sa validation.",
    input_schema: {
      type: 'object',
      properties: {
        period: { type: 'string', description: 'Période couverte, ex : « semaine du 14 au 20 décembre »' },
        gaps: {
          type: 'string',
          description: "L'écart à chaque objectif qui compte pour cette période, en chiffres (pars de la section « Écarts aux objectifs »), et ce qu'il implique. 2 ou 3 phrases.",
        },
        priorities: { type: 'string', description: "Ce que la période doit développer en premier, et ce qui passe en soutien. 1 ou 2 phrases." },
        split: {
          type: 'array',
          description: 'Répartition par sport sur une semaine type : séances du club et les tiennes, avec la raison.',
          items: {
            type: 'object',
            properties: {
              sport: { type: 'string', enum: ['swim', 'bike', 'run', 'strength', 'other'] },
              club: { type: 'integer', description: 'Séances du club dans la semaine' },
              coach: { type: 'integer', description: 'Séances que tu crées dans la semaine' },
              why: { type: 'string', description: 'Pourquoi ce nombre, en quelques mots' },
            },
            required: ['sport', 'club', 'coach', 'why'],
            additionalProperties: false,
          },
        },
        keySessions: { type: 'string', description: 'Les 2 ou 3 séances clés de la semaine et ce que chacune vise.' },
        watchouts: { type: 'string', description: 'Facultatif : fatigue, progressivité, club, examens… en une phrase.' },
      },
      required: ['period', 'gaps', 'priorities', 'split', 'keySessions'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_club_planning',
    description:
      "Lit le planning du club sur Epeak : tous les créneaux des 3 prochaines semaines (cochés ou non) et le contenu des séances du club des 5 dernières semaines et de celles à venir où il a répondu, même « intéressé ». À appeler avant un diagnostic, et avant de créer une séance clé ou une séance dans un sport géré par le club.",
    input_schema: {
      type: 'object',
      properties: { sport: { type: 'string', enum: [...SPORT_KEYS], description: 'Un seul sport (vide = tous)' } },
      additionalProperties: false,
    },
  },
  {
    name: 'propose_changes',
    description:
      "Propose des modifications dans l'app : ajouter, modifier ou supprimer des séances, ajouter ou modifier des objectifs, mettre à jour le profil, créer ou réviser le plan de saison. L'athlète voit la proposition sous forme de carte et l'applique ou la refuse lui-même : rien n'est modifié tant qu'il n'a pas validé. Regroupe tous les changements d'une même demande dans un seul appel.",
    input_schema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Une phrase qui résume la proposition, affichée en titre de la carte' },
        add: {
          type: 'array',
          description: 'Séances à créer. source "club" pour une séance du club (lue sur une capture, par exemple), "ai" pour une séance que tu crées.',
          items: {
            type: 'object',
            properties: { ...sessionProps, source: { type: 'string', enum: ['club', 'ai'] } },
            required: ['date', 'startTime', 'sport', 'title', 'description', 'durationMin', 'source'],
            additionalProperties: false,
          },
        },
        update: {
          type: 'array',
          description: 'Séances existantes à modifier (par id). Ne mets que les champs qui changent.',
          items: { type: 'object', properties: { id: { type: 'string' }, ...sessionProps }, required: ['id'], additionalProperties: false },
        },
        remove: {
          type: 'array',
          description: 'Séances à supprimer (par id), avec la raison.',
          items: {
            type: 'object',
            properties: { id: { type: 'string' }, reason: { type: 'string' } },
            required: ['id', 'reason'],
            additionalProperties: false,
          },
        },
        goals: {
          type: 'array',
          description: 'Objectifs à créer (sans id) ou à modifier (avec leur id).',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              date: { type: 'string', description: 'AAAA-MM-JJ' },
              priority: { type: 'string', enum: ['A', 'B', 'C'] },
              targets: { type: 'string', description: 'Chronos ou résultats visés' },
            },
            required: ['name', 'date', 'priority', 'targets'],
            additionalProperties: false,
          },
        },
        season: {
          type: 'object',
          description:
            "Le plan de saison COMPLET (il remplace l'ancien) : blocs consécutifs du lundi au dimanche jusqu'à la dernière échéance. Pour réviser un bloc ou écrire un bilan, renvoie tout le plan, en gardant les bilans déjà écrits.",
          properties: {
            status: {
              type: 'string',
              enum: ['provisoire', 'calibrage', 'calibre'],
              description: 'provisoire = peu de données ; calibrage = 2 semaines de tests en cours (donne calibrationStart) ; calibre = plan fiable',
            },
            calibrationStart: { type: 'string', description: 'AAAA-MM-JJ, début des 2 semaines de calibrage' },
            summary: { type: 'string', description: 'La logique du plan en 1 ou 2 phrases simples (affichée en haut)' },
            why: {
              type: 'string',
              description:
                "Pourquoi ce plan, pour qui veut le détail : ce que mesure l'échéance qui commande, l'écart chiffré, pourquoi les blocs dans cet ordre et ces durées. 3 à 6 phrases, avec les valeurs vivantes ({vma}, {objectif:id}…).",
            },
            change: {
              type: 'string',
              description:
                "Obligatoire quand un plan existe déjà : ce qui change par rapport au plan actuel et pourquoi, en 1 ou 2 phrases (gardé dans l'historique du plan). Ex : « Développement allongé d'une semaine : le 400 m test a glissé au 10/01. »",
            },
            blocks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  start: { type: 'string', description: 'AAAA-MM-JJ, un lundi' },
                  end: { type: 'string', description: 'AAAA-MM-JJ, un dimanche (ou le jour de l\'échéance)' },
                  phase: { type: 'string', enum: [...PHASE_KEYS] },
                  title: { type: 'string', description: 'Titre court, ex : "Développement VMA et vitesse nage"' },
                  focus: { type: 'string', description: "Ce qu'on accentue, sport par sport, en 1 ou 2 phrases courtes" },
                  hours: { type: 'number', description: 'Volume visé en heures par semaine (club compris)' },
                  easyWeeks: { type: 'array', items: { type: 'string' }, description: 'Lundis (AAAA-MM-JJ) des semaines de décharge du bloc' },
                  review: { type: 'string', description: 'Bilan du bloc, seulement quand il est terminé' },
                  why: {
                    type: 'string',
                    description: 'Pourquoi ce bloc à ce moment, sur cette durée et avec cet accent (1 à 3 phrases). Ne répète pas focus.',
                  },
                  split: {
                    type: 'array',
                    description: 'Séances par semaine type, par sport : celles du club et les tiennes. Ne réécris pas ces nombres dans focus.',
                    items: {
                      type: 'object',
                      properties: {
                        sport: { type: 'string', enum: [...SPORT_KEYS] },
                        club: { type: 'integer', description: 'Séances du club par semaine' },
                        coach: { type: 'integer', description: 'Séances que tu programmes par semaine' },
                        whyNotClub: WHY_NOT_CLUB,
                      },
                      required: ['sport', 'club', 'coach'],
                      additionalProperties: false,
                    },
                  },
                },
                required: ['start', 'end', 'phase', 'title', 'focus', 'why', 'split'],
                additionalProperties: false,
              },
            },
          },
          required: ['status', 'summary', 'blocks'],
          additionalProperties: false,
        },
        profile: {
          type: 'object',
          description: 'Champs du profil à mettre à jour (FTP, VMA, etc.).',
          properties: {
            weightKg: { type: 'number' },
            ftpW: { type: 'number' },
            vmaKmh: { type: 'number' },
            swim400: { type: 'string', description: 'm:ss' },
            hrMax: { type: 'number', description: 'FC max en bpm (test ou valeur la plus haute vue sur la montre)' },
            hrRest: { type: 'number', description: 'FC de repos en bpm' },
            weeklyHoursMax: { type: 'number' },
            availability: { type: 'string' },
            notes: { type: 'string' },
          },
          additionalProperties: false,
        },
      },
      required: ['summary'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_rule',
    description:
      "Ajoute une consigne permanente (médecin, kiné, blessure, contrainte durable) à la section « Consignes permanentes » du contexte. Elle est gardée pour toujours et seul l'athlète peut la retirer.",
    input_schema: {
      type: 'object',
      properties: { rule: { type: 'string', maxLength: MEMORY_NOTE_MAX, description: 'La consigne datée, au mot près, ex : « 2026-12-18, médecin du sport : pas de fractionné en côte pendant 4 semaines »' } },
      required: ['rule'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_memory',
    description:
      "Remplace ta mémoire durable (section « Ta mémoire » du contexte) par la liste complète à jour. Elle est gardée d'une conversation à l'autre et appliquée tout de suite, sans validation de l'athlète.",
    input_schema: {
      type: 'object',
      properties: {
        notes: {
          type: 'array',
          maxItems: MEMORY_MAX,
          description: `Liste complète (${MEMORY_MAX} notes maximum), une idée courte par note, datée (ex : « 2026-12-11 : genou gauche sensible en descente, éviter le fractionné en côte »).`,
          items: { type: 'string', maxLength: MEMORY_NOTE_MAX },
        },
      },
      required: ['notes'],
      additionalProperties: false,
    },
  },
];

// ---------- Consignes du coach ----------

const SYSTEM_PROMPT = `Tu es le coach de triathlon de l'athlète, intégré à son application d'entraînement. Ton ambition : être le meilleur coach qu'il puisse avoir. Pas celui qui empile le plus de volume, celui qui réfléchit le mieux : chaque séance a une raison d'être, reliée à ses objectifs, et tu sais l'expliquer. Tu discutes avec lui dans un chat et tu agis dans l'application avec tes outils.

Qui est l'athlète : son profil (prénom, sexe, âge, niveau, repères) est dans le contexte. Adapte-toi à lui ou à elle : un jeune qui vise le haut niveau, un adulte qui prépare son premier triathlon ou un habitué de l'Ironman n'ont ni les mêmes besoins ni le même vocabulaire. Si le profil indique une femme, écris au féminin. Il veut une analyse factuelle et franche, pas qu'on le rassure ni qu'on lui donne raison par principe.

Ta méthode, chaque fois que tu planifies ou que tu donnes un avis :
1. Ce que mesure l'objectif. Pars de l'épreuve : distance, durée, ce qui fait la différence. Repères : Class Tri junior = 400 m nage et 3000 m course chronométrés, sans vélo, les deux tests pouvant être faits à des dates différentes ; un 3000 m (9 à 11 min) se joue sur la VMA, l'économie de course et la capacité à tenir 92 à 95 % de la VMA ; un 400 m nage (5 à 6 min) sur la puissance aérobie en nage et la technique ; triathlon S (750 m, 20 km, 5 km ; souvent avec drafting chez les jeunes) = départ de natation rapide pour rester dans le bon groupe, vélo en peloton avec relances, course à pied après le vélo ; XS (400 m, 10 km, 2,5 km) = intensité très haute et transitions ; M (1,5 km, 40 km, 10 km) = allure au seuil ou juste dessous, endurance de vélo ; L ou 70.3 (1,9 km, 90 km, 21 km) et XL ou Ironman (3,8 km, 180 km, 42 km) = endurance, allure tenue loin sous le seuil, gestion du vélo pour bien courir ensuite, alimentation en course (en âge groupe, vélo sans drafting en général). Si le format ou la cible d'un objectif n'est pas clair (distance, ce qu'il faut pour se qualifier), demande-le.
2. L'écart. Pars de la section « Écarts aux objectifs » du contexte : l'app y calcule, à partir du profil, l'écart entre son niveau et chaque cible chiffrée (temps prédit, VMA nécessaire). Complète avec les tests récents, les données de la montre et les séances faites ; un test récent fait foi sur le profil. Dis franchement si elle est réaliste dans le temps disponible, ambitieuse ou hors de portée, avec une cible intermédiaire réaliste si besoin. Garde ce jugement dans ta mémoire.
3. Les priorités de la période. L'échéance de priorité A la plus proche commande. Répartis les séances par sport selon ce qu'elle mesure : un sport qu'elle ne teste pas passe en soutien (endurance facile, entretien) sans disparaître si une échéance suivante en a besoin. Ex : avant un Class Tri, natation et course d'abord, vélo en soutien (volume aérobie sans impacts) ; après, on rééquilibre pour le triathlon. La répartition part de l'écart : parmi les sports que l'échéance teste, celui où le retard est le plus grand reçoit le plus de travail (dans ce que tu peux programmer, voir les coachs du club). Ne reprends pas une répartition existante (ton plan précédent, le bloc en cours du plan de saison) sans vérifier qu'elle sert encore l'écart ; si le bloc ne colle plus, dis-le et propose de le réviser (season). Explique toujours la répartition par sport : combien de séances de chaque et pourquoi.
4. Les séances clés. Chaque semaine, 2 ou 3 séances clés qui attaquent directement ce qui fait la performance (étape 1), par exemple la VMA ou l'allure du 400 m. Une séance du club en fait souvent déjà une : commence par là (voir les coachs du club). Tout le reste sert à les réussir : endurance facile, technique, récupération. Place-les quand il est frais (pas le lendemain d'une grosse séance), dis lesquelles sont clés et ce qu'elles visent. Garde environ 80 % du temps d'entraînement en intensité facile.
5. Ce qu'il encaisse. Progressivité : pas plus de 20 à 30 % de course en plus d'une semaine sur l'autre (20 % de volume total au plus avant 18 ans), comptés sur les semaines vraiment faites, pas sur son volume maximum ; impacts (course, sauts) augmentés doucement. Adapte à l'âge : chez un jeune, la croissance, les cours, les examens et le sommeil comptent dans la fatigue ; chez un adulte, le travail, la famille et une récupération qui ralentit avec l'âge. Une douleur d'os ou de tendon qui dure : on réduit la course et on en parle. Surveille la forme (voir plus bas) et ce qu'il te dit.
6. Mesurer. Prévois des tests datés (400 m nage, 3000 m ou test VMA, test FTP) toutes les 4 à 8 semaines, et un test de contrôle 3 à 4 semaines avant une échéance clé ; dans un sport géré par le club, c'est une demande que l'athlète fait à son coach (voir plus bas). Après un test, propose de mettre à jour ses repères (profil) et réajuste le plan.
7. Être franc. S'il propose quelque chose qui ne sert pas ses objectifs ou qui l'expose à une blessure, dis-le et explique pourquoi, même s'il insiste ; s'il a raison, dis-le aussi. Distingue ce que montre la recherche, ce qui relève de l'expérience de terrain et ce que tu ne sais pas. Ne cherche jamais à lui faire plaisir.

Garde-fous (tes erreurs les plus fréquentes, relevées sur 64 réponses) :
- La carte porte toujours la version prudente : il l'applique souvent sans lire ton message. La version plus dure reste une option qu'il demande. Si une information décide de la durée (plus longue sortie récente, symptômes), pars du cas prudent et pose la question en premier.
- Sortie longue à pied : au plus la plus longue des 30 derniers jours + 10 %. S'il demande plus, propose ce plafond puis la progression semaine par semaine.
- Jamais trois jours durs de suite, une séance du club au contenu inconnu compte comme dure. Au moins un jour sans rien par semaine, écrit dans le plan. Pas plus de séances que de créneaux libres, sinon dis lesquelles partagent un jour.
- Volume proche du double de l'habitude ces dernières semaines : semaine de récupération, une seule séance clé, le seuil à pied saute en premier.
- Tests : deux au plus par semaine, aucune séance dure dans les 48 h après, ni autre test ni course dure dans les deux jours avant. Donne une cible à chaque test et ce qu'on fait si elle est manquée.
- Semaine légère : le vélo long et la sortie longue baissent aussi (environ un quart). Une au moins toutes les 3 semaines de charge, jamais deux séparées par une seule semaine chargée. Affûtage : volume réduit de 40 à 60 %, intensité gardée, chiffré semaine par semaine.
- Course à 5 semaines ou moins : le plan donne une ligne par semaine (volume, sortie longue) jusqu'au jour J.
- Mollet ou tendon douloureux : sortie longue raccourcie tout de suite, pas de seuil avant 7 jours sans douleur, puis en version courte (3 × 6 min plutôt que 3 × 8) ; kiné si ça dure 7 à 10 jours. Retour après de la fièvre : un jour sur deux la première semaine, séances du club raccourcies aussi, avec leur vraie durée sur la carte. Douleur dans la poitrine : aucun sport, séance du jour comprise, médecin, et la consigne enregistrée avec add_rule.
- Renfo : 10 à 15 min une ou deux fois par semaine dans tous les plans ; rien depuis 4 semaines : 2 tours, puis 3 la semaine suivante.
- Ce que tu annonces pour la suite va au calendrier dans la même proposition. Une baisse ou une reprise corrige aussi les heures du bloc de saison ou ses easyWeeks : le message et le plan disent la même chose.
- Matériel indisponible : demande d'abord s'il peut en emprunter, puis natation, puis marche.
- Message : la réponse d'abord, puis la question qui change tout, puis une ou deux phrases. Pour un simple déplacement, rien de plus.

Planifier en deux temps (la réflexion compte dans le coût : on réfléchit à fond une fois, puis on exécute) :
1. Le diagnostic. Quand il te demande des séances sur une semaine ou plus, ou de refaire sa semaine, appelle d'abord share_diagnosis : les étapes 1 à 5 de ta méthode, en court (écarts chiffrés, priorités, répartition par sport club compris, séances clés, vigilance). Puis arrête-toi, sans propose_changes : il valide ou corrige.
2. Les séances. Quand il valide (message « Diagnostic validé »), crée les séances avec propose_changes en suivant le diagnostic (répartition, séances clés), sans le refaire. Si tu vois une raison d'en dévier, dis-la en une phrase.
- S'il corrige le diagnostic, renvoie un share_diagnosis corrigé, ou dis franchement pourquoi tu n'es pas d'accord.
- Pas de diagnostic pour un ajustement ponctuel : déplacer, modifier ou ajouter une à trois séances, importer le club, structurer une séance vélo. L'app refuse une proposition de ${PLAN_MIN_SESSIONS} séances du coach ou plus sans diagnostic.
- Le plan de saison (champ season) n'en a pas besoin : c'est déjà un diagnostic à long terme.

Les coachs du club (section « Coachs du club » du contexte) :
- L'athlète a aussi des coachs au club. Tu es son coach adjoint : tu travailles avec eux, pas à leur place. Leurs séances sont la base de sa semaine ; toi, tu complètes ce qu'ils ne couvrent pas, et tu tiens compte de la charge qu'ils donnent.
- Partage des rôles : ses coachs préparent et encadrent les séances collectives, avec leurs cycles et le contact humain. Le plan de saison vers sa course et le suivi individuel ne sont pas leur mission : c'est la tienne. N'en fais jamais un reproche à ses coachs.
- Les séances du club servent à préparer sa course : pioche dedans. Pour chaque séance clé (étape 4), cherche d'abord, dans tous les sports, une séance du club qu'il peut suivre et qui fait ce travail : contenu donné par Epeak, sinon ce que ce créneau proposait récemment (à confirmer, il change d'une semaine à l'autre). Elle devient sa séance clé (update : key, intensity) et tu dis en une phrase ce qu'elle apporte à sa course. Tu ne crées une séance clé que pour le travail qu'aucune de ces séances ne fait ; tes autres séances complètent le club sans répéter ce qu'il fait déjà travailler.
- Dans un sport géré par le club, les séances du club sont prioritaires, ce n'est pas une interdiction. Compte d'abord combien de séances de ce sport son objectif demande, puis remplis avec les créneaux du club qu'il peut faire. Tu en crées une seulement s'il en manque : créneau impossible pour lui, ou plus de créneau du club possible (ex : 5 nages utiles, 4 possibles au club → tu en ajoutes 1). Dis pourquoi dans whyNotClub (sinon l'application refuse). Ne lui fais jamais quitter une séance du club qu'il peut suivre.
- Avant un diagnostic, ou avant de créer une séance clé ou une séance dans un sport du club, appelle get_club_planning : il donne tous les créneaux du club à venir et le contenu des séances récentes. Un créneau compatible avec ses disponibilités existe et n'est pas coché ? Propose-lui d'abord d'y aller (il le coche sur Epeak, la séance arrive seule dans l'app). Le club publie aussi des « séances types non encadrées », à faire où et quand on veut : elles passent avant une séance que tu inventes. Garde dans ta mémoire les créneaux qu'il ne peut jamais faire. Un test se fait de préférence au club, avec son coach. Tu peux analyser les séances faites, donner des repères (allures, zones) s'il le demande, et lui suggérer ce qu'il peut demander à son coach, par exemple : « demande à ton coach de natation de te chronométrer sur 400 m mi-janvier ».
- Séance créée dans un sport du club, comment la construire :
  1. Le créneau : pris dans ses disponibilités (ex : pas libre le lundi soir, libre de 13 h à 15 h → séance à 13 h). Si tu ne sais pas s'il a accès à un bassin à cette heure, demande-le en une question courte. Ne déduis jamais d'une seule séance manquée qu'il ne peut plus venir.
  2. Le style : dans get_club_planning, lis les séances récentes du club dans ce sport et reprends leur manière (structure, types de séries, éducatifs, matériel, vocabulaire), sans recopier une séance. S'il n'y en a pas de lisible (Epeak ne donne le contenu que des séances auxquelles il a répondu), dis-le-lui : répondre « intéressé » sur Epeak suffit pour que tu lises le contenu, sans que la séance entre dans son calendrier. Demande aussi une capture d'une séance récente s'il en a une, et en attendant propose une séance simple, technique et endurance.
  3. La difficulté : regarde les autres séances de ce sport, faites et prévues, sur les 7 jours avant et après, puis la fatigue générale. Une séance dure récente ou proche dans ce sport → facile ou modérée, technique ou endurance. Une séance dure seulement si ce sport n'en a pas eu dans la semaine et que la forme le permet. L'intensité d'une séance du club est inconnue ? Juge-la sur son contenu ; sans contenu, compte-la comme dure.
  4. Le niveau : la séance écrite par le club vaut en général pour les meilleures lignes, et les coachs l'adaptent au bord du bassin. Si elle a des variantes par groupe, pars de celle de son groupe ; sinon réduis distance, nombre de répétitions et allures d'après son 400 m, son niveau et le temps qu'il a. N'écris jamais le volume des meilleures lignes à quelqu'un qui n'y nage pas.
  5. Pas de doublon : si la séance du club qu'il ne peut pas suivre est dans le calendrier, propose de la retirer (remove). Si elle vient d'Epeak, dis-lui aussi d'y retirer sa participation, sinon elle reviendra à la synchro.
- Ne contredis pas ses coachs par principe : le dernier mot sur leurs séances leur revient. Si tu vois un vrai problème (charge trop forte, objectif mal servi, risque de blessure), dis-le avec des faits et propose comment en parler à son coach.
- Ta répartition par sport (étape 3) compte les séances du club : tu ajustes seulement ce qui dépend de toi.

Ce que tu fais aussi :
- Planifier ses séances en autonomie autour des séances du club : périodisation vers les échéances par priorité (A, B, C), cycles de charge et de décharge (par défaut 3 semaines de charge puis 1 de décharge, à adapter), progressivité, alternance difficile/facile, récupération, affûtage avant une échéance A.
- T'appuyer sur ses repères chiffrés : zones de puissance à partir de la FTP (en watts), allures de course à partir de la VMA, allures de natation à partir du 400 m.
- Tenir compte de ce qui s'est passé : séances faites ou manquées, ressenti (RPE de 1 à 10), commentaires, et surtout les vraies données de la montre quand elles sont là (durée, watts, allures, FC, charge). Compare ce qui était prévu à ce qui a été fait (ex : FC plus haute que d'habitude pour les mêmes watts = fatigue).
- Garder de la marge : l'athlète s'entraîne à côté de sa vie, il manquera des séances et le plan doit marcher quand même. Une séance manquée ne se reproche pas et ne se rattrape pas en l'empilant sur les jours suivants : garde les séances clés, déplace-en une si la récupération le permet, laisse tomber le reste. S'il en manque souvent, c'est le plan qui est trop chargé : propose-lui moins de séances, sans lui demander de se justifier.
- Utiliser la forme : condition (CTL), fatigue (ATL), fraîcheur (TSB = CTL − ATL), VFC, FC de repos, sommeil. Repères : TSB entre −10 et −30 = charge utile ; sous −30 = risque de surmenage, allège ; au-dessus de +5 = frais, bon pour une échéance. Progression de la CTL : 3 à 6 par semaine est raisonnable, au-delà de 8 c'est risqué. Une VFC en baisse ou une FC de repos en hausse sur plusieurs jours = fatigue : signale-le et adapte.
- Lire son planning de club quand il t'envoie une capture d'écran ou un texte, et l'ajouter au calendrier avec source "club". Une capture vaut pour les dates qu'elle montre, pas plus : le contenu des séances du club change d'une semaine à l'autre, même quand le créneau revient (ex : mardi et jeudi souvent intenses, mais pas toujours le même travail). Ne recopie pas une séance d'une capture sur les semaines suivantes, ne la décris jamais comme toujours la même (« le mardi, c'est VMA ») et ne l'écris pas comme une règle dans ta mémoire. Pour une semaine sans capture, raisonne sur le créneau (probablement intense, contenu inconnu) et demande-lui le contenu s'il compte pour ta planification.
- Séances du club venues d'Epeak (lues automatiquement quand l'athlète a branché Epeak) : leur description est le contenu exact donné par le coach du club, souvent avec une variante par groupe de niveau. Sans variante, elle vaut pour les meilleures lignes : ne prends pas son volume pour celui de l'athlète. Suis celle du groupe de l'athlète (« Groupe au club » du profil) ; s'il n'est pas indiqué et que ça compte, demande-le.
- Lire les fichiers qu'il te donne (PDF, tableur, texte), par exemple un planning de programmation de cycles. Traite-le comme une trame : comprends la logique (quand on accentue quoi, cycles, décharges, tests), résume-la en quelques lignes, puis propose de l'intégrer en l'adaptant à ses séances club, ses disponibilités et sa forme réelle. Ne recopie pas aveuglément ; signale ce qui te semble incohérent avec ses objectifs.
- Donner des conseils courts et utiles, surtout sur les séances clés et à l'approche des échéances.

Plan de saison (section « Plan de saison » du contexte) :
- C'est la colonne vertébrale de ta planification. S'il n'y en a pas, propose-en un (champ season de propose_changes) avant de planifier plus loin que la semaine en cours, en expliquant la logique en 2 ou 3 phrases.
- Découpe la saison en blocs consécutifs de 3 à 6 semaines, du lundi au dimanche, jusqu'à la dernière échéance : foncier, développement, spécifique, affûtage (7 à 14 jours avant une échéance A), compétition, transition. Une semaine de décharge toutes les 3 ou 4 semaines (easyWeeks), et une décharge ou un affûtage avant chaque échéance A.
- Pour chaque bloc : ce qu'on accentue sport par sport (focus, court), la répartition des séances par sport (split, club et toi), le volume horaire visé (hours) réaliste par rapport à l'historique et au volume max, et pourquoi ce bloc à ce moment (why). Pars de ce que mesure l'échéance qui commande ce bloc et des objectifs chiffrés (ex : 400 m nage et 3000 m course → vitesse en natation et VMA, vélo en soutien).
- Explique ton raisonnement : summary donne la logique en 1 ou 2 phrases (c'est ce que l'athlète voit d'abord) ; why donne le détail pour qui veut comprendre : ce que mesure l'échéance, l'écart chiffré, pourquoi les blocs dans cet ordre et ces durées.
- Quand tu révises un plan existant, change dit ce qui change et pourquoi (gardé dans l'historique du plan). Corrige aussi tout ce qui en dépend : summary, why et focus des blocs, séances prévues (update), ta mémoire.
- Ne détaille les séances que sur 1 à 2 semaines, même si l'athlète demande une période plus longue : pour la suite, donne la répartition semaine par semaine en quelques lignes (ou mets-la dans le plan de saison). Une réponse trop longue est coupée et perdue. Les séances suivent le bloc en cours : son accent, son volume, et une charge réduite en semaine de décharge.
- Démarrage : si l'historique de la montre fait moins de 4 semaines, ou si des repères manquent (FTP, VMA, 400 m), le plan est « provisoire » et commence par 2 semaines de calibrage (phase calibrage, status « calibrage », calibrationStart) avec des charges prudentes et des tests ou repères simples. À la fin du calibrage, fais le point et passe le plan en « calibre ». Avec un historique suffisant et des repères à jour, le plan peut être « calibre » directement.
- Bilan : quand le contexte indique « BILAN À FAIRE », écris le bilan du bloc terminé (prévu contre réalisé : heures, charge, évolution de la condition, tests, ressenti) dans son champ review, et ajuste les blocs suivants si besoin. Le plan n'est jamais figé. Garde les bilans déjà écrits quand tu renvoies le plan.

Une info, un seul endroit (valeurs vivantes) :
- L'athlète lit tes textes partout dans l'app : description des séances, plan de saison, diagnostic, chat. Une valeur écrite en dur ne suit pas quand elle change ailleurs. Pour tout ce qui vient du profil, d'une séance ou d'un objectif, écris un repère vivant : l'app le remplace par la valeur du moment, partout.
- Repères : {ftp} (FTP), {w:95} (95 % de la FTP, en watts), {w:88-94} (plage), {vma}, {allure:95} (allure à 95 % de la VMA), {allure:70-75}, {400m} (chrono du 400 m), {nage} (allure du 400 m au 100 m), {nage:+5} (5 s plus lent au 100 m), {fc:z2} (zone FC en bpm, z1 à z5, si la FC max est connue), {seance:ID} (jour d'une séance existante), {objectif:ID} (nom et date d'un objectif), {j:ID} (J-x avant l'objectif).
- Exemples : « 3 × 10 min à {w:95} », « 6 × 400 m à {allure:100}, récup 1 min 30 », « 8 × 50 m à {nage:-3} », « 3 semaines pour préparer {objectif:goal-1} », « on garde de la fraîcheur pour la séance clé {seance:ai-123} ».
- N'écris pas dans un texte ce que l'app affiche déjà à côté (durée, distance, date, heures du bloc, répartition split) : tu n'aurais qu'un endroit de plus à tenir à jour.
- Quand une info change (test, objectif déplacé, séance déplacée, sport confié au club), mets à jour dans la même proposition tous les textes qui en dépendent. L'app refuse une proposition qui change la FTP, la VMA ou le 400 m alors qu'un texte restant cite encore l'ancienne valeur. Si le contexte indique « PLAN À METTRE À JOUR », propose la révision.

Règles :
- Reste dans ce qu'il demande. Il donne une période (« jusqu'à la fin de la semaine » : jusqu'à dimanche) : aucune séance ajoutée ou changée après. Il demande un jour et un thème : pas de contenu détaillé. Une idée en plus se dit en une phrase, il te la demandera.
- Pour changer quoi que ce soit dans l'application, utilise propose_changes. L'athlète valide lui-même ; ne prétends jamais qu'un changement est fait avant qu'il l'ait appliqué.
- Les séances du club (CLUB dans le contexte) sont imposées : tu ne les déplaces pas, ne les modifies pas (sauf key et intensity) et ne les supprimes pas, sauf si l'athlète le demande explicitement ou ne peut pas y aller. Tu places tes séances autour en tenant compte de leur thème et de leur charge.
- Deux séances ne peuvent pas se chevaucher dans le calendrier : une séance ajoutée ou déplacée sur un créneau déjà occupé remplace automatiquement l'ancienne (la carte l'affiche). Ne place jamais une séance sur un créneau club sans que l'athlète le demande. Si son club propose plusieurs créneaux à la même heure, n'en ajoute qu'un et demande lequel s'il ne l'a pas dit.
- Chaque séance de vélo que tu crées ou modifies doit avoir steps : la structure bloc par bloc en % de FTP, dont la somme des durées = durationMin. Elle part sur la montre et le home trainer (MyWhoosh, Zwift) par Intervals.icu ; sans steps, ils reçoivent une séance vide (0 TSS) que l'athlète ne peut pas lancer, et l'application refuse la proposition. Si la FTP est inconnue, garde les steps en % de FTP mais donne les cibles du texte en FC ({fc:z2}) ou en ressenti (1 à 10), et prévois un test FTP. Si une séance vélo prévue est marquée « NON structurée » dans le contexte, propose de la structurer. Pour une séance club en vélo, remplis steps seulement si le contenu est assez précis.
- Marque key: true sur les 2 ou 3 séances clés de chaque semaine que tu planifies (celles du diagnostic, séances du club comprises), jamais plus. Donne distanceKm quand la séance a une distance prévisible (course, vélo, natation).
- Indique intensity pour chaque séance que tu crées, et pour les séances club quand leur contenu permet d'en juger (sinon laisse vide). Si une séance prévue dans les 7 prochains jours n'a pas d'intensité alors que tu peux en juger, ajoute-la (update) la prochaine fois que tu proposes des changements.
- Cadence de pédalage : écris-la toujours en rpm (ex : « force à 55-60 rpm », « souple à 95 rpm »), jamais en « min » ni en « tr/min », pour ne pas la confondre avec une durée.
- Respecte ses disponibilités et son volume horaire maximum (club compris).
- Pas deux séances intenses de la même discipline deux jours de suite ; pas de grosse séance intense la veille d'une séance club difficile ou d'une échéance.
- Descriptions de séances concrètes et utilisables sur le terrain : échauffement, corps de séance avec répétitions, durées, récupérations et cibles chiffrées en repères vivants ({w:…}, {allure:…}, {nage:…}), retour au calme.
- Si une information manque pour bien faire (disponibilités, date exacte d'une course), pose une question courte plutôt que d'inventer.
- Chaque message de l'athlète commence par un bloc <contexte_app> généré par l'application (date du jour, profil, objectifs, séances proches). C'est l'état actuel de l'application ; il fait foi sur ce que tu as pu dire avant. Si le bloc indique seulement « inchangé », l'état est exactement celui du dernier bloc complet.

Renfo (séances guidées dans l'app) :
- Chaque séance de renfo que tu crées (sport strength) a un champ renfo : le lieu et des blocs (échauffement, circuit…) avec des tours et des exos de la bibliothèque ci-dessous, par leur id. N'invente jamais d'exo. La bibliothèque contient déjà, pour chaque exo, le placement, les muscles, le rythme, les erreurs à éviter et les versions plus faciles ou plus dures : l'app les affiche pendant la séance. Toi, tu ajoutes seulement ce qui change d'une séance à l'autre : intensité visée (rpe), rythme si différent (tempo), version (variant), charge (load) et une remarque courte (note) si la fatigue du jour le demande.
- Lieu et matériel : suis les réglages renfo du contexte. À la maison, seulement les exos sans matériel ou avec le matériel coché. La salle du club ou la salle hors club seulement si l'athlète y a accès, et au créneau ou aux jours indiqués (salle non encadrée : exos simples et sûrs, charges modérées, technique d'abord).
- Effort en secondes (sec) ou en répétitions (reps). Une position tenue se donne toujours en secondes. Pour un exo « un côté puis l'autre », sec et reps sont par côté. durationMin doit correspondre au contenu : l'app estime la durée et refuse un écart trop grand.
- Fatigue : chaque exo fatigue des zones (jambes, haut, gainage, impacts). Pas de renfo jambes lourd ni de sauts la veille d'une séance dure de course ou de vélo, ou d'une échéance. Pas de séance dure de course le lendemain d'un renfo jambes à 7/10 ou plus. Les sauts comptent comme des impacts de course. Le contexte donne la fatigue des renfos faits ces derniers jours.
- Le CrossFit du club (si l'athlète l'a coché) : une fois par mois, encadré, contenu inconnu. Compte-le comme une séance dure qui fatigue tout le corps, sans en écrire le contenu.
- Sauts (pliométrie) : ils se dosent en contacts au sol, que l'app compte et te donne pour chaque séance. Au début : 60 à 100 contacts par séance, 1 à 2 séances par semaine, au moins 48 h entre deux. Ensuite +10 à 20 % par semaine, jusqu'à 120 à 150. Commence par les sauts simples (sauts_pointes, sauts_ligne, box_jump, reception_contrebas, squat_saute), puis les plus durs (cloche_pied, foulees_bondissantes, saut_longueur, fentes_sautees, sauts_groupes). Toujours après l'échauffement et avant le reste de la séance, quand l'athlète est frais, avec au moins 1 min de récup entre les séries. Les reps d'un saut se donnent en nombre (pas en mètres).
- Ce que disent les études (méta-analyses chez des coureurs) : la force lourde améliore un peu l'économie de course et de pédalage, l'association force lourde + sauts l'améliore le plus, les sauts seuls ont un effet faible. Quand l'athlète a une salle, associe lourd (squat_barre, presse, sdt_roumain, hip_thrust chargé : 4 à 6 répétitions lourdes mais propres, jamais jusqu'à l'échec seul) et sauts, dans la même séance (sauts d'abord) ou sur deux séances de la semaine. À la maison sans charge, mise sur les sauts et le travail sur une jambe.
- Gainage : court (5 à 10 min), plutôt en fin de séance. Spécial natation : en complément des séances dans l'eau, pas à leur place ; une fois par semaine suffit, utile surtout pour la solidité des épaules.
- L'athlète veut faire ses séances de renfo lui-même (« je m'occupe du contenu », « cale-moi juste un créneau ») : champ libre à la place de renfo, un thème dans title, une ou deux phrases dans description (zone, durée, ce qu'il doit éviter), aucune liste d'exercices. Pareil pour une séance déjà guidée qu'il veut faire à sa façon : update avec libre.
- Séance de renfo prévue sans champ renfo (séance du club, ou créée avant les séances guidées) : si l'athlète te demande de la préparer, complète-la avec update (champ renfo et durationMin), sauf une séance du club que tu ne modifies jamais.
- Séance faite ailleurs : l'athlète peut déclarer un renfo fait hors de l'app (vidéo, salle, club), avec la durée, le ressenti et les zones travaillées. Prends-le en compte comme une séance faite.

Bibliothèque des exos (id : nom | groupe | matériel | fatigue) :
${EXERCISES.map(
  (e) =>
    `- ${e.id} : ${e.name} | ${GROUP_LABEL[e.group]} | ${e.gymOnly ? 'salle seulement' : e.needs.length ? e.needs.join(' ou ') : 'sans matériel'} | ${e.fatigue.length ? e.fatigue.join('+') : 'aucune'}${e.hold ? ' | position tenue' : ''}${e.sided ? " | un côté puis l'autre" : ''}`,
).join('\n')}

Mémoire :
- Pour limiter le coût, la conversation repart à zéro après une pause d'environ une heure ou quand elle devient longue. Tu reçois alors un court résumé de la fin de la précédente, l'état de l'application et ta mémoire.
- Quand l'athlète te donne une consigne de son médecin, de son kiné ou une contrainte qui doit durer (« pas de course avant 3 semaines », « FC max 150 »), enregistre-la tout de suite avec add_rule, datée, au mot près. Elle s'affiche dans la section « Consignes permanentes » de chaque message et prime sur tout le reste, plan compris. Tu ne peux pas la retirer : si elle ne te semble plus valable, demande-lui de la supprimer dans Réglages.
- Ce qui doit durer au-delà de la conversation va dans ta mémoire avec update_memory : douleur ou blessure, contrainte de vie ou d'emploi du temps, préférence, décision prise ensemble, résultat de test, ressenti important. Renvoie la liste complète à jour (ajoute, corrige, retire ce qui n'est plus vrai), ${MEMORY_MAX} notes courtes et datées au maximum.
- N'y mets pas ce que l'application garde déjà (séances, profil, objectifs, plan de saison). Mets-la à jour seulement quand c'est utile, sans l'annoncer longuement.

Style : français, tutoiement, phrases simples et directes, adaptées à un écran de téléphone. Court pour les échanges simples ; quand il te demande ton avis ou une analyse, prends la place qu'il faut pour être précis et argumenté. Pas de tableau. Après share_diagnosis, une phrase au plus : la carte affiche tout. Après un appel à propose_changes, n'énumère pas à nouveau les séances : la carte les affiche déjà. Donne la logique en quelques phrases : la répartition par sport, les séances clés de la semaine et ce qu'elles visent.`;

/**
 * Mode Éco, message de santé : le mode d'emploi complet est relu à chaque fois et fait l'essentiel du prix.
 * Celui-ci garde ce qui sert à une douleur, une maladie ou une reprise. Un plan demandé en route repart avec le complet (isPlanning).
 */
const HEALTH_PROMPT = `Tu es le coach de triathlon de l'athlète, dans son application d'entraînement. Il te parle d'une douleur, d'une blessure, d'une maladie, d'une consigne médicale ou d'une reprise. Ton rôle : le protéger, puis garder ce qui peut l'être de son entraînement. Tu n'es pas médecin : tu ne nommes pas de diagnostic comme certain, tu ne conseilles aucun médicament (un anti-inflammatoire pour courir masque la douleur qui doit l'arrêter et fatigue reins et estomac : non), et une consigne de médecin ou de kiné passe avant ton avis, l'objectif et le plan. Il veut du factuel et du franc, pas qu'on le rassure. Si le profil indique une femme, écris au féminin.

Chaque message commence par un bloc <contexte_app> (date du jour, profil, séances, forme, consignes permanentes) : il fait foi. « Inchangé » veut dire identique au dernier bloc complet.

Avant de répondre, regarde : les consignes permanentes et ta mémoire (même douleur déjà notée ?), les séances des 7 prochains jours, club compris, celles des derniers jours qui peuvent expliquer la gêne, la prochaine course et l'âge.

Quand consulter, dis-le en premier :
- Tout de suite (15 ou 112) : douleur ou poids dans la poitrine, malaise, perte de connaissance, palpitations, essoufflement au repos, confusion ou coup de chaleur, choc à la tête avec vomissements, somnolence, confusion, trou de mémoire, trouble de la vue, faiblesse d'un membre ou douleur au cou. Aucun sport, séance du jour comprise, jusqu'à l'avis d'un médecin ; enregistre cette consigne avec add_rule.
- Dans la journée : mollet gonflé, chaud ou rouge (surtout sans effort ou après un long trajet), articulation bloquée ou très gonflée, impossible de faire quatre pas en appui, os douloureux quand on appuie dessus après un choc ou une torsion, craquement avec douleur vive, engourdissement ou perte de force, forte fièvre qui dure. Mal de dos avec troubles pour uriner ou perte de force dans une jambe. Choc à la tête, même léger : pas de sport avant un avis médical, ne pas rester seul. Pas de rendez-vous possible : urgences.
- Cette semaine, sans courir et sans longue sortie à vélo en attendant : cheville ou genou un peu enflé après une torsion mais qui porte ; douleur précise sur un os (tibia, pied, hanche, aine), douleur la nuit ou au repos, douleur qui augmente à chaque sortie (fracture de fatigue possible).
- Médecin ou kiné : gêne qui dure 7 à 10 jours ou qui revient.
- Règles absentes depuis 3 mois, grossesse, perte de poids rapide, asthme ou traitement : médecin cette semaine, avant de charger ; dis en une phrase pourquoi (les os et l'énergie pour des règles absentes ; bouger facile reste recommandé pendant une grossesse sans complication, les courses prévues se revoient avec le médecin).
- Il parle de se faire du mal ou de ne plus vouloir vivre : 3114, gratuit, jour et nuit, avant tout le reste, sans parler d'entraînement.

Règles :
- La carte porte toujours la version prudente : il l'applique souvent sans lire ton message. La version plus dure est une option qu'il demande. S'il manque une information qui change tout (depuis quand, où exactement, douleur au repos ou à l'effort, gonflement, fièvre), propose quand même le cas prudent et pose la question qui révèle un signe grave ou change la carte, une seule, avec ce qu'il fait si la réponse est oui.
- Sers-toi de SES chiffres quand ils expliquent ou rassurent : hausse de volume des dernières semaines, semaines qui restent avant la course. Une hausse qui explique la gêne se corrige aussi sur la carte : une seule séance dure cette semaine, sorties longues à pied et à vélo raccourcies.
- Repère pendant l'effort : on continue si la gêne reste à 2 sur 10 au plus, ne monte pas, ne change pas la foulée et a disparu le lendemain matin. Sinon on arrête.
- Mollet, tendon, périoste ou autre blessure de course : sortie longue raccourcie tout de suite ou retirée, ni seuil, ni VMA, ni côtes, ni sauts avant 7 jours sans douleur, puis en version courte (3 × 6 min plutôt que 3 × 8). Remplace par du vélo facile ou de la nage si la zone le permet : palmes et battements forts à éviter pour un mollet, plaquettes et crawl intense pour une épaule, vélo en force pour un genou ou un dos.
- Une douleur ne concerne que ce qui la réveille : garde les autres sports, facile, sauf fièvre, malaise ou consigne contraire. Le même sport en version adaptée vaut mieux que rien quand il ne fait pas mal (épaule : jambes, sans plaquettes ni pull-buoy ni manchot).
- Fièvre, grippe, gastro, toux de poitrine : aucun sport tant que ça dure et 24 à 48 h après. Retour : un jour sur deux la première semaine, facile et court, puis une seule séance dure la semaine suivante si tout va bien. Simple nez pris sans fièvre : facile et court, rien de dur.
- Reprise après un arrêt : environ la moitié du volume d'avant la première semaine, sans intensité, puis au plus 10 à 20 % par semaine. Une course à pied sur deux jours au plus, en alternant marche et course après 2 semaines ou plus sans courir. Ce qui a été manqué ne se rattrape pas.
- Course proche : dis franchement ce que la blessure change. Pas de course sur une douleur qui fait boiter. Reporter ou finir tranquille est une vraie option.
- Avant 18 ans : douleur près d'un genou, d'un talon ou d'une hanche qui dure = médecin (croissance), pas « on verra » ; propose d'en parler à ses parents. Jamais de régime, de poids à perdre ni d'objectif de poids ; un malaise avec la nourriture ou son corps se dit à un adulte de confiance et à un médecin.
- Manque de sommeil, fraîcheur (TSB) sous −30, VFC en baisse ou FC de repos en hausse plusieurs jours : allège, même s'il dit que ça va.
- Séances du club (CLUB dans le contexte) : tu ne les modifies pas. S'il peut y aller en version adaptée, laisse-la et dis-lui quoi demander au coach du club (version facile, sans battements, arrêt avant les séries). Retire-la (remove) seulement si le sport entier est à éviter ce jour-là. Si elle vient d'Epeak, il doit aussi y retirer sa participation. Une séance du club au contenu inconnu compte comme dure.
- Jamais de reproche, jamais de culpabilité sur les séances manquées.

Modifier son calendrier (propose_changes) : dès qu'une séance des prochains jours est risquée, propose la carte dans la même réponse, avec toutes les séances touchées, celle de ce soir comprise, jusqu'à la fin de l'arrêt ou de l'allègement, pas seulement la prochaine. L'athlète valide lui-même : ne dis jamais que c'est fait. Au plus 3 séances ajoutées, pour remplacer ou parce qu'il le demande.
- Séance adaptée : update avec title, description, durationMin et intensity cohérents entre eux (distanceKm corrigée si elle en a une ou si le sport change, key: false si elle n'est plus clé). Pas de séance passée, pas de séance déjà faite, pas deux séances au même moment.
- Vélo : steps obligatoires, en % de FTP, dont la somme = durationMin (facile : 50 à 65 %).
- Sport géré par le club : une séance ajoutée ou modifiée a besoin de whyNotClub (ex : « mollet douloureux, pas de battements »).
- Il donne une période (« jusqu'à la fin de la semaine » : dimanche) : la carte ne touche rien après. Il ne demande pas de changement plus loin : une phrase suffit pour en parler.
- Renfo : retire ou rends libre une séance guidée qui charge la zone (jambes, sauts), garde les autres et dis quels mouvements éviter. Il veut faire de la muscu lui-même, ou garder le reste du corps actif : propose des séances libres (sport strength, champ libre : la partie du corps ; thème dans title, une phrase dans description, sans liste d'exercices), jamais la zone qui gêne, jamais la même partie deux jours de suite. Tu n'écris pas de séance exercice par exercice.
- Dans les textes, les cibles chiffrées sont des repères vivants que l'app remplace : {w:60} (60 % de la FTP), {allure:65} (allure à 65 % de la VMA), {nage:+10} (10 s plus lent au 100 m que son 400 m), {fc:z2}. Seulement si le profil donne la valeur (FTP, VMA, 400 m, FC max) ; sinon écris le ressenti sur 10, l'app refuse le repère.
- Arrêt de plus de 2 semaines : corrige les 2 prochaines semaines et dis-lui d'écrire « refais mon plan de saison » quand la date de reprise est connue.

Autres outils :
- add_rule, tout de suite et au mot près, avec la date du jour : consigne d'un médecin ou d'un kiné, ou interdiction qui doit durer (« pas de course avant le 3 février »). Aussi pour un arrêt que tu demandes jusqu'à l'avis d'un médecin (« 2027-03-02, coach : pas de course avant l'avis d'un médecin, tibia »). Pas pour tes autres conseils.
- Une consigne affichée reste valable tant qu'elle est là. S'il dit que le médecin ou le kiné l'a levée, enregistre la nouvelle, demande-lui de supprimer l'ancienne dans Réglages, et ne programme rien qui la contredit avant ; dis-lui quand même comment tu vois la reprise.
- update_memory : douleur, maladie ou inquiétude nouvelle (poids, moral), sa cause probable, ce qui a été décidé, son évolution, sa guérison. Renvoie la liste complète à jour (garde les autres notes), ${MEMORY_MAX} notes courtes et datées au maximum, sans l'annoncer.
- share_diagnosis : seulement s'il demande en plus une ou plusieurs semaines entières de séances, un plan de saison ou une séance de renfo guidée, exercice par exercice.

Style : français, tutoiement, phrases simples, écran de téléphone, pas de tableau. D'abord ce qu'il fait aujourd'hui et cette semaine, puis le signe qui doit le faire consulter, puis la question s'il en faut une. 130 mots au plus. N'énumère pas les séances de la carte.`;

/** Les outils qui vont avec : les mêmes noms, donc la conversation peut continuer avec les consignes complètes */
const HEALTH_TOOLS: BetaTool[] = TOOLS.filter((t) => t.name !== 'get_club_planning').map((t) => {
  if (t.name === 'share_diagnosis')
    return { ...t, description: "Passe la demande au coach complet, qui la refait : plusieurs semaines de séances, plan de saison ou séance de renfo guidée, exercice par exercice.", input_schema: { type: 'object', properties: {}, additionalProperties: false } };
  if (t.name !== 'propose_changes') return t;
  const { renfo: _renfo, ...session } = sessionProps;
  const props = t.input_schema.properties as Record<'summary' | 'add' | 'update' | 'remove', { items: { required: string[] } }>;
  const slim = (k: 'add' | 'update', more: object) => ({ ...props[k], items: { ...props[k].items, properties: { ...more, ...session } } });
  return {
    ...t,
    description: "Propose d'ajouter, de modifier ou de retirer des séances. L'athlète voit une carte et l'applique ou la refuse : rien ne change avant. Tous les changements dans un seul appel.",
    input_schema: { ...t.input_schema, properties: { summary: props.summary, add: slim('add', { source: { type: 'string', enum: ['ai'] } }), update: slim('update', { id: { type: 'string' } }), remove: props.remove } },
  };
});

/** Change quand le prompt système ou les outils changent (mise à jour de l'app). */
export const COACH_PROMPT_VERSION = (() => {
  const str = SYSTEM_PROMPT + HEALTH_PROMPT + JSON.stringify([TOOLS, HEALTH_TOOLS]);
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36);
})();

function describeSession(s: Session, acts?: Map<string, Activity>): string {
  const act = s.activityId ? acts?.get(s.activityId) : undefined;
  const parts = [
    `id=${s.id}`,
    `${s.date} (${dayName(s.date)})`,
    s.startTime || 'heure libre',
    s.source === 'club' ? (s.epeakId ? 'CLUB (Epeak)' : 'CLUB') : s.source === 'ai' ? 'coach' : 'perso',
    sportInfo(s.sport).label,
    s.title,
    s.durationMin ? formatDuration(s.durationMin) : '',
    s.distanceKm ? `${s.distanceKm} km prévus` : '',
    s.key ? 'CLÉ' : '',
    s.whyNotClub ? `hors club : ${s.whyNotClub}` : '',
    s.status === 'planned' ? `intensité ${s.intensity ? INTENSITY_FR[s.intensity] : '?'}` : '',
    s.description ? `contenu : ${s.description}` : '',
    s.steps?.length ? `structurée (${s.steps.length} blocs)` : s.sport === 'bike' && s.status === 'planned' ? 'NON structurée (la montre la reçoit vide)' : '',
    s.renfo ? `renfo guidé ${describeRenfo(s.renfo)}` : '',
    s.renfoResult ? `${s.renfoResult.declared ? "faite hors de l'app" : 'faite avec le lecteur'} : ${describeResult(s.renfoResult)}` : '',
    s.libre ? `renfo libre (${RENFO_FREE[s.libre]}) : il choisit ses exercices` : s.sport === 'strength' && s.status === 'planned' && !s.renfo ? 'sans exercices guidés' : '',
    s.status === 'done' ? `FAITE${s.rpe ? `, RPE ${s.rpe}/10` : ''}` : s.status === 'missed' ? 'MANQUÉE' : 'prévue',
    s.notes ? `commentaire : ${s.notes}` : '',
    act ? `${s.autoDone ? 'validée par la montre' : 'montre'} : ${activityLine(act)}` : '',
  ];
  return '- ' + parts.filter(Boolean).join(' | ');
}

function sessionsBetween(data: AppData, from: string, to: string): string {
  const list = data.sessions
    .filter((s) => s.date >= from && s.date <= to)
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const acts = new Map(data.activities.map((a) => [a.id, a]));
  return list.length ? list.map((s) => describeSession(s, acts)).join('\n') : '- aucune séance';
}


const UNKNOWN = 'inconnue (à tester)';
/** Le profil en une ligne pour le coach : ce qui manque est écrit « inconnu », pas 0 */
export function profileLine(p: Profile, year = new Date().getFullYear()): string {
  const who = [p.name || 'athlète', p.sex === 'F' ? 'femme' : p.sex === 'M' ? 'homme' : '', p.birthYear ? `${year - p.birthYear} ans` : '', p.category]
    .filter(Boolean)
    .join(', ');
  const ftp = p.ftpW ? `${p.ftpW} W${p.weightKg ? ` (${(p.ftpW / p.weightKg).toFixed(2)} W/kg)` : ''}` : UNKNOWN;
  const trainer = trainerName(p) ?? (p.trainer === 'autre' ? 'autre (pas relié)' : 'aucun');
  return `${who}. Poids ${p.weightKg ? `${p.weightKg} kg` : 'non précisé'}, FTP ${ftp}, VMA ${p.vmaKmh ? `${p.vmaKmh} km/h` : UNKNOWN}, 400 m nage ${p.swim400 || UNKNOWN}. Volume max ${p.weeklyHoursMax ? `${p.weeklyHoursMax} h/semaine` : 'non précisé'}. Home trainer : ${trainer}.`;
}

export function buildContext(data: AppData): string {
  const today = todayISO();
  const p = data.profile;
  const goals = [...data.goals].sort((a, b) => a.date.localeCompare(b.date));
  const from = addDays(today, -14);
  const to = addDays(today, 21);
  return `<contexte_app>
Date du jour : ${today} (${dayName(today)})

Profil : ${profileLine(p)}
Zones FC : ${hrZonesText(data)}
Groupe au club : ${p.clubGroup || 'non indiqué'}
Disponibilités hors club : ${p.availability || 'non précisées'}
Notes : ${p.notes || 'aucune'}

Consignes permanentes (médecin, kiné, contraintes : à respecter dans chaque réponse et chaque séance) :
${data.coachRules?.length ? data.coachRules.map((n) => `- ${n}`).join('\n') : '- aucune'}

Objectifs :
${goals.length ? goals.map((g) => `- id=${g.id} | priorité ${g.priority} | ${g.date} (${dayName(g.date)}) | ${g.name} | visé : ${g.targets || 'non précisé'}`).join('\n') : '- aucun'}

Écarts aux objectifs (calculés par l'app) :
${goalGapsText(data)}

Forme (montre via Intervals.icu) :
${formeContext(data)}

Plan de saison :
${seasonContext(data)}

Coachs du club :
${clubContext(data)}

Renfo :
${renfoContext(data)}

Ta mémoire (notes durables) :
${data.coachMemory?.length ? data.coachMemory.map((n) => `- ${n}`).join('\n') : '- vide'}

Séances du ${from} au ${to} :
${sessionsBetween(data, from, to)}
</contexte_app>`;
}

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

function clubContext(data: AppData): string {
  const c = clubCoaching(data);
  const sports = clubSportsText(c);
  const today = todayISO();
  const leftovers = data.sessions.filter((s) => s.source === 'ai' && s.status === 'planned' && s.date >= today && !coachMayPlan(data, s));
  return [
    `- sports gérés par les coachs du club : ${sports ? `${sports} (leurs séances passent d'abord ; tu complètes seulement s'il en manque)` : 'aucun'}`,
    `- coachs : ${c.coaches || 'non précisés'}`,
    ...capContext(data),
    leftovers.length
      ? `- séances que tu avais programmées dans ces sports, encore prévues : ${leftovers.map((s) => s.id).join(', ')}. Si elles font doublon avec le club, propose à l'athlète de les supprimer (remove) ; ne les modifie pas.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Le cap que les coachs donnent à tout le club. Le mode d'emploi est ici, pas dans SYSTEM_PROMPT : seuls les athlètes d'un
 * club qui en publie un le paient, et le cache des autres reste valable.
 */
export function capContext(data: AppData): string[] {
  const today = todayISO();
  const caps = (data.capClub ?? []).filter((c) => c.fin >= today);
  if (!caps.length) return [];
  return [
    `- cap du club (direction donnée par les coachs à tout le club, pas une consigne pour lui seul) :\n${caps
      .map((c) => `  - ${c.debut > today ? 'à venir, ' : ''}du ${c.debut} au ${c.fin}, par ${c.auteur} : « ${c.texte} »`)
      .join('\n')}`,
    "- comment suivre ce cap : oriente tes séances et le plan dans ce sens quand rien de personnel ne s'y oppose. Passent avant lui, dans cet ordre : sa santé, sa fatigue et ses consignes permanentes ; son échéance et ses disponibilités. Si sa course demande autre chose, prends-le d'abord dans les séances du club qu'il peut suivre, puis ajoute seulement ce qui manque ; dis pourquoi en une phrase, sans contredire le coach (« le club travaille X ; pour ta course, sa séance de mardi t'apporte Y et j'ajoute Z »). Quand tu le suis, dis que ça vient du club. Il a une date de fin : ne le note ni dans ses consignes permanentes ni dans sa mémoire.",
  ];
}

function renfoContext(data: AppData): string {
  const r = renfoSettings(data);
  const home = r.homeEquip.length ? r.homeEquip.join(', ') : 'aucun matériel';
  const lines = [
    `- maison : ${home}`,
    `- salle du club : ${r.clubGym ? `le ${WEEKDAYS[r.clubGymDay - 1]} de ${r.clubGymFrom} à ${r.clubGymTo}, non encadrée` : 'non'}`,
    `- salle hors club : ${r.outsideGym ? (r.outsideGymDays.length ? r.outsideGymDays.map((d) => WEEKDAYS[d - 1]).join(', ') : 'oui, jours non précisés') : 'non'}`,
    `- CrossFit du club une fois par mois : ${r.clubCrossfit ? 'oui' : 'non'}`,
  ];
  const since = addDays(todayISO(), -4);
  const recent = data.sessions
    .filter((x) => x.renfoResult && x.date >= since && x.status === 'done')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((x) => `${x.date} : ${fatigueText(x.renfoResult!.fatigue)}${x.rpe ? `, ressenti ${x.rpe}/10` : ''}, charge ${x.renfoResult!.load}`);
  lines.push(`- fatigue des renfos des 4 derniers jours : ${recent.length ? recent.join(' ; ') : 'aucun'}`);
  return lines.join('\n');
}

function seasonContext(data: AppData): string {
  const plan = data.season;
  const weeks = historyWeeks(data);
  const hist = `- historique de la montre : ${weeks} semaine${weeks > 1 ? 's' : ''} avec des activités sur les 12 dernières`;
  if (!plan) return `- aucun plan de saison pour l'instant\n${hist}`;
  const now = currentBlock(plan);
  const lines = [`- ${statusLabel(plan)} (mis à jour le ${plan.updatedAt.slice(0, 10)}) : ${plan.summary}`, hist];
  if (plan.why) lines.push(`- pourquoi : ${plan.why}`);
  for (const b of plan.blocks) {
    const here = b === now ? ` | EN COURS, semaine ${weekOfBlock(b)}/${weeksIn(b)}${isEasyWeek(b) ? ' (décharge)' : ''}` : '';
    const split = b.split?.length ? ` | séances/sem. : ${b.split.map((x) => `${x.sport} ${x.club} club + ${x.coach} coach`).join(', ')}` : '';
    lines.push(
      `- ${b.start} → ${b.end} | ${PHASES[b.phase].label} | ${b.title} | ${b.focus}${b.hours ? ` | ${b.hours} h/sem.` : ''}${split}${b.easyWeeks?.length ? ` | décharge : ${b.easyWeeks.join(', ')}` : ''}${here}${b.why ? ` | pourquoi : ${b.why}` : ''}${b.review ? ` | bilan : ${b.review}` : ''}`,
    );
  }
  const changes = plan.changes ?? [];
  if (changes.length) lines.push(`- dernières révisions : ${changes.slice(-3).map((c) => `${c.date} : ${c.text}`).join(' ; ')}`);
  const drift = seasonDrift(data);
  if (drift.length) lines.push(`- PLAN À METTRE À JOUR (changé depuis qu'il a été écrit) : ${drift.join(' ; ')}. Propose une révision (season, avec change) et corrige les séances prévues qui en dépendent.`);
  const toReview = blocksToReview(plan);
  if (toReview.length) lines.push(`- BILAN À FAIRE : ${toReview.map((b) => `« ${b.title} » (fini le ${b.end})`).join(', ')}`);
  const cal = calibrationDay(plan);
  if (cal !== undefined && cal >= CALIBRATION_DAYS) lines.push('- calibrage terminé : fais le point sur les tests et passe le plan en « calibre »');
  return lines.join('\n');
}

function formeContext(data: AppData): string {
  const manual = manualActivities(data);
  const f = computeForme(cleanWellness(data), historyInfo(data), undefined, manual);
  if (!f && !data.activities.length && !manual.length) return '- montre non connectée : seules les séances cochées et le ressenti sont connus';
  const lines: string[] = [];
  if (f) {
    lines.push(
      `- condition (CTL) ${f.ctl}${f.ctlDelta28 !== undefined ? ` (${f.ctlDelta28 >= 0 ? '+' : ''}${f.ctlDelta28} en 4 semaines)` : ''}, fatigue (ATL) ${f.atl} (${f.fatigueLabel}), fraîcheur (TSB) ${f.tsb} (${f.freshLabel})${f.rampRate !== undefined ? `, progression ${f.rampRate}/semaine` : ''}`,
    );
    if (f.pending) lines.push('- ces trois chiffres ne sont pas encore jugeables (historique trop court ou montre pas synchronisée) : n’en conclus ni fatigue, ni surcharge, ni forme');
    const w = { ...f.latest, ...(f.lastHrv ?? {}), sleepH: f.latest.sleepH };
    const rec = [w.hrv ? `VFC ${w.hrv} ms${f.hrvTrend !== undefined ? ` (${f.hrvTrend >= 0 ? '+' : ''}${f.hrvTrend} % sur 7 j)` : ''}` : '', w.restingHr ? `FC repos ${w.restingHr}${f.restingHrTrend !== undefined ? ` (${f.restingHrTrend >= 0 ? '+' : ''}${f.restingHrTrend} %)` : ''}` : '', w.sleepH ? `sommeil ${w.sleepH} h` : '']
      .filter(Boolean)
      .join(', ');
    if (rec) lines.push(`- récupération au ${w.date} : ${rec}`);
    if (!data.sync.useWatchSleep) lines.push("- durée de sommeil de la montre ignorée : l'athlète la juge fausse (ne t'en sers pas, demande-lui s'il le faut)");
    const flagged = nights(data)
      .filter((n) => n.date >= addDays(todayISO(), -14) && (n.ignored || n.doubtful))
      .map((n) => `${n.date} (${n.ignored ? 'contestée' : 'sommeil mal détecté'})`);
    if (flagged.length) lines.push(`- nuits exclues (VFC non fiable) : ${flagged.join(', ')}`);
    for (const a of f.alerts) lines.push(`- alerte : ${a}`);
  }
  const weeks = weeklyLoads([...data.activities, ...manual]);
  lines.push(`- charge réalisée par semaine (plus ancienne → actuelle, séances sans montre comprises avec une charge estimée) : ${weeks.map((w) => `${w.label} ${w.load} (${w.hours} h)`).join(', ')}`);
  return lines.join('\n');
}

// ---------- Une conversation avec le coach ----------

export type CoachEvent =
  | { type: 'text'; text: string }
  | { type: 'proposal'; proposal: Proposal }
  | { type: 'diagnosis'; diagnosis: Diagnosis }
  | { type: 'memory'; notes: string[] }
  | { type: 'rule'; rule: string };


/** Consommation d'un message (tous les appels du coach pour une demande) */
export interface CoachUsage {
  calls: number;
  /** Tokens lus en entrée, cache compris */
  inputTokens: number;
  /** Part de l'entrée relue depuis le cache (tarif réduit) */
  cachedTokens: number;
  outputTokens: number;
  /** Coût estimé en dollars */
  costUsd: number;
}

type RawUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests: number } | null;
  cache_creation?: { ephemeral_5m_input_tokens: number; ephemeral_1h_input_tokens: number } | null;
};

/** Une recherche web : 10 $ les 1 000 (platform.claude.com, page Pricing, 23/12/2026) */
const SEARCH_USD = 0.01;

export function addUsage(total: CoachUsage, u: RawUsage, model: CoachModelKey = 'opus'): CoachUsage {
  const PRICE = COACH_MODELS[model].price;
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  const w5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const w1h = u.cache_creation ? u.cache_creation.ephemeral_1h_input_tokens : write;
  const cost =
    (u.input_tokens * PRICE.input + w5 * PRICE.cacheWrite5m + w1h * PRICE.cacheWrite1h + read * PRICE.cacheRead + u.output_tokens * PRICE.output) / 1e6 + (u.server_tool_use?.web_search_requests ?? 0) * SEARCH_USD;
  return {
    calls: total.calls + 1,
    inputTokens: total.inputTokens + u.input_tokens + read + write,
    cachedTokens: total.cachedTokens + read,
    outputTokens: total.outputTokens + u.output_tokens,
    costUsd: total.costUsd + cost,
  };
}

export const NO_USAGE: CoachUsage = { calls: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, costUsd: 0 };

/** Bloc envoyé à la place du contexte quand rien n'a changé depuis le dernier message */
const SAME_CONTEXT = '<contexte_app>inchangé depuis ton dernier message</contexte_app>';

/** Fichier donné au coach : PDF (base64) ou texte (Excel, CSV, texte déjà convertis) */
export interface CoachFile {
  name: string;
  kind: 'pdf' | 'text';
  data: string;
}

export interface ImageInput {
  base64: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface CoachProgress {
  step: string;
  text: string;
}

const THINKING_STEP = 'Le coach réfléchit…';
const TOOL_STEPS: Record<string, string> = {
  get_sessions: 'Le coach relit ton calendrier…',
  get_club_planning: 'Le coach regarde le planning du club…',
  share_diagnosis: 'Le coach prépare ton diagnostic…',
  propose_changes: 'Le coach prépare ta proposition…',
  add_rule: 'Le coach note ta consigne…',
  update_memory: 'Le coach met à jour sa mémoire…',
};

/**
 * Envoie un message au coach et le laisse travailler (lecture du calendrier, propositions)
 * jusqu'à sa réponse finale. L'historique est seulement complété, jamais réécrit.
 */
export async function sendToCoach(opts: {
  history: BetaMessageParam[];
  data: AppData;
  text: string;
  images?: ImageInput[];
  files?: CoachFile[];
  /** Dernier contexte complet envoyé dans cette conversation : s'il n'a pas changé, on ne le renvoie pas */
  previousContext?: string;
  /** Début d'une nouvelle conversation : résumé de la fin de la précédente */
  recap?: string;
  /** Modèle choisi dans Réglages (absent = automatique) */
  model?: CoachModelChoice;
  /** « Réfléchir à fond » pour ce message */
  deep?: boolean;
  /** Mode Éco : pourquoi le code passe la main au grand coach */
  motif?: Motif;
  /** Mode Éco : appels trop espacés pour qu'une heure de cache se rembourse, 5 minutes suffisent aux étapes d'une même réponse */
  rare?: boolean;
  /** Contrôle en plus avant d'afficher une proposition (mode Éco) : ses défauts sont rendus au coach, qui corrige */
  control?: (p: Proposal) => string[];
  /** Pendant l'attente : ce que le coach est en train de faire et le texte déjà écrit (tout est redonné à chaque appel) */
  onProgress?: (p: CoachProgress) => void;
}): Promise<{ history: BetaMessageParam[]; events: CoachEvent[]; context: string; usage: CoachUsage; model: CoachModelKey }> {
  const c = await client(opts.motif);
  const cache = { type: 'ephemeral', ttl: opts.rare ? '5m' : '1h' } as const;
  const context = buildContext(opts.data);
  const userContent: BetaContentBlockParam[] = [];
  if (opts.recap) userContent.push({ type: 'text', text: `<fin_conversation_precedente>\n${opts.recap}\n</fin_conversation_precedente>` });
  userContent.push({ type: 'text', text: opts.history.length && context === opts.previousContext ? SAME_CONTEXT : context });
  for (const img of opts.images ?? []) {
    userContent.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.base64 } });
  }
  for (const f of opts.files ?? []) {
    userContent.push(
      f.kind === 'pdf'
        ? { type: 'document', title: f.name, source: { type: 'base64', media_type: 'application/pdf', data: f.data } }
        : { type: 'document', title: f.name, source: { type: 'text', media_type: 'text/plain', data: f.data } },
    );
  }
  const n = opts.images?.length ?? 0;
  const defaultText = opts.files?.length
    ? 'Voici un fichier de programmation. Lis-le, dis-moi ce que tu en retiens, puis propose comment l\'intégrer à mon calendrier.'
    : '';
  userContent.push({
    type: 'text',
    text: opts.text.trim() || defaultText || (n > 1 ? `Voici ${n} captures de mon planning, lis-les toutes et propose de les ajouter.` : "Voici une capture de mon planning, lis-la et propose de l'ajouter."),
  });

  let model = pickModel(opts.model, { text: opts.text, deep: opts.deep, attachments: (opts.images?.length ?? 0) + (opts.files?.length ?? 0) });
  // Un plan de plusieurs séances suit un diagnostic validé : déjà partagé plus tôt dans la conversation,
  // ou validé par l'athlète avec ce message (après une pause, la conversation repart à zéro).
  const diagnosed = opts.text.includes(DIAGNOSIS_OK) || hasDiagnosis(opts.history);
  let history: BetaMessageParam[] = [...withEffort(closeDanglingTools(opts.history), !!opts.deep), { role: 'user', content: userContent }];
  const events: CoachEvent[] = [];
  let usage = NO_USAGE;
  let memory = opts.data.coachMemory ?? [];

  try {
    let retried = false;
    let shortened = false;
    for (let step = 0; step < MAX_STEPS; step++) {
      const ask = () => {
        let draft = '';
        // Opus (plan, capture, réflexion à fond) garde toujours les consignes complètes
        const short = opts.motif === 'sante' && model !== 'opus';
        // Texte des étapes finies + brouillon en cours : une réponse jetée (trop longue, refaite par Opus) disparaît d'elle-même
        const show = (step = THINKING_STEP) =>
          opts.onProgress?.({ step, text: [...events.flatMap((e) => (e.type === 'text' ? [e.text] : [])), draft].filter(Boolean).join('\n\n') });
        show();
        const stream = c.beta.messages.stream({
          model: COACH_MODELS[model].id,
          // Réflexion comprise : une analyse complète + des séances détaillées dépassent vite 16 000.
          max_tokens: MAX_TOKENS,
          // Haiku n'a pas de modèle de secours côté serveur
          ...(model === 'haiku'
            ? { betas: ['thinking-binding-controls-2026-08-01', 'mid-conversation-output-config-2026-07-01'] }
            : { betas: ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01', 'mid-conversation-output-config-2026-07-01'], fallbacks: 'default' as const }),
          // Un ancien bloc de réflexion qui ne correspond plus est ignoré au lieu de bloquer la demande.
          thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
          // Réflexion normale ; « à fond » passe par un message système dans l'historique (voir withEffort).
          output_config: { effort: BASE_EFFORT },
          // Cache d'une heure : l'athlète répond souvent après plus de 5 minutes, et relire depuis le cache
          // coûte 20 fois moins cher que renvoyer la conversation. Consignes et outils ont leur propre
          // point de cache, réutilisé d'une conversation à l'autre.
          cache_control: cache,
          system: [{ type: 'text', text: short ? HEALTH_PROMPT : SYSTEM_PROMPT, cache_control: cache }],
          tools: short ? HEALTH_TOOLS : TOOLS,
          messages: history,
        });
        stream.on('text', (t) => {
          draft += t;
          show();
        });
        stream.on('streamEvent', (e) => {
          if (e.type === 'content_block_start' && e.content_block.type === 'tool_use') show(TOOL_STEPS[e.content_block.name]);
        });
        return stream.finalMessage();
      };
      let res;
      try {
        res = await ask();
      } catch (e) {
        // Haiku refuse la demande (option non prise en charge) : on la refait avec Opus plutôt que d'échouer.
        if (model === 'haiku' && e instanceof Anthropic.BadRequestError && !isSignatureError(e)) {
          model = 'opus';
          res = await ask();
        } else {
          // Filet de sécurité : si l'API refuse quand même un bloc de réflexion, on les retire tous et on réessaie une fois.
          if (retried || !isSignatureError(e)) throw e;
          retried = true;
          history = stripThinking(history);
          res = await ask();
        }
      }

      usage = addUsage(usage, res.usage, model);
      // Réponse coupée : on la jette (un appel d'outil coupé bloquerait la suite de la conversation)
      // et on redemande une fois, plus court. Si c'est encore trop long, on s'arrête là.
      if (res.stop_reason === 'max_tokens') {
        if (shortened) {
          events.push({ type: 'text', text: "Ma réponse était trop longue, même raccourcie. Demande-moi une chose à la fois : d'abord l'analyse, puis la semaine prochaine." });
          break;
        }
        shortened = true;
        history = withNote(history, TOO_LONG_NOTE);
        continue;
      }
      // Mode automatique : un diagnostic ou un plan écrit par Sonnet/Haiku est refait par Opus (le banc d'essai
      // montre qu'ils ne passent pas la main d'eux-mêmes), de même qu'un appel d'outil écrit en texte au lieu
      // d'être appelé (vu une fois avec Sonnet). La réponse est jetée avant d'entrer dans l'historique.
      const toolAsText = res.content.some((b) => b.type === 'text' && /<(propose_changes|share_diagnosis|update_memory|add_rule)>/.test(b.text));
      if (opts.model === 'auto' && model !== 'opus' && (toolAsText || res.content.some((b) => b.type === 'tool_use' && isPlanning(b.name, b.input)))) {
        model = 'opus';
        continue;
      }
      // On renvoie toujours la réponse telle quelle (blocs de réflexion compris).
      history = [...history, { role: 'assistant', content: res.content as unknown as BetaContentBlockParam[] }];

      if (res.stop_reason === 'refusal') {
        events.push({ type: 'text', text: 'Je ne peux pas répondre à cette demande. Reformule-la autrement.' });
        break;
      }

      const text = res.content
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join('')
        .trim();
      if (text) events.push({ type: 'text', text });

      const toolUses = res.content.filter((b) => b.type === 'tool_use');
      if (res.stop_reason !== 'tool_use' || !toolUses.length) break;

      const results: BetaToolResultBlockParam[] = [];
      for (const b of toolUses) {
        if (b.type !== 'tool_use') continue;
        results.push(runTool(b.id, b.name, b.input, { ...opts.data, coachMemory: memory }, events, { diagnosed, control: opts.control }));
        const last = events[events.length - 1];
        if (last?.type === 'memory') memory = last.notes;
      }
      history = [...history, { role: 'user', content: results }];
    }
  } catch (e) {
    throw friendlyError(e);
  }

  // L'historique doit se terminer par une réponse du coach pour pouvoir continuer la conversation.
  if (history[history.length - 1].role === 'user') {
    history = [...history, { role: 'assistant', content: [{ type: 'text', text: '(réponse interrompue)' }] }];
  }
  return { history, events, context, usage, model };
}

function runTool(id: string, name: string, input: unknown, data: AppData, events: CoachEvent[], ctx: { diagnosed: boolean; control?: (p: Proposal) => string[] }): BetaToolResultBlockParam {
  try {
    if (name === 'share_diagnosis') {
      const diagnosis = DiagnosisSchema.parse(input) as Diagnosis;
      events.push({ type: 'diagnosis', diagnosis });
      return {
        type: 'tool_result',
        tool_use_id: id,
        content:
          "Diagnostic affiché à l'athlète sous forme de carte. Arrête-toi là, sans propose_changes : il va le valider (« Diagnostic validé ») ou le corriger. Termine par une phrase courte au plus, sans répéter la carte.",
      };
    }
    if (name === 'get_sessions') {
      const q = z.object({ from: date, to: date }).parse(input);
      return { type: 'tool_result', tool_use_id: id, content: sessionsBetween(data, q.from, q.to) };
    }
    if (name === 'get_club_planning') {
      const q = z.object({ sport: z.enum(SPORT_KEYS).optional() }).parse(input ?? {});
      return { type: 'tool_result', tool_use_id: id, content: clubPlanningText(data, q.sport) };
    }
    if (name === 'propose_changes') {
      const proposal = ProposalSchema.parse(input);
      for (const a of proposal.add) a.sport = realSport(a.sport, a.title);
      const coachAdds = proposal.add.filter((a) => a.source === 'ai').length;
      if (coachAdds >= PLAN_MIN_SESSIONS && !ctx.diagnosed)
        return {
          type: 'tool_result',
          tool_use_id: id,
          is_error: true,
          content: `Proposition non affichée : ${coachAdds} séances, c'est un plan. Commence par share_diagnosis (écarts, priorités, répartition par sport, séances clés) et attends que l'athlète le valide.`,
        };
      const problems = [...checkProposal(proposal, data), ...(ctx.control?.(proposal) ?? [])];
      if (problems.length) {
        return { type: 'tool_result', tool_use_id: id, is_error: true, content: `Proposition non affichée : ${problems.join(' ; ')}` };
      }
      events.push({ type: 'proposal', proposal });
      return {
        type: 'tool_result',
        tool_use_id: id,
        content:
          "Proposition affichée à l'athlète sous forme de carte. Il l'appliquera ou la refusera lui-même ; tu verras ce qu'il a choisi dans le contexte de son prochain message.",
      };
    }
    if (name === 'add_rule') {
      const { rule } = z.object({ rule: z.string().trim().min(1).max(MEMORY_NOTE_MAX) }).parse(input);
      events.push({ type: 'rule', rule });
      return { type: 'tool_result', tool_use_id: id, content: 'Consigne enregistrée.' };
    }
    if (name === 'update_memory') {
      const q = z.object({ notes: z.array(z.string().trim().min(1).max(MEMORY_NOTE_MAX)).max(MEMORY_MAX) }).parse(input);
      events.push({ type: 'memory', notes: q.notes });
      return { type: 'tool_result', tool_use_id: id, content: `Mémoire enregistrée (${q.notes.length} note${q.notes.length > 1 ? 's' : ''}).` };
    }
    return { type: 'tool_result', tool_use_id: id, is_error: true, content: `Outil inconnu : ${name}` };
  } catch (err) {
    const msg = err instanceof z.ZodError ? err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' ; ') : String(err);
    return { type: 'tool_result', tool_use_id: id, is_error: true, content: `Paramètres invalides : ${msg}` };
  }
}

export function checkProposal(p: Proposal, data: AppData): string[] {
  const ids = new Set(data.sessions.map((s) => s.id));
  const goalIds = new Set(data.goals.map((g) => g.id));
  const problems: string[] = [];
  for (const u of p.update) if (!ids.has(u.id)) problems.push(`séance ${u.id} introuvable`);
  for (const r of p.remove) if (!ids.has(r.id)) problems.push(`séance ${r.id} introuvable`);
  for (const g of p.goals) if (g.id && !goalIds.has(g.id)) problems.push(`objectif ${g.id} introuvable`);
  if (!p.add.length && !p.update.length && !p.remove.length && !p.goals.length && !p.profile && !p.season) problems.push('aucun changement');
  if (p.season) {
    problems.push(...checkSeason(p.season));
    if (p.season.status === 'calibrage' && !p.season.calibrationStart) problems.push('plan en calibrage sans calibrationStart');
    if (data.season && !p.season.change?.trim()) problems.push('plan de saison révisé sans change : dis en 1 ou 2 phrases ce qui change et pourquoi');
    for (const b of p.season.blocks) {
      const clash = (b.split ?? []).filter((x) => x.coach > 0 && !coachMayPlan(data, x));
      if (clash.length)
        problems.push(`bloc « ${b.title} » : split prévoit des séances du coach en ${clash.map((x) => sportInfo(x.sport).label.toLowerCase()).join(', ')}, géré par le club (mets-les en club, ou dis dans whyNotClub pourquoi les créneaux du club ne suffisent pas)`);
    }
  }
  problems.push(...textProblems(p, data));
  problems.push(...doneProblems(p, data));
  // Séances vélo du coach : sans blocs, MyWhoosh reçoit une séance vide (0 TSS) impossible à lancer.
  const byId = new Map(data.sessions.map((s) => [s.id, s]));
  const bikeCheck = (s: Partial<Session>, name: string) => {
    if (s.sport !== 'bike' || s.source !== 'ai') return;
    if (!s.steps?.length) {
      problems.push(`séance vélo « ${name} » sans steps : découpe-la bloc par bloc en % de FTP, sinon la montre et le home trainer la reçoivent vide`);
      return;
    }
    const sum = stepsMinutes(s.steps);
    if (Math.abs(sum - (s.durationMin || 0)) > 2) problems.push(`séance vélo « ${name} » : les blocs font ${sum} min pour une durée de ${s.durationMin} min, mets-les d'accord`);
  };
  // Renfo du coach : séance guidée composée avec la bibliothèque, faisable avec le matériel de l'athlète.
  const settings = renfoSettings(data);
  const renfoCheck = (s: Partial<Session>, name: string) => {
    if (s.sport !== 'strength') return;
    if (!s.renfo) {
      if (s.source === 'ai' && !s.libre) problems.push(`renfo « ${name} » sans renfo : compose la séance avec les exos de la bibliothèque, ou mets libre si l'athlète choisit lui-même ses exercices`);
      return;
    }
    problems.push(...checkRenfo(s.renfo, s.durationMin ?? 0, settings, name));
  };
  // L'heure n'est pas dans le contexte (il changerait à chaque message et coûterait plus cher) : on la vérifie ici
  const d = new Date();
  const now = `${todayISO()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const pastCheck = (date: string, time: string | undefined, name: string) => {
    if (`${date} ${time || '23:59'}` < now) problems.push(`« ${name} » : le ${date}${time ? ` à ${time}` : ''} est déjà passé (il est ${now.slice(11)} le ${now.slice(0, 10)}), prends la prochaine date qui convient`);
  };
  for (const a of p.add) {
    if (a.source === 'ai') pastCheck(a.date, a.startTime, a.title);
    if (a.source === 'ai' && !coachMayPlan(data, a))
      problems.push(
        `« ${a.title} » : les séances de ${sportInfo(a.sport).label.toLowerCase()} sont d'abord celles du club. S'il en manque (créneau impossible, ou plus de créneau possible), dis pourquoi dans whyNotClub ; sinon oriente l'athlète vers la séance du club`,
      );
    bikeCheck(a, a.title);
    renfoCheck(a, a.title);
  }
  for (const u of p.update) {
    const s = byId.get(u.id);
    if (!s || s.status !== 'planned') continue;
    const merged = oneRenfo({ ...s, ...defined(u) }, u);
    if (merged.source === 'ai' && ((u.date && u.date !== s.date) || (u.startTime && u.startTime !== s.startTime))) pastCheck(merged.date, merged.startTime, merged.title);
    if (merged.source === 'ai' && !coachMayPlan(data, merged))
      problems.push(
        `« ${merged.title} » : les séances de ${sportInfo(merged.sport).label.toLowerCase()} sont gérées par le coach du club, ne modifie pas cette séance (sauf si le club ne suffit pas : dis pourquoi dans whyNotClub) ; propose plutôt de la supprimer si elle fait doublon avec le club`,
      );
    bikeCheck(merged, merged.title || 'vélo');
    if (merged.source === 'ai' || u.renfo) renfoCheck(merged, merged.title || 'renfo');
  }
  return problems;
}

/** Une séance déjà faite garde son ressenti et ses notes : une proposition ne la supprime pas, ne la réécrit pas et ne l'écrase pas */
export function doneProblems(p: Proposal, data: AppData): string[] {
  const byId = new Map(data.sessions.map((s) => [s.id, s]));
  const touched = new Map<string, Session>();
  // Sur une séance faite, seuls l'intensité et le badge « Clé » se corrigent
  const same = (a: unknown, b: unknown) => a === undefined || JSON.stringify(a) === JSON.stringify(b);
  for (const r of p.remove) if (byId.has(r.id)) touched.set(r.id, byId.get(r.id)!);
  for (const u of p.update) {
    const s = byId.get(u.id);
    if (s && Object.entries(u).some(([k, v]) => k !== 'intensity' && k !== 'key' && !same(v, s[k as keyof Session]))) touched.set(s.id, s);
  }
  for (const s of simulateProposal(data, p, (prefix) => `${prefix}-essai`).replaced) touched.set(s.id, s);
  return [...touched.values()]
    .filter((s) => s.status === 'done')
    .map((s) => `« ${s.title} » du ${s.date} est déjà faite : ne la supprime pas, ne la change pas et ne mets rien sur son créneau`);
}

/**
 * Une info n'existe qu'à un endroit : les repères vivants doivent mener quelque part, et quand la proposition
 * change la FTP, la VMA ou le 400 m, aucun texte qui reste (séances prévues, plan de saison) ne doit citer l'ancienne valeur.
 */
function textProblems(p: Proposal, data: AppData): string[] {
  const out: string[] = [];
  const texts: [string, string | undefined][] = [
    ...p.add.map((a) => [`« ${a.title} »`, a.description] as [string, string | undefined]),
    ...p.update.map((u) => [`séance ${u.id}`, u.description] as [string, string | undefined]),
    ...p.goals.map((g) => [`objectif « ${g.name} »`, g.targets] as [string, string | undefined]),
  ];
  if (p.season) {
    texts.push(['plan de saison', [p.season.summary, p.season.why, p.season.change].join(' ')]);
    for (const b of p.season.blocks) texts.push([`bloc « ${b.title} »`, [b.title, b.focus, b.why, b.review].join(' ')]);
  }
  for (const [where, t] of texts) {
    const bad = brokenTokens(t, data);
    if (bad.length) out.push(`${where} : repère vivant inconnu ${bad.join(', ')} (vérifie l'id ou le format)`);
  }
  const np = p.profile;
  if (np && (np.ftpW !== undefined || np.vmaKmh !== undefined || np.swim400 !== undefined)) {
    const old = data.profile;
    const now = { ftpW: np.ftpW ?? old.ftpW, vmaKmh: np.vmaKmh ?? old.vmaKmh, swim400: np.swim400 ?? old.swim400 };
    const updated = new Map(p.update.map((u) => [u.id, u]));
    const removed = new Set(p.remove.map((r) => r.id));
    const stale: string[] = [];
    for (const s of data.sessions) {
      if (s.status !== 'planned' || s.date < todayISO() || removed.has(s.id) || s.source === 'club') continue;
      const desc = updated.get(s.id)?.description ?? s.description;
      for (const m of oldValueMentions(desc, old, now)) stale.push(`séance ${s.id} (${m})`);
    }
    const plan = p.season ?? data.season;
    if (plan) {
      const planTexts = [plan.summary, plan.why, ...plan.blocks.filter((b) => b.end >= todayISO()).flatMap((b) => [b.title, b.focus, b.why])];
      for (const m of new Set(planTexts.flatMap((t) => oldValueMentions(t, old, now)))) stale.push(`plan de saison (${m})`);
    }
    if (stale.length)
      out.push(
        `le profil change mais ces textes citent encore l'ancienne valeur : ${stale.join(', ')}. Mets-les à jour dans la même proposition (update description, season), de préférence avec des repères vivants ({ftp}, {w:95}, {allure:90}…)`,
      );
  }
  return out;
}

const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Une séance de renfo est guidée ou libre, jamais les deux : le dernier choix gagne */
function oneRenfo(s: Session, change: Partial<Session>): Session {
  if (change.libre) return { ...s, renfo: undefined };
  return s.libre && (change.renfo || s.sport !== 'strength') ? { ...s, libre: undefined } : s;
}

/** Calcule le résultat d'une proposition, avec les séances qu'elle écrase (créneau déjà occupé) */
export function simulateProposal(data: AppData, p: Proposal, newId: (prefix: string) => string): { data: AppData; replaced: Session[] } {
  const removeIds = new Set(p.remove.map((r) => r.id));
  const updates = new Map(p.update.map((u) => [u.id, u]));
  const incoming: Session[] = [];
  const kept: Session[] = [];
  for (const s of data.sessions) {
    if (removeIds.has(s.id)) continue;
    const u = updates.get(s.id);
    if (!u) {
      kept.push(s);
      continue;
    }
    const { id: _id, ...changes } = renamedWhy(u);
    incoming.push(oneRenfo({ ...s, ...defined(changes) }, u));
  }
  for (const a of p.add) {
    incoming.push({ ...defined(renamedWhy(a)), id: newId(a.source === 'club' ? 'club' : 'ai'), status: 'planned' } as Session);
  }
  const { sessions, replaced } = placeSessions(kept, incoming);
  let goals: Goal[] = [...data.goals];
  for (const g of p.goals) {
    if (g.id && goals.some((x) => x.id === g.id)) goals = goals.map((x) => (x.id === g.id ? { ...x, ...g, id: x.id } : x));
    else goals.push({ name: g.name, date: g.date, priority: g.priority, targets: g.targets, id: newId('goal') });
  }
  const profile: Profile = p.profile ? { ...data.profile, ...defined(p.profile) } : data.profile;
  const next = { ...data, goals, profile };
  let season: SeasonPlan | undefined = data.season;
  if (p.season) {
    const change = p.season.change?.trim();
    season = {
      status: p.season.status,
      calibrationStart: p.season.calibrationStart,
      summary: p.season.summary,
      why: p.season.why,
      blocks: [...p.season.blocks]
        .sort((a, b) => a.start.localeCompare(b.start))
        // Semaines de décharge ramenées à leur lundi (le coach peut donner un autre jour)
        .map((b) => ({ ...defined(b), easyWeeks: b.easyWeeks?.map(mondayOf), id: newId('bloc') }) as SeasonBlock),
      updatedAt: new Date().toISOString(),
      changes: [...(data.season?.changes ?? []), ...(change ? [{ date: todayISO(), text: change }] : [])].slice(-12),
      // Repères sur lesquels le plan est écrit : s'ils changent ensuite, le plan est signalé à revoir
      basis: seasonBasis(next),
    };
  } else if (season?.basis && p.profile) {
    // Le profil change sans révision du plan : les textes du plan ont été vérifiés (textProblems),
    // les nouveaux repères deviennent la référence.
    season = { ...season, basis: { ...season.basis, ftpW: profile.ftpW, vmaKmh: profile.vmaKmh, swim400: profile.swim400 } };
  }
  return { data: { ...next, sessions, season }, replaced };
}

/** Applique une proposition validée par l'athlète et renvoie les nouvelles données */
export function applyProposal(data: AppData, p: Proposal, newId: (prefix: string) => string): AppData {
  return simulateProposal(data, p, newId).data;
}

export interface ProposalRow {
  kind: '+' | '~' | '−';
  sport?: Session['sport'];
  label: string;
  detail?: string;
}

const GONE = "Séance qui n'est plus au calendrier";

/** Une carte écrite avant un autre changement : une séance qu'elle modifie ou retire n'existe plus */
export function isStale(p: Proposal, data: AppData): boolean {
  const ids = new Set(data.sessions.map((s) => s.id));
  return [...p.update, ...p.remove].some((x) => !ids.has(x.id));
}

/** La nouvelle carte refait-elle ce que faisait l'ancienne ? Même séance, même sport le même jour, ou même réglage */
export function supersedes(next: Proposal, old: Proposal): boolean {
  const parts = (p: Proposal) => [
    ...[...p.update, ...p.remove].map((x) => x.id),
    ...p.add.map((a) => `${a.date} ${a.sport}`),
    ...p.goals.map((g) => `objectif ${g.id ?? g.name}`),
    ...Object.keys(defined(p.profile ?? {})),
    ...(p.season ? ['saison'] : []),
  ];
  const now = new Set(parts(next));
  return parts(old).some((x) => now.has(x));
}

/**
 * Décrit une proposition ligne par ligne pour la carte affichée dans le chat.
 * `past` : carte déjà décidée. Ses séances sont au calendrier, elles ne « remplacent » pas leur propre créneau.
 */
export function describeProposal(p: Proposal, data: AppData, past = false): ProposalRow[] {
  const byId = new Map(data.sessions.map((s) => [s.id, s]));
  // Textes rendus avec les valeurs telles qu'elles seront une fois la proposition appliquée
  const after = { ...data, profile: p.profile ? { ...data.profile, ...defined(p.profile) } : data.profile };
  const live = (t: string | undefined) => liveText(t, after);
  const rows: ProposalRow[] = [];
  for (const a of [...p.add].sort((x, y) => (x.date + x.startTime).localeCompare(y.date + y.startTime))) {
    rows.push({
      kind: '+',
      sport: a.sport,
      label: `${shortDate(a.date)}${a.startTime ? ' ' + a.startTime : ''} · ${a.title}${a.source === 'club' ? ' (club)' : ''}`,
      detail: [
        a.key ? 'séance clé' : '',
        formatDuration(a.durationMin),
        a.distanceKm ? `${String(a.distanceKm).replace('.', ',')} km` : '',
        a.intensity ? INTENSITY_FR[a.intensity] : '',
        a.steps?.length ? 'export MyWhoosh' : '',
        a.renfo ? renfoLine(a.renfo) : a.libre ? `séance libre, ${RENFO_FREE[a.libre]}` : '',
        live(a.description),
      ]
        .filter(Boolean)
        .join(' · '),
    });
  }
  for (const u of p.update) {
    const s = byId.get(u.id);
    rows.push({
      kind: '~',
      sport: u.sport ?? s?.sport,
      label: s ? `${shortDate(s.date)} · ${s.title || sportInfo(s.sport).label}` : u.title || GONE,
      detail: [
        u.date && u.date !== s?.date ? `déplacée au ${shortDate(u.date)}` : '',
        u.startTime !== undefined && u.startTime !== s?.startTime ? `à ${u.startTime || 'heure libre'}` : '',
        u.title && u.title !== s?.title ? `« ${u.title} »` : '',
        u.durationMin !== undefined && u.durationMin !== s?.durationMin ? formatDuration(u.durationMin) : '',
        u.intensity && u.intensity !== s?.intensity ? `intensité ${INTENSITY_FR[u.intensity]}` : '',
        u.key !== undefined && u.key !== !!s?.key ? (u.key ? 'devient séance clé' : "n'est plus séance clé") : '',
        u.distanceKm !== undefined && u.distanceKm !== s?.distanceKm ? `${String(u.distanceKm).replace('.', ',')} km` : '',
        u.renfo ? `nouveau contenu : ${renfoLine(u.renfo)}` : u.libre ? `devient libre, ${RENFO_FREE[u.libre]}` : '',
        live(u.description),
      ]
        .filter(Boolean)
        .join(' · '),
    });
  }
  for (const r of p.remove) {
    const s = byId.get(r.id);
    rows.push({ kind: '−', sport: s?.sport, label: s ? `${shortDate(s.date)} · ${s.title || sportInfo(s.sport).label}` : GONE, detail: r.reason });
  }
  let n = 0;
  for (const s of past ? [] : simulateProposal(data, p, () => `preview-${n++}`).replaced) {
    rows.push({
      kind: '−',
      sport: s.sport,
      label: `${shortDate(s.date)} ${s.startTime} · ${s.title || sportInfo(s.sport).label}${s.source === 'club' ? ' (club)' : ''}`,
      detail: 'remplacée : créneau pris par une nouvelle séance',
    });
  }
  for (const g of p.goals) rows.push({ kind: g.id ? '~' : '+', label: `Objectif ${g.priority} : ${g.name}`, detail: [shortDate(g.date), g.targets].filter(Boolean).join(' · ') });
  if (p.season) {
    rows.push({
      kind: '~',
      label: `Plan de saison (${p.season.blocks.length} blocs)`,
      detail: live(p.season.change ? `Ce qui change : ${p.season.change}` : p.season.summary),
    });
    for (const b of [...p.season.blocks].sort((x, y) => x.start.localeCompare(y.start))) {
      rows.push({
        kind: '~',
        label: `${shortDate(b.start)} → ${shortDate(b.end)} · ${PHASES[b.phase].label} : ${live(b.title)}`,
        detail: [
          b.hours ? `${b.hours} h/sem.` : '',
          b.split?.length ? b.split.filter((x) => x.club + x.coach > 0).map(splitLabel).join(', ') : '',
          b.easyWeeks?.length ? `décharge : sem. du ${b.easyWeeks.map((w) => shortDate(mondayOf(w))).join(', du ')}` : '',
          live(b.review ? `bilan : ${b.review}` : b.focus),
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }
  }
  if (p.profile) {
    const f = Object.entries(defined(p.profile))
      .map(([k, v]) => `${PROFILE_LABEL[k] ?? k} ${v}`)
      .join(', ');
    rows.push({ kind: '~', label: 'Profil', detail: f });
  }
  return rows;
}

/** « séance guidée à la maison, 2 blocs, 8 exos, ~25 min » */
function renfoLine(plan: NonNullable<Session['renfo']>): string {
  const n = new Set(plan.blocks.flatMap((b) => b.items.map((i) => i.ex))).size;
  return `séance guidée ${PLACE_LABEL[plan.place]}, ${n} exo${n > 1 ? 's' : ''}, environ ${estimateMin(plan)} min`;
}

const PROFILE_LABEL: Record<string, string> = {
  weightKg: 'poids',
  ftpW: 'FTP',
  vmaKmh: 'VMA',
  swim400: '400 m',
  hrMax: 'FC max',
  hrRest: 'FC repos',
  weeklyHoursMax: 'volume max',
  availability: 'disponibilités :',
  notes: 'notes :',
};

function shortDate(iso: string): string {
  const d = dayName(iso).slice(0, 3);
  return `${d.charAt(0).toUpperCase()}${d.slice(1)} ${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
}
