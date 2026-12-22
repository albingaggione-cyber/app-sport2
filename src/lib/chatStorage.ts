import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

// La conversation (avec les images envoyées) peut être lourde : on la garde dans un fichier,
// pas dans AsyncStorage qui est limité en taille sur Android.
const NAME = 'coach-chat-v1.json';

export async function loadChat<T>(): Promise<T | null> {
  try {
    if (Platform.OS === 'web') {
      const raw = await AsyncStorage.getItem(NAME);
      return raw ? (JSON.parse(raw) as T) : null;
    }
    const f = new File(Paths.document, NAME);
    if (!f.exists) return null;
    return JSON.parse(await f.text()) as T;
  } catch {
    return null;
  }
}

export async function clearChat(): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(NAME);
  const f = new File(Paths.document, NAME);
  if (f.exists) f.delete();
}

/** Pièce jointe déjà lue par le coach, remplacée par une ligne de texte */
const withoutFiles = (_: string, v: unknown) => {
  const b = v as { type?: string; source?: { type?: string }; title?: string } | null;
  return (b?.type === 'image' || b?.type === 'document') && b.source?.type === 'base64' ? { type: 'text', text: `(${b.title ?? 'image'} : déjà lu, retiré pour gagner de la place)` } : v;
};

export async function saveChat<T>(value: T): Promise<void> {
  const raw = JSON.stringify(value);
  if (Platform.OS === 'web') {
    try {
      await AsyncStorage.setItem(NAME, raw);
    } catch {
      // Stockage du navigateur plein (environ 5 Mo pour toute l'app) : on garde la conversation sans ses pièces jointes
      await AsyncStorage.setItem(NAME, JSON.stringify(value, withoutFiles));
    }
    return;
  }
  const f = new File(Paths.document, NAME);
  if (!f.exists) f.create();
  await f.write(raw);
}
