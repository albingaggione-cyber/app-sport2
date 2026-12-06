import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { CoachFile, ImageInput } from './coach';
import { xlsxToText } from './xlsx';

// Choix de fichiers à donner au coach : PDF, Excel, CSV, texte, images.

const MAX_PDF_MB = 25;
const MAX_TEXT = 150_000;

export type PickedImage = ImageInput & { uri: string };

async function readBytes(a: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    const buf = a.file ? await a.file.arrayBuffer() : await (await fetch(a.uri)).arrayBuffer();
    return new Uint8Array(buf);
  }
  return new File(a.uri).bytes();
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function kindOf(a: DocumentPicker.DocumentPickerAsset): 'pdf' | 'xlsx' | 'image' | 'text' | null {
  const name = a.name.toLowerCase();
  const mime = a.mimeType ?? '';
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (name.endsWith('.xlsx') || mime.includes('spreadsheetml')) return 'xlsx';
  if (mime.startsWith('image/') || /\.(jpe?g|png|webp)$/.test(name)) return 'image';
  if (mime.startsWith('text/') || /\.(csv|txt|md|tsv|json)$/.test(name)) return 'text';
  return null;
}

export async function pickFiles(): Promise<{ files: CoachFile[]; images: PickedImage[]; refused: string[] }> {
  const res = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/*',
      'text/csv',
      'image/*',
    ],
    multiple: true,
    copyToCacheDirectory: true,
  });
  const out = { files: [] as CoachFile[], images: [] as PickedImage[], refused: [] as string[] };
  if (res.canceled) return out;
  for (const a of res.assets) {
    const kind = kindOf(a);
    try {
      if (!kind) {
        out.refused.push(`${a.name} (format non lu : exporte-le en PDF ou en Excel .xlsx)`);
      } else if (kind === 'pdf') {
        if ((a.size ?? 0) > MAX_PDF_MB * 1024 * 1024) out.refused.push(`${a.name} (trop lourd, max ${MAX_PDF_MB} Mo)`);
        else out.files.push({ name: a.name, kind: 'pdf', data: toBase64(await readBytes(a)) });
      } else if (kind === 'xlsx') {
        out.files.push({ name: a.name, kind: 'text', data: xlsxToText(await readBytes(a), MAX_TEXT) });
      } else if (kind === 'image') {
        if ((a.size ?? 0) > 3.5 * 1024 * 1024) {
          out.refused.push(`${a.name} (image trop lourde : passe par « Photos », elle sera compressée)`);
          continue;
        }
        const mediaType = a.mimeType === 'image/png' ? 'image/png' : a.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
        out.images.push({ uri: a.uri, mediaType, base64: toBase64(await readBytes(a)) });
      } else {
        const text = Platform.OS === 'web' ? new TextDecoder().decode(await readBytes(a)) : await new File(a.uri).text();
        out.files.push({ name: a.name, kind: 'text', data: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + '\n[… tronqué]' : text });
      }
    } catch {
      out.refused.push(`${a.name} (illisible)`);
    }
  }
  return out;
}
