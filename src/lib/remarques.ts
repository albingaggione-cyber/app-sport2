import { getApiKey, RELAY_URL } from './coachAccess';

export type Remark = { nom: string; date: string; texte: string; version: string; faite?: boolean };

/** Les remarques passent à côté des comptes (relay/index.js) : elles existaient avant eux */
export async function remarques<T>(init?: RequestInit): Promise<T> {
  const res = await fetch(`${RELAY_URL}/v1/remarques`, { ...init, headers: { 'x-api-key': (await getApiKey()) ?? '', 'content-type': 'application/json' } }).catch(() => null);
  if (!res) throw new Error('Pas de connexion au relais.');
  const r = await res.json().catch(() => null);
  if (!res.ok) throw new Error(r?.error?.message ?? `Erreur ${res.status}`);
  return r;
}
