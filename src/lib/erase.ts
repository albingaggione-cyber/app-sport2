import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearChat } from './chatStorage';
import { deleteApiKey } from './coachAccess';
import { disconnectEpeak } from './epeak';
import { disconnectIcu } from './intervals';
import { clearPhoneCalendar } from './phoneCalendar';
import { UNREADABLE_KEY } from './store';
import { AppData } from './types';

/** Efface de cet appareil tout ce qui est rangé hors des données principales : conversation, accès, connexions, agenda */
export async function eraseOutsideStore(data: AppData): Promise<void> {
  await Promise.allSettled([clearPhoneCalendar(data.phoneCalendar), clearChat(), deleteApiKey(), disconnectIcu(), disconnectEpeak(), AsyncStorage.removeItem(UNREADABLE_KEY)]);
}
