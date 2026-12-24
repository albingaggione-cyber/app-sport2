import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { DEFAULT_DATA } from './defaults';
import { seasonBasis } from './season';
import { renamedWhy } from './clubCoaching';
import { realSport } from './sports';
import { AppData, Goal, Profile, Session } from './types';

// Toutes les données sont sur le téléphone (AsyncStorage). Si un compte est relié, compte.tsx en garde une copie sur le serveur.
export const STORAGE_KEY = 'coach-tri-data-v1';
/** Copie de données illisibles, mise de côté avant de repartir de zéro */
export const UNREADABLE_KEY = `${STORAGE_KEY}-illisible`;

/** Lit les données enregistrées (aussi utilisé par la synchro en arrière-plan) */
export async function loadData(): Promise<AppData | null> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw ? completeData(JSON.parse(raw)) : null;
}

/** Complète des données enregistrées (ou une sauvegarde) écrites par une version plus ancienne de l'app */
export function completeData(parsed: Partial<AppData>): AppData {
  const data: AppData = {
    ...DEFAULT_DATA,
    // Données d'avant l'accueil (profil rempli à la main) : pas d'accueil
    onboarded: true,
    ...parsed,
    profile: { ...DEFAULT_DATA.profile, ...parsed.profile },
    sync: { ...DEFAULT_DATA.sync, ...parsed.sync },
  };
  // Champ renommé le 22/12/2026 : le motif des séances hors club déjà enregistrées est gardé
  data.sessions = data.sessions.map(renamedWhy).map((s) => {
    const sport = realSport(s.sport, s.title);
    return sport === s.sport ? s : { ...s, sport };
  });
  if (data.season) data.season = { ...data.season, blocks: data.season.blocks.map((b) => ({ ...b, split: b.split?.map(renamedWhy) })) };
  // Plan écrit avant le suivi des repères : on part des valeurs du jour pour repérer les changements à venir
  if (data.season && !data.season.basis) data.season = { ...data.season, basis: seasonBasis(data) };
  return data;
}

/** Copie les données illisibles sous une autre clé ; false si elles n'ont pas pu être copiées */
export async function setAside(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) await AsyncStorage.setItem(UNREADABLE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export async function saveData(data: AppData): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

/** Supprime une séance ; si elle vient de la montre, la synchro ne la remettra pas */
export function withoutSession(d: AppData, id: string): AppData {
  const act = d.sessions.find((s) => s.id === id)?.activityId;
  const sessions = d.sessions.filter((s) => s.id !== id);
  return act ? { ...d, sessions, sync: { ...d.sync, ignoredActivities: [...(d.sync.ignoredActivities ?? []), act] } } : { ...d, sessions };
}

export function newId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

interface Store {
  ready: boolean;
  /** Lecture ratée : rien n'est écrit tant que l'athlète n'a pas choisi quoi faire */
  loadFailed: boolean;
  /** Dernier enregistrement raté (stockage plein…) */
  saveFailed: boolean;
  retryLoad: () => void;
  /**
   * Après une lecture ratée : repart des données en mémoire (vides ou restaurées), l'ancien texte est mis de côté.
   * S'il ne peut pas l'être, ne fait rien et renvoie false, sauf avec `anyway` (accord explicite de l'athlète).
   */
  startOver: (anyway?: boolean) => Promise<boolean>;
  data: AppData;
  addSessions: (sessions: Session[]) => void;
  updateSession: (id: string, patch: Partial<Session>) => void;
  deleteSession: (id: string) => void;
  setProfile: (profile: Profile) => void;
  setGoals: (goals: Goal[]) => void;
  resetAll: () => void;
  /** Applique une transformation sur toutes les données (utilisé par le coach) */
  update: (fn: (d: AppData) => AppData) => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData>(DEFAULT_DATA);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const loaded = useRef(false);

  const dataRef = useRef(data);
  dataRef.current = data;

  const open = useCallback(() => {
    loaded.current = true;
    setLoadFailed(false);
    setReady(true);
  }, []);
  const retryLoad = useCallback(() => {
    loadData()
      .then((d) => {
        if (d) setData(d);
        open();
      })
      // Surtout ne pas ouvrir l'app vide : la première écriture effacerait les vraies données.
      .catch(() => setLoadFailed(true));
  }, [open]);
  const startOver = useCallback(
    async (anyway = false) => {
      const kept = await setAside();
      if (kept || anyway) open();
      return kept || anyway;
    },
    [open],
  );
  useEffect(retryLoad, [retryLoad]);

  // La synchro en arrière-plan, ou un autre onglet relié au même compte, a pu écrire des données plus récentes : on les reprend au retour dans l'app.
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (state) => {
      if (state !== 'active' || !loaded.current) return;
      try {
        const stored = await loadData();
        const { sync, compte } = dataRef.current;
        const autreOnglet = !!compte && stored?.compte?.id === compte.id && stored.compte.version > compte.version;
        if (stored && (autreOnglet || (stored.sync.lastSync ?? '') > (sync.lastSync ?? ''))) setData(stored);
      } catch {
        // rien
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    saveData(data).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  }, [data, ready]);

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
    setData((d) => withoutSession(d, id));
  }, []);

  const setProfile = useCallback((profile: Profile) => setData((d) => ({ ...d, profile })), []);
  const setGoals = useCallback((goals: Goal[]) => setData((d) => ({ ...d, goals })), []);
  const resetAll = useCallback(() => setData(DEFAULT_DATA), []);
  const update = useCallback((fn: (d: AppData) => AppData) => setData(fn), []);

  const value = useMemo(
    () => ({
      ready,
      loadFailed,
      saveFailed,
      retryLoad,
      startOver,
      data,
      addSessions,
      updateSession,
      deleteSession,
      setProfile,
      setGoals,
      resetAll,
      update,
    }),
    [ready, loadFailed, saveFailed, retryLoad, startOver, data, addSessions, updateSession, deleteSession, setProfile, setGoals, resetAll, update],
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
