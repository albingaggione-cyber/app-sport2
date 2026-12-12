import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImageInput } from './coach';

// Photos envoyées au coach : le coût dépend de la taille de l'image (environ 1 token par carré de 28 × 28 pixels).
// Une capture de téléphone (1080 × 2400) coûte environ 3 400 tokens ; ramenée à 1568 pixels de haut,
// environ 1 500, et le texte d'un planning reste lisible.
export const COACH_IMAGE_MAX_EDGE = 1568;

export type CoachImage = ImageInput & { uri: string };

/** Taille cible (côté le plus long ramené à maxEdge), ou rien si l'image est déjà assez petite */
export function targetSize(width: number, height: number, maxEdge = COACH_IMAGE_MAX_EDGE): { width: number; height: number } | null {
  const long = Math.max(width, height);
  if (!width || !height || long <= maxEdge) return null;
  const k = maxEdge / long;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}

/** Réduit une image avant de l'envoyer au coach. En cas d'échec, garde l'image d'origine. */
export async function shrinkForCoach(img: CoachImage, size?: { width?: number; height?: number }): Promise<CoachImage> {
  try {
    let w = size?.width ?? 0;
    let h = size?.height ?? 0;
    if (!w || !h) {
      const ref = await ImageManipulator.manipulate(img.uri).renderAsync();
      w = ref.width;
      h = ref.height;
    }
    const target = targetSize(w, h);
    if (!target) return img;
    const ref = await ImageManipulator.manipulate(img.uri).resize(target).renderAsync();
    const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
    if (!out.base64) return img;
    // On garde l'image d'origine pour l'affichage dans le chat
    return { uri: img.uri, base64: out.base64, mediaType: 'image/jpeg' };
  } catch {
    return img;
  }
}
