import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { enableBackgroundSync } from './background';
import { useCompte } from './compte';
import { isEpeakConnected, syncEpeak } from './epeak';
import { erased } from './erase';
import { getIcuKey, syncIntervals } from './intervals';
import { useStore } from './store';
import { AppData } from './types';

// Synchronisation avec Epeak (séances du club) puis Intervals.icu : au démarrage, au retour dans l'app
// (toutes les 30 min max) et à la demande. Epeak d'abord : ses séances partent ensuite vers la montre.
// shortcut: la synchro en arrière-plan (background.ts) ne lit pas Epeak, seulement à l'ouverture de l'app ; à ajouter si les copains le demandent.

interface SyncState {
  /** Intervals.icu connecté */
  connected: boolean;
  /** Epeak connecté, et résultat de sa dernière lecture */
  epeak: boolean;
  epeakError: string | null;
  epeakSummary: string | null;
  syncing: boolean;
  error: string | null;
  summary: string | null;
  /** Synchronise ; renvoie les données à jour (ou null si rien n'a été fait) */
  syncNow: () => Promise<AppData | null>;
  refreshConnected: () => Promise<void>;
}

const Ctx = createContext<SyncState | null>(null);
const AUTO_EVERY_MS = 30 * 60 * 1000;

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { data, update, ready } = useStore();
  const { relire, signaler, entrees } = useCompte();
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [epeak, setEpeak] = useState(false);
  const [epeakError, setEpeakError] = useState<string | null>(null);
  const [epeakSummary, setEpeakSummary] = useState<string | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const busy = useRef(false);

  const refreshConnected = useCallback(async () => {
    const on = !!(await getIcuKey());
    setConnected(on);
    enableBackgroundSync(on);
    setEpeak(await isEpeakConnected());
  }, []);

  const syncNow = useCallback(async () => {
    if (busy.current) return null;
    const [key, ep] = [await getIcuKey(), await isEpeakConnected()];
    if (!key && !ep) return null;
    busy.current = true;
    setSyncing(true);
    let next: AppData | null = null;
    const errors: string[] = [];
    // Données effacées pendant l'attente du réseau : on jette ce qui arrive
    const { count } = erased;
    const gone = () => erased.count !== count;
    try {
      if (ep) {
        setEpeakError(null);
        try {
          const res = await syncEpeak(dataRef.current);
          if (gone()) return null;
          next = res.data(dataRef.current);
          update(res.data);
          setEpeakSummary(res.summary);
        } catch (e) {
          setEpeakError(e instanceof Error ? e.message : String(e));
          errors.push(`Epeak : ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (key) {
        setError(null);
        try {
          const cur = next ?? dataRef.current;
          const res = await syncIntervals(cur);
          if (gone()) return null;
          next = res.data(cur);
          update(res.data);
          setSummary(res.summary);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          errors.push(`Intervals : ${e instanceof Error ? e.message : String(e)}`);
          if (!ep) return null;
        }
      }
      return next;
    } finally {
      busy.current = false;
      setSyncing(false);
      signaler(errors.join(' ; '));
    }
  }, [update, signaler]);

  useEffect(() => {
    if (!ready) return;
    const maybe = async () => {
      // Le compte d'abord : les séances des autres appareils sont là avant de relier les activités de la montre
      await relire();
      const [key, ep] = [await getIcuKey(), await isEpeakConnected()];
      setConnected(!!key);
      setEpeak(ep);
      enableBackgroundSync(!!key);
      const stale = (last?: string) => !last || Date.now() - new Date(last).getTime() > AUTO_EVERY_MS;
      if ((key && stale(dataRef.current.sync.lastSync)) || (ep && stale(dataRef.current.sync.epeakLastSync))) syncNow();
    };
    maybe();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && maybe());
    return () => sub.remove();
  }, [ready, syncNow, relire, entrees]);

  const value = useMemo(
    () => ({ connected, epeak, epeakError, epeakSummary, syncing, error, summary, syncNow, refreshConnected }),
    [connected, epeak, epeakError, epeakSummary, syncing, error, summary, syncNow, refreshConnected],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSync(): SyncState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSync doit être utilisé dans SyncProvider');
  return c;
}
