import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { AppData, CoachMode, CoachModelKey } from './types';

// Accès au coach (code, relais, modèle), à part de coach.ts : les écrans qui n'ont besoin que de ça
// ne chargent pas toute la bibliothèque Claude.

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

// ---------- Modèles ----------

type Price = { input: number; cacheWrite5m: number; cacheWrite1h: number; cacheRead: number; output: number };

/** Modèles proposés, tarifs en dollars par million de tokens (page Pricing, décembre 2026) */
export const COACH_MODELS: Record<CoachModelKey, { id: string; label: string; price: Price }> = {
  opus: { id: 'claude-opus-5-5', label: 'Opus 5.5', price: { input: 4, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 } },
  sonnet: { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', price: { input: 2, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1, output: 10 } },
  // shortcut: tarif des demandes de 100 000 tokens au plus (5 fois plus au-delà) ; la conversation repart à zéro vers 60 000
  haiku: { id: 'claude-haiku-5-5', label: 'Haiku 5.5', price: { input: 0.1, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5 } },
};

export function coachModel(data: Pick<AppData, 'coachModel' | 'coachEco'>): CoachMode {
  // Opus par défaut tant qu'Albin n'a pas validé Haiku sur son téléphone ; « auto » se choisit dans Réglages.
  return data.coachEco ? 'eco' : (data.coachModel ?? 'opus');
}

export const modelLabel = (m: CoachMode) => (m === 'auto' ? 'Automatique' : m === 'eco' ? 'Éco' : COACH_MODELS[m].label);

/** Sous une réponse : qui a répondu et, en mode Éco, pourquoi ce n'est pas la petite IA */
export function answeredBy(model: CoachModelKey, eco?: { done?: boolean; health?: boolean; panne?: string }): string {
  const who = COACH_MODELS[model].label;
  if (!eco) return who;
  if (eco.done) return `Éco, ${who}`;
  if (eco.health) return `Éco, santé : ${who}`;
  return eco.panne ? `Éco en panne, grand coach : ${who} (${eco.panne})` : `Éco, grand coach : ${who}`;
}

/** Images par mois en mode Éco : lire une capture coûte autant qu'une cinquantaine de demandes ordinaires */
export const ECO_IMAGES = 3;

/**
 * Relais du club (relay/) : garde la clé Claude hors des téléphones. La version web est servie par le relais
 * lui-même (même adresse) ; l'app Android l'appelle à son adresse Cloudflare. Écrite ici et pas dans un réglage de GitHub :
 * absent, il a donné des APK sans serveur (37 à 44).
 */
export const RELAY_URL = isWeb ? globalThis.location?.origin : 'https://at-coach.albingaggione.workers.dev';

/** Une clé Claude personnelle commence par sk-ant- ; sinon c'est un code d'accès au relais. */
export const isRelayCode = (key: string) => !key.startsWith('sk-ant-');
