import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearChat } from './chatStorage';
import { deleteApiKey, getApiKey, isRelayCode } from './coachAccess';
import { effacerCopies } from './compte';
import { appeler } from './compteApi';
import { oublierConnexions } from './connexions';
import { oublierEpeak } from './epeak';
import { disconnectIcu } from './intervals';
import { clearPhoneCalendar } from './phoneCalendar';
import { UNREADABLE_KEY } from './store';
import { AppData } from './types';

/** Nombre d'effacements : une synchro ou une réponse du coach partie avant l'un d'eux ne doit pas remettre les données */
export const erased = { count: 0 };

/** Efface de cet appareil tout ce qui est rangé hors des données principales : conversation, accès, connexions, agenda */
export async function eraseOutsideStore(data: AppData): Promise<void> {
  erased.count++;
  // Cet appareil sort du compte ; les connexions gardées par le compte y restent, celles propres à l'appareil sont coupées
  const acces = await getApiKey().catch(() => null);
  if (acces && isRelayCode(acces)) appeler(acces, 'POST', 'sortir', {}).catch(() => {});
  await oublierConnexions().catch(() => {});
  await Promise.allSettled([clearPhoneCalendar(data.phoneCalendar), clearChat(), deleteApiKey(), disconnectIcu(), oublierEpeak(true), effacerCopies(), AsyncStorage.removeItem(UNREADABLE_KEY)]);
  // Une synchro a pu partir pendant les déconnexions
  erased.count++;
}
