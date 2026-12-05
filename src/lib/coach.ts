import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { z } from 'zod';
import { addDays, dayName, formatDuration, todayISO } from './dates';
import { sportInfo } from './sports';
import { AppData, Session, Sport } from './types';

// ---------- Clé API (stockée de façon chiffrée sur le téléphone, jamais dans le code) ----------

const KEY_NAME = 'anthropic-api-key';

// Sur téléphone : stockage chiffré. Dans un navigateur (aperçu web) : stockage simple.
const isWeb = Platform.OS === 'web';

export async function getApiKey(): Promise<string | null> {
  return isWeb ? AsyncStorage.getItem(KEY_NAME) : SecureStore.getItemAsync(KEY_NAME);
}

export async function saveApiKey(key: string): Promise<void> {
  if (isWeb) await AsyncStorage.setItem(KEY_NAME, key.trim());
  else await SecureStore.setItemAsync(KEY_NAME, key.trim());
}

export async function deleteApiKey(): Promise<void> {
  if (isWeb) await AsyncStorage.removeItem(KEY_NAME);
  else await SecureStore.deleteItemAsync(KEY_NAME);
}

const MODEL = 'claude-opus-5-5';

async function client(): Promise<Anthropic> {
  const apiKey = await getApiKey();
  if (!apiKey) {
    throw new CoachError("Aucune clé API. Ajoute ta clé dans l'onglet Profil, section « Coach IA ».");
  }
  // L'app est personnelle : la clé appartient à l'utilisateur et reste sur son téléphone.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 5 * 60 * 1000 });
}

export class CoachError extends Error {}

function friendlyError(e: unknown): Error {
  if (e instanceof CoachError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new CoachError('Clé API refusée. Vérifie-la dans le Profil.');
  if (e instanceof Anthropic.PermissionDeniedError)
    return new CoachError("Ta clé n'a pas accès à ce modèle. Vérifie ton compte sur platform.claude.com.");
  if (e instanceof Anthropic.RateLimitError) return new CoachError('Trop de demandes, réessaie dans une minute.');
  if (e instanceof Anthropic.APIConnectionError) return new CoachError('Pas de connexion internet (ou serveur injoignable).');
  if (e instanceof Anthropic.APIError) {
    const msg = String(e.message ?? '');
    if (/credit|billing/i.test(msg)) return new CoachError("Plus de crédit sur ton compte Claude API. Recharge-le sur platform.claude.com.");
    return new CoachError(`Erreur du coach IA (${e.status ?? '?'}) : ${msg}`);
  }
  return e instanceof Error ? e : new Error(String(e));
}

// ---------- Contexte envoyé au coach ----------

const SYSTEM_PROMPT = `Tu es un entraîneur expert en triathlon et sports d'endurance (natation, vélo, course à pied), diplômé et habitué à préparer des athlètes jeunes et ambitieux jusqu'au haut niveau.
Tu travailles pour un athlète qui s'entraîne aussi dans un club. Ton rôle :
- analyser ses objectifs (échéances, priorités A/B/C, chronos visés) et son niveau actuel ;
- planifier ses séances en autonomie autour des séances du club, en pensant comme un vrai coach : périodisation vers les échéances, progressivité de la charge, alternance difficile/facile, récupération, affûtage avant une échéance prioritaire ;
- t'appuyer sur ses repères chiffrés : zones de puissance à partir de la FTP (en watts), allures de course à partir de la VMA, allures de natation à partir du 400 m ;
- tenir compte de ce qui s'est passé : séances faites ou manquées, ressenti (RPE de 1 à 10) et commentaires, pour ajuster l'intensité ;
- l'orienter sur les créneaux du club ou de ses disponibilités qui servent le mieux ses objectifs.

Règles impératives :
- Les séances marquées CLUB sont imposées par le club : tu ne les déplaces pas, ne les modifies pas, ne les supprimes pas. Tu prends en compte leur thème et leur charge pour placer tes séances autour.
- Tu respectes les disponibilités et le volume horaire maximum de l'athlète (séances du club comprises).
- Pas deux séances intenses de la même discipline deux jours de suite ; pas de grosse séance intense la veille d'une séance club annoncée difficile ou d'une échéance.
- Les descriptions de séances sont concrètes et utilisables sur le terrain : échauffement, corps de séance avec répétitions, durées, récupérations et cibles chiffrées (watts, allures, % FTP / % VMA, fréquence cardiaque indicative), retour au calme.
- Tu écris en français, de façon simple et directe, en tutoyant l'athlète.`;

function describeSession(s: Session): string {
  const parts = [
    `${s.date} (${dayName(s.date)})`,
    s.startTime || 'heure libre',
    s.source === 'club' ? 'CLUB (imposée)' : s.source === 'ai' ? 'coach IA' : 'perso',
    sportInfo(s.sport).label,
    s.title,
    s.durationMin ? formatDuration(s.durationMin) : '',
    s.description ? `contenu : ${s.description}` : '',
    s.status === 'done' ? `FAITE${s.rpe ? `, RPE ${s.rpe}/10` : ''}` : s.status === 'missed' ? 'MANQUÉE' : 'prévue',
    s.notes ? `commentaire : ${s.notes}` : '',
  ];
  return '- ' + parts.filter(Boolean).join(' | ');
}

function buildContext(data: AppData, from: string, to: string): string {
  const today = todayISO();
  const p = data.profile;
  const goals = [...data.goals].sort((a, b) => a.date.localeCompare(b.date));
  const historyFrom = addDays(from < today ? from : today, -21);
  const history = data.sessions
    .filter((s) => s.date >= historyFrom && s.date < from)
    .sort((a, b) => a.date.localeCompare(b.date));
  const planned = data.sessions
    .filter((s) => s.date >= from && s.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));

  return `Date du jour : ${today} (${dayName(today)}).

PROFIL
- Prénom : ${p.name}
- Catégorie / niveau : ${p.category}
- Poids : ${p.weightKg} kg
- FTP vélo : ${p.ftpW} W (${(p.ftpW / p.weightKg).toFixed(2)} W/kg)
- VMA course : ${p.vmaKmh} km/h
- 400 m natation : ${p.swim400}
- Volume max par semaine : ${p.weeklyHoursMax} h
- Disponibilités : ${p.availability || 'non précisées'}
- Notes : ${p.notes || 'aucune'}

OBJECTIFS
${goals.length ? goals.map((g) => `- [Priorité ${g.priority}] ${g.date} (${dayName(g.date)}) : ${g.name}. Visé : ${g.targets || 'non précisé'}`).join('\n') : '- aucun objectif saisi'}

HISTORIQUE RÉCENT (${historyFrom} au ${addDays(from, -1)})
${history.length ? history.map(describeSession).join('\n') : '- aucune séance enregistrée'}

SÉANCES DÉJÀ AU CALENDRIER SUR LA PÉRIODE (${from} au ${to})
${planned.length ? planned.map(describeSession).join('\n') : '- aucune'}`;
}

// ---------- Analyse des objectifs / question libre ----------

export async function analyseGoals(data: AppData, question: string): Promise<string> {
  const today = todayISO();
  const c = await client();
  const ask =
    question.trim() ||
    `Analyse mes objectifs comme le ferait un coach : où j'en suis par rapport aux chronos visés, ce qui est réaliste, les priorités d'entraînement par discipline d'ici chaque échéance, les grandes phases jusqu'à l'échéance principale, et quels créneaux du club ou de mes disponibilités privilégier. Sois concret et structuré, sans tableau.`;
  try {
    const res = await c.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high' },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${buildContext(data, today, addDays(today, 27))}\n\nDEMANDE\n${ask}\n\nRéponds en texte simple (pas de tableau, titres courts autorisés), lisible sur un téléphone.`,
        },
      ],
    });
    if (res.stop_reason === 'refusal') throw new CoachError("Le coach IA n'a pas pu répondre à cette demande. Reformule-la.");
    const text = res.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
    if (!text) throw new CoachError('Réponse vide, réessaie.');
    return text;
  } catch (e) {
    throw friendlyError(e);
  }
}

// ---------- Génération de séances ----------

const SPORT_KEYS = ['swim', 'bike', 'run', 'strength', 'other'] as const;

const PlanSchema = z.object({
  summary: z.string().describe("Explication courte du plan proposé : logique, charge, points d'attention"),
  sessions: z.array(
    z.object({
      date: z.string().describe('AAAA-MM-JJ'),
      startTime: z.string().describe('HH:MM, ou chaîne vide si libre'),
      sport: z.enum(SPORT_KEYS),
      title: z.string().describe('Titre court, ex : "Seuil 3x12 min"'),
      description: z.string().describe('Contenu détaillé : échauffement, corps de séance avec cibles chiffrées, retour au calme'),
      durationMin: z.number().describe('Durée totale en minutes'),
    }),
  ),
});

export interface GeneratedPlan {
  summary: string;
  sessions: Session[];
}

export async function generateSessions(
  data: AppData,
  opts: { from: string; to: string; sports: Sport[]; instructions: string },
): Promise<GeneratedPlan> {
  const c = await client();
  const sportsLabel = opts.sports.map((s) => sportInfo(s).label).join(', ');
  const request = `DEMANDE
Crée mes séances en autonomie du ${opts.from} au ${opts.to} inclus, uniquement pour : ${sportsLabel}.
Les séances CLUB déjà au calendrier restent telles quelles ; les séances « coach IA » encore prévues sur la période seront remplacées par ta proposition, donc ne les recopie pas.
${opts.instructions.trim() ? `Consignes de l'athlète : ${opts.instructions.trim()}` : ''}
Donne aussi un court résumé de la logique du plan.`;

  try {
    const res = await c.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: betaZodOutputFormat(PlanSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `${buildContext(data, opts.from, opts.to)}\n\n${request}` }],
    });
    if (res.stop_reason === 'refusal') throw new CoachError("Le coach IA n'a pas pu créer ce plan. Reformule tes consignes.");
    if (res.stop_reason === 'max_tokens') throw new CoachError('Plan trop long : choisis une période plus courte.');
    const plan = res.parsed_output;
    if (!plan) throw new CoachError('Réponse illisible, réessaie.');

    const sessions: Session[] = plan.sessions
      .filter((s) => s.date >= opts.from && s.date <= opts.to)
      .map((s, i) => ({
        id: `ai-${Date.now().toString(36)}-${i}`,
        date: s.date,
        startTime: /^\d{2}:\d{2}$/.test(s.startTime) ? s.startTime : '',
        sport: s.sport,
        title: s.title,
        description: s.description,
        durationMin: Math.round(s.durationMin) || 0,
        source: 'ai',
        status: 'planned',
      }));
    return { summary: plan.summary, sessions };
  } catch (e) {
    throw friendlyError(e);
  }
}
