import { getApiKey, isRelayCode, RELAY_URL } from './coachAccess';

// Appels au serveur des comptes (relay/comptes.js), à part de compte.tsx : les connexions s'en servent aussi.

export class CompteError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

type Methode = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Appel avec l'accès donné ; chaîne vide = sans compte (demander un numéro, entrer) */
export async function appeler<T>(acces: string, methode: Methode, chemin: string, corps?: object): Promise<T> {
  const stop = new AbortController();
  const minuteur = setTimeout(() => stop.abort(), chemin.startsWith('donnees') ? 30_000 : 12_000);
  try {
    const res = await fetch(`${RELAY_URL}/v1/compte/${chemin}`, {
      method: methode,
      headers: { 'x-api-key': acces, 'content-type': 'application/json' },
      body: corps && JSON.stringify(corps),
      signal: stop.signal,
    });
    const r = await res.json().catch(() => null);
    if (!res.ok || !r) {
      // Un relais d'avant les comptes répond 404 avec son propre message
      const m = r?.error?.type === 'comptes' ? r.error.message : res.status === 404 ? 'Les comptes ne sont pas encore ouverts.' : `Erreur du serveur (${res.status}).`;
      throw new CompteError(m, res.status || 500);
    }
    return r as T;
  } catch (e) {
    if (e instanceof CompteError) throw e;
    throw new CompteError("Pas de connexion au serveur du club. Rien n'est perdu : tes données restent sur cet appareil.");
  } finally {
    clearTimeout(minuteur);
  }
}

/** Appel avec l'accès enregistré sur cet appareil */
export async function api<T>(methode: Methode, chemin: string, corps?: object): Promise<T> {
  const acces = await getApiKey();
  if (!acces || !isRelayCode(acces)) throw new CompteError('Connecte-toi dans Réglages, « Mon compte ».', 401);
  return appeler(acces, methode, chemin, corps);
}

/** La connexion par e-mail est-elle ouverte ? Serveur d'avant, ou injoignable : non. */
export const demanderSiOuvert = () =>
  appeler<{ mail?: boolean }>('', 'GET', 'ouvert').then(
    (r) => !!r.mail,
    () => false,
  );
