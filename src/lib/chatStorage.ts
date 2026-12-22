import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

// La conversation (avec les images envoyées) peut être lourde : on la garde dans un fichier,
// pas dans AsyncStorage qui est limité en taille sur Android.
const NAME = 'coach-chat-v1.json';

const UNREADABLE = 'coach-chat-v1-illisible.json';

async function readChat(name: string): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(name);
  const f = new File(Paths.document, name);
  return f.exists ? f.text() : null;
}

async function writeChat(name: string, raw: string): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.setItem(name, raw);
  const f = new File(Paths.document, name);
  if (!f.exists) f.create();
  await f.write(raw);
}

/** Conversation enregistrée, ou null s'il n'y en a pas ; échoue si le stockage ne se lit pas ou si la copie est refusée (ne rien écrire par-dessus) */
export async function loadChat<T>(): Promise<T | null> {
  const raw = await readChat(NAME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Fichier coupé (app arrêtée pendant l'écriture) : une copie est gardée avant de repartir d'une conversation vide
    await writeChat(UNREADABLE, raw);
    return null;
  }
}

export async function clearChat(): Promise<void> {
  for (const name of [NAME, UNREADABLE]) {
    if (Platform.OS === 'web') await AsyncStorage.removeItem(name);
    else if (new File(Paths.document, name).exists) new File(Paths.document, name).delete();
  }
}

/** Pièce jointe déjà lue par le coach, remplacée par une ligne de texte */
const withoutFiles = (_: string, v: unknown) => {
  const b = v as { type?: string; source?: { type?: string }; title?: string } | null;
  return (b?.type === 'image' || b?.type === 'document') && b.source?.type === 'base64' ? { type: 'text', text: `(${b.title ?? 'image'} : déjà lu, retiré pour gagner de la place)` } : v;
};

export async function saveChat<T>(value: T): Promise<void> {
  const raw = JSON.stringify(value);
  try {
    await writeChat(NAME, raw);
  } catch {
    // Stockage plein (environ 5 Mo pour toute l'app dans un navigateur) : on garde la conversation sans ses pièces jointes
    await writeChat(NAME, JSON.stringify(value, withoutFiles));
  }
}
