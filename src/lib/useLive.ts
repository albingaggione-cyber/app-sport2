import { useCallback } from 'react';
import { liveText } from './liveText';
import { useStore } from './store';

/** Rend un texte du coach avec les valeurs du moment (FTP, VMA, jour des séances…) */
export function useLive(): (text: string | undefined) => string {
  const { data } = useStore();
  return useCallback((text: string | undefined) => liveText(text, data), [data]);
}
