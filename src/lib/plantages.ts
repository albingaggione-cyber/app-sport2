import { Platform } from 'react-native';
import { api } from './compteApi';

// Quand l'app plante chez quelqu'un, l'admin le voit dans son espace (relay/comptes.js, journal) sans attendre une remarque.
// Rien d'autre que le message technique et la version. Sans compte ou sans réseau, rien ne part.

const envoyes = new Set<string>();

export function signalerPlantage(e: unknown) {
  const texte = e instanceof Error ? `${e.name} : ${e.message}` : String(e);
  // Une boucle de plantages ne doit pas noyer le journal
  if (envoyes.has(texte) || envoyes.size >= 5) return;
  envoyes.add(texte);
  api('POST', 'erreur', { texte, version: `${process.env.EXPO_PUBLIC_BUILD ?? 'dev'} ${Platform.OS}` }).catch(() => {});
}

type Suite = (e: unknown, fatal?: boolean) => void;
declare const ErrorUtils: { getGlobalHandler: () => Suite; setGlobalHandler: (f: Suite) => void } | undefined;

/** Les erreurs hors affichage ; celles de l'affichage passent par ErrorBoundary (_layout.tsx) */
export function suivrePlantages() {
  if (Platform.OS === 'web') {
    // Sans objet erreur : une extension du navigateur, pas l'app
    if (typeof window !== 'undefined') window.addEventListener('error', (ev) => ev.error && signalerPlantage(ev.error));
    return;
  }
  if (typeof ErrorUtils === 'undefined') return;
  const avant = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((e, fatal) => {
    signalerPlantage(e);
    avant(e, fatal);
  });
}
