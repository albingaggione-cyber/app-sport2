import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApiKey } from './coachAccess';
import { api, CompteError } from './compteApi';
import { epeakSurCompte, jetonEpeak, oublierEpeak } from './epeak';
import { deleteIcuKey, disconnectIcu, getIcuKey, ICU_DEPOSEE, saveIcuKey } from './intervals';

// Les connexions Intervals.icu et Epeak suivent le compte, si la personne l'a accepté. Le serveur les garde chiffrées.
// Un jeton obtenu sur cet appareil part sur le compte, puis l'appareil suit le compte :
// - Intervals.icu : le jeton ne change pas, chaque appareil en a une copie (ICU_DEPOSEE = date de celle du compte).
//   La clé API personnelle, qui ouvre tout Intervals.icu, ne quitte jamais l'appareil.
// - Epeak : le jeton change à chaque renouvellement, seul le serveur le garde ; l'appareil sait juste qu'il existe.

export type Service = 'intervals' | 'epeak';

export interface ConnexionsCompte {
  /** Date de chaque connexion gardée ; absent = serveur d'avant */
  connexions?: Partial<Record<Service, string>>;
  accordConnexions?: boolean;
}

/** Remet cet appareil d'accord avec le compte. Une erreur ne perd rien : ce sera refait à la prochaine ouverture. */
export async function rangerConnexions({ connexions, accordConnexions }: ConnexionsCompte): Promise<void> {
  if (!connexions) return;

  const epeak = await jetonEpeak();
  if (epeak && accordConnexions) {
    await api('PUT', 'connexions/epeak', { contenu: epeak });
    // Reconnecté pendant l'envoi : le nouveau jeton reste, il partira la prochaine fois
    if ((await jetonEpeak()) === epeak) await epeakSurCompte();
  } else if (!epeak) await (connexions.epeak ? epeakSurCompte() : oublierEpeak());

  const icu = await getIcuKey();
  const deposee = await AsyncStorage.getItem(ICU_DEPOSEE);
  if (icu?.startsWith('bearer:') && !deposee) {
    if (!accordConnexions) return;
    const { date } = await api<{ date: string }>('PUT', 'connexions/intervals', { contenu: icu });
    if ((await getIcuKey()) === icu) await AsyncStorage.setItem(ICU_DEPOSEE, date);
  } else if (connexions.intervals && connexions.intervals !== deposee && (!icu || deposee)) {
    const { contenu, date } = await api<{ contenu: string; date: string }>('GET', 'connexions/intervals');
    await saveIcuKey(contenu);
    await AsyncStorage.setItem(ICU_DEPOSEE, date);
  } else if (deposee && !connexions.intervals) await deleteIcuKey();
}

/** Bouton « Déconnecter » : partout si la connexion est sur le compte, sinon elle reviendrait à la prochaine ouverture */
export async function deconnecter(service: Service): Promise<void> {
  if (await getApiKey())
    await api('DELETE', `connexions/${service}`).catch((e) => {
      // Clé Claude personnelle, serveur d'avant, appareil déconnecté du compte : rien n'y est gardé
      if (!(e instanceof CompteError && (e.status === 401 || e.status === 404))) throw e;
    });
  await (service === 'epeak' ? oublierEpeak(true) : disconnectIcu());
}

/** L'appareil quitte le compte : les connexions du compte n'y restent pas */
export async function oublierConnexions(): Promise<void> {
  if (await AsyncStorage.getItem(ICU_DEPOSEE)) await deleteIcuKey();
  await oublierEpeak();
}

/** Accord retiré : Intervals.icu reste branché sur cet appareil, en propre */
export const detacherIntervals = () => AsyncStorage.removeItem(ICU_DEPOSEE);
