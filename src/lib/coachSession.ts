import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { Diagnosis, diagnosisText } from './diagnosis';
import { isHealth } from './moteur/faits';

// Quand faire repartir la conversation du coach à zéro, pour limiter le coût.
// Chaque message renvoie toute la conversation. Tant que le cache (1 heure) est chaud, la relire coûte peu ;
// une fois le cache expiré, tout est refacturé plein tarif. Après une pause, ou quand la conversation
// devient trop longue, on repart donc d'une conversation neuve : le coach garde l'état de l'application,
// sa mémoire et un court résumé de la fin de la conversation précédente.

/** Pause après laquelle on repart à zéro (sous l'heure du cache, mesurée depuis le début du dernier appel) */
export const SESSION_GAP_MIN = 50;
/** Taille estimée au-delà de laquelle on repart à zéro */
export const SESSION_MAX_TOKENS = 60_000;

const IMAGE_TOKENS = 1_600; // capture réduite à 1568 pixels de haut
const PDF_TOKENS = 20_000; // estimation grossière, un PDF fait souvent plusieurs pages

/** Estimation grossière de la taille de la conversation en tokens (3 caractères de français ≈ 1 token) */
export function estimateTokens(history: BetaMessageParam[]): number {
  let chars = 0;
  let extra = 0;
  for (const m of history) {
    if (typeof m.content === 'string') {
      chars += m.content.length;
      continue;
    }
    for (const b of m.content ?? []) {
      if (b.type === 'image') extra += IMAGE_TOKENS;
      else if (b.type === 'document') {
        const src = b.source as { type: string; data?: string };
        if (src.type === 'text' && typeof src.data === 'string') chars += src.data.length;
        else extra += PDF_TOKENS;
      } else chars += JSON.stringify(b).length;
    }
  }
  return Math.round(chars / 3) + extra;
}

export type ResetReason = 'pause' | 'taille';

/** Faut-il repartir d'une conversation neuve avant ce message ? */
export function resetReason(history: BetaMessageParam[], lastAt: number | undefined, now = Date.now()): ResetReason | null {
  if (!history.length) return null;
  if (!lastAt || now - lastAt > SESSION_GAP_MIN * 60_000) return 'pause';
  if (estimateTokens(history) > SESSION_MAX_TOKENS) return 'taille';
  return null;
}

export interface RecapItem {
  role: 'user' | 'coach';
  text?: string;
  proposal?: { summary: string };
  diagnosis?: Diagnosis;
  status?: 'pending' | 'applied' | 'rejected' | 'replaced';
  error?: boolean;
  /** Début d'une conversation neuve */
  divider?: boolean;
  /** Simple information affichée dans le chat (ex : mémoire mise à jour) */
  notice?: boolean;
}

/** Un message sur une seule ligne et entier s'il parle de santé : la suite de la conversation doit le voir */
const said = (t: string, n: number) => cut(t.replace(/\s*\n\s*/g, ' / '), isHealth(t) ? 2000 : n);
const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n).trimEnd() + ' […]' : t);

/** Résumé de la fin de la conversation précédente : dernier échange en texte, sans images ni contexte */
export function buildRecap(items: RecapItem[]): string {
  // Seulement la conversation qui se termine (depuis le dernier séparateur)
  let start = 0;
  items.forEach((it, i) => {
    if (it.divider) start = i + 1;
  });
  const conv = items.slice(start).filter((it) => !it.error && !it.notice);
  const lastUser = [...conv].reverse().findIndex((it) => it.role === 'user' && it.text);
  if (lastUser < 0) return '';
  const from = conv.length - 1 - lastUser;
  const lines: string[] = [];
  const before = conv.slice(0, from).filter((it) => it.role === 'user' && it.text).slice(-2);
  if (before.length) lines.push(`Sujets juste avant : ${before.map((it) => `« ${said(it.text!, 150)} »`).join(', ')}`);
  lines.push(`Dernier message de l'athlète : « ${said(conv[from].text!, 800)} »`);
  for (const it of conv.slice(from + 1)) {
    if (it.text) lines.push(`Ta réponse : ${cut(it.text, 1200)}`);
    if (it.diagnosis) lines.push(`Ton diagnostic (${it.status === 'applied' ? 'validé' : 'pas encore validé'}) :\n${cut(diagnosisText(it.diagnosis), 1200)}`);
    if (it.proposal) {
      const st = it.status === 'applied' ? 'appliquée' : it.status === 'rejected' ? 'refusée' : it.status === 'replaced' ? 'remplacée par une carte plus récente' : 'pas encore décidée';
      lines.push(`Ta proposition « ${it.proposal.summary} » : ${st}`);
    }
  }
  return lines.join('\n');
}
