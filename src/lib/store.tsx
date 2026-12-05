import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_DATA } from './defaults';
import { AppData, Goal, Profile, Session } from './types';

// Toutes les données restent sur le téléphone (AsyncStorage).
const STORAGE_KEY = 'coach-tri-data-v1';

export function newId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface Store {
  ready: boolean;
  data: AppData;
  addSessions: (sessions: Session[]) => void;
  updateSession: (id: string, patch: Partial<Session>) => void;
  deleteSession: (id: string) => void;
  /** Remplace les séances non faites d'une source sur une période (utile pour regénérer un plan IA) */
  replaceAiSessions: (from: string, to: string, sessions: Session[]) => void;
  setProfile: (profile: Profile) => void;
  setGoals: (goals: Goal[]) => void;
  setLastAnalysis: (text: string, date: string) => void;
  resetAll: () => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData>(DEFAULT_DATA);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AppData>;
          setData({
            ...DEFAULT_DATA,
            ...parsed,
            profile: { ...DEFAULT_DATA.profile, ...parsed.profile },
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
  }, [data]);

  const addSessions = useCallback((sessions: Session[]) => {
    setData((d) => ({ ...d, sessions: [...d.sessions, ...sessions] }));
  }, []);

  const updateSession = useCallback((id: string, patch: Partial<Session>) => {
    setData((d) => ({
      ...d,
      sessions: d.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const deleteSession = useCallback((id: string) => {
    setData((d) => ({ ...d, sessions: d.sessions.filter((s) => s.id !== id) }));
  }, []);

  const replaceAiSessions = useCallback((from: string, to: string, sessions: Session[]) => {
    setData((d) => ({
      ...d,
      sessions: [
        ...d.sessions.filter(
          (s) => !(s.source === 'ai' && s.status === 'planned' && s.date >= from && s.date <= to),
        ),
        ...sessions,
      ],
    }));
  }, []);

  const setProfile = useCallback((profile: Profile) => setData((d) => ({ ...d, profile })), []);
  const setGoals = useCallback((goals: Goal[]) => setData((d) => ({ ...d, goals })), []);
  const setLastAnalysis = useCallback(
    (text: string, date: string) => setData((d) => ({ ...d, lastAnalysis: { text, date } })),
    [],
  );
  const resetAll = useCallback(() => setData(DEFAULT_DATA), []);

  const value = useMemo(
    () => ({
      ready,
      data,
      addSessions,
      updateSession,
      deleteSession,
      replaceAiSessions,
      setProfile,
      setGoals,
      setLastAnalysis,
      resetAll,
    }),
    [ready, data, addSessions, updateSession, deleteSession, replaceAiSessions, setProfile, setGoals, setLastAnalysis, resetAll],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore doit être utilisé dans StoreProvider');
  return ctx;
}

export function sortSessions(list: Session[]): Session[] {
  return [...list].sort((a, b) =>
    a.date === b.date ? (a.startTime || '99').localeCompare(b.startTime || '99') : a.date.localeCompare(b.date),
  );
}
