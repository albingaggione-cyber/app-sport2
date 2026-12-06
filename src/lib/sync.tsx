import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getIcuKey, syncIntervals } from './intervals';
import { useStore } from './store';

// Synchronisation avec Intervals.icu : au démarrage, au retour dans l'app (toutes les 30 min max)
// et à la demande.

interface SyncState {
  connected: boolean;
  syncing: boolean;
  error: string | null;
  summary: string | null;
  syncNow: () => Promise<void>;
  refreshConnected: () => Promise<void>;
}

const Ctx = createContext<SyncState | null>(null);
const AUTO_EVERY_MS = 30 * 60 * 1000;

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { data, update, ready } = useStore();
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const busy = useRef(false);

  const refreshConnected = useCallback(async () => setConnected(!!(await getIcuKey())), []);

  const syncNow = useCallback(async () => {
    if (busy.current || !(await getIcuKey())) return;
    busy.current = true;
    setSyncing(true);
    setError(null);
    try {
      const res = await syncIntervals(dataRef.current);
      update(res.data);
      setSummary(res.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, [update]);

  useEffect(() => {
    if (!ready) return;
    const maybe = async () => {
      const key = await getIcuKey();
      setConnected(!!key);
      const last = dataRef.current.sync.lastSync;
      if (key && (!last || Date.now() - new Date(last).getTime() > AUTO_EVERY_MS)) syncNow();
    };
    maybe();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && maybe());
    return () => sub.remove();
  }, [ready, syncNow]);

  const value = useMemo(
    () => ({ connected, syncing, error, summary, syncNow, refreshConnected }),
    [connected, syncing, error, summary, syncNow, refreshConnected],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSync(): SyncState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSync doit être utilisé dans SyncProvider');
  return c;
}
