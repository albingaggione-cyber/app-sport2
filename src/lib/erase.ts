import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearChat } from './chatStorage';
import { deleteApiKey } from './coachAccess';
import { effacerCopies } from './compte';
import { disconnectEpeak } from './epeak';
import { disconnectIcu } from './intervals';
import { clearPhoneCalendar } from './phoneCalendar';
import { UNREADABLE_KEY } from './store';
import { AppData } from './types';

/** Nombre d'effacements : une synchro ou une réponse du coach partie avant l'un d'eux ne doit pas remettre les données */
export const erased = { count: 0 };

/** Efface de cet appareil tout ce qui est rangé hors des données principales : conversation, accès, connexions, agenda */
export async function eraseOutsideStore(data: AppData): Promise<void> {
  erased.count++;
  await Promise.allSettled([clearPhoneCalendar(data.phoneCalendar), clearChat(), deleteApiKey(), disconnectIcu(), disconnectEpeak(), effacerCopies(), AsyncStorage.removeItem(UNREADABLE_KEY)]);
  // Une synchro a pu partir pendant les déconnexions
  erased.count++;
}
