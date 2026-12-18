import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

// Enregistre un fichier dans un dossier choisi une fois pour toutes (Android : Téléchargements/MyWhoosh).
// Android ne laisse pas une app choisir la racine de Téléchargements : on y crée un sous-dossier.
// L'accès au dossier est gardé d'une ouverture de l'app à l'autre.

const KEY = 'zwo-folder-uri';
/** Ouvre le sélecteur de dossier directement dans Téléchargements */
const DOWNLOAD_URI = 'content://com.android.externalstorage.documents/document/primary%3ADownload';

export class FolderCancelled extends Error {}

export async function hasSaveFolder(): Promise<boolean> {
  return !!(await AsyncStorage.getItem(KEY));
}

export async function forgetSaveFolder(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}

async function pickFolder(): Promise<Directory> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync(DOWNLOAD_URI);
  } catch {
    throw new FolderCancelled('Aucun dossier choisi.');
  }
  if (!dir?.uri) throw new FolderCancelled('Aucun dossier choisi.');
  await AsyncStorage.setItem(KEY, dir.uri);
  return dir;
}

/**
 * Écrit le fichier dans le dossier mémorisé (ou demande le dossier la première fois).
 * Renvoie le nom du dossier. Le type « octet-stream » évite qu'Android ajoute « .xml » au nom.
 */
export async function saveTextFile(name: string, content: string): Promise<{ folder: string }> {
  const saved = await AsyncStorage.getItem(KEY);
  const write = (dir: Directory) => {
    const f = dir.createFile(name, 'application/octet-stream');
    f.write(content);
    return { folder: dir.name || 'dossier choisi' };
  };
  if (saved) {
    try {
      return write(new Directory(saved));
    } catch {
      // Accès perdu (dossier supprimé ou permission retirée) : on redemande
      await AsyncStorage.removeItem(KEY);
    }
  }
  return write(await pickFolder());
}

/** Navigateur : télécharge le fichier */
export function downloadOnWeb(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Propose le fichier au partage du téléphone (Drive, e-mail, Fichiers…), ou le télécharge sur le web. false si le partage est impossible. */
export async function shareTextFile(name: string, text: string, mime: string, dialogTitle: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    downloadOnWeb(name, text, mime);
    return true;
  }
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle });
  return true;
}
