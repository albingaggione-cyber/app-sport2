import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { deleteApiKey, getApiKey, isRelayCode, saveApiKey } from './coachAccess';
import { api, appeler, CompteError, demanderSiOuvert } from './compteApi';
import { ConnexionsCompte, detacherIntervals, oublierConnexions, rangerConnexions } from './connexions';
import { DEFAULT_DATA } from './defaults';
import { isEpeakConnected } from './epeak';
import { aDesDonnees, appliquer, fusion, partage, Partage, texte } from './fusion';
import { getIcuKey } from './intervals';
import { useStore } from './store';
import { AppData, Cap } from './types';

export { api, CompteError };

// Le compte : on y entre avec son e-mail et, la première fois, le code du club. L'appareil garde ensuite son propre accès
// (rangé à la place d'une clé Claude, coachAccess.ts). Le compte garde le rôle de la personne et, si elle l'a accepté, ses données (relay/comptes.js).
// Le téléphone reste le maître : il marche sans réseau, envoie ses changements peu après, et reçoit ceux des autres
// appareils à l'ouverture. fusion.ts réunit les deux à partir du dernier état commun, gardé ici sous BASE + version.

export type Role = 'athlete' | 'club' | 'admin';

export interface Moi extends ConnexionsCompte {
  id: string;
  nom: string;
  role: Role;
  /** null = compte ouvert avec un code seul ; absent = serveur d'avant */
  mail?: string | null;
  mailOuvert?: boolean;
  /** false = accès coupé par l'admin : plus de coach, les données restent */
  actif?: boolean;
  /** Budget du mois (doublé le premier mois quand le coach est unique) */
  plafond: number;
  /** Le club a passé tout le monde sur le même coach : plus de choix de modèle, sauf pour l'admin */
  coachUnique?: boolean;
  depense: number;
  /** Date de l'accord pour enregistrer ses données ; null = pas d'accord */
  accord: string | null;
  version: number;
  enregistre: { version: number; date: string } | null;
  caps: Cap[];
}

/** Un enregistrement gardé, un par jour */
export interface Jour {
  version: number;
  date: string;
  taille: number;
}

export const ROLE_FR: Record<Role, string> = { athlete: 'Athlète', club: 'Coach ou dirigeant', admin: 'Admin' };
export const quand = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
export const usd = (n: number) => `${n.toFixed(2).replace('.', ',')} $`;

/** Une clé Claude personnelle est-elle bonne ? Demande gratuite, sans la bibliothèque Claude : elle alourdirait l'ouverture. */
async function verifierCle(cle: string) {
  const headers = { 'x-api-key': cle, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  const res = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers }).catch(() => null);
  if (!res) throw new CompteError("Pas de connexion : la clé n'a pas pu être vérifiée.");
  if (res.status === 401) throw new CompteError('Clé refusée par Claude. Recopie-la en entier.');
}

// ---------- Dernier état commun avec le compte ----------
// Écrit avant que `compte.version` change dans les données : si l'app s'arrête entre les deux, l'ancienne base est encore là.

const BASE = 'at-coach-base-';
const AVANT = 'at-coach-avant-compte';

async function ecrireBase(version: number, contenu: string, precedente?: number) {
  // Les vieilles d'abord : la place est comptée (5 Mo dans un navigateur, 6 Mo sur Android)
  const vieilles = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(BASE) && k !== BASE + version && k !== BASE + precedente);
  if (vieilles.length) await AsyncStorage.multiRemove(vieilles);
  const ecrire = () => AsyncStorage.setItem(BASE + version, contenu);
  await ecrire()
    .catch(() => AsyncStorage.removeItem(BASE + precedente).then(ecrire))
    .catch(() => {
      throw new CompteError('Plus assez de place sur cet appareil pour suivre ton compte. Tes données restent ici.');
    });
}

/** Rien sur le serveur (tout effacé, puis réactivé) : l'ancienne base ferait croire que tout est déjà envoyé */
const oublierBase = (version: number) => AsyncStorage.removeItem(BASE + version);

function lire(contenu: string): Partage {
  const p = JSON.parse(contenu);
  if (!Array.isArray(p?.sessions) || !Array.isArray(p.goals) || typeof p.profile !== 'object') throw new CompteError('Les données du compte sont illisibles. Préviens Albin.');
  return p;
}

/** Données du compte sur un appareil neuf : les champs qu'elles n'ont pas prennent leur valeur de départ */
const complet = (p: Partage): Partage => {
  const neuf = partage(DEFAULT_DATA);
  return { ...neuf, ...p, onboarded: true, profile: { ...(neuf.profile as object), ...(p.profile as object) } };
};

/** « Effacer toutes mes données » efface aussi les copies de travail du compte sur cet appareil */
export async function effacerCopies() {
  const cles = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(BASE) || k === AVANT);
  if (cles.length) await AsyncStorage.multiRemove(cles);
}

/** ajouter : met l'adresse sur le compte de cet appareil, dont le code est déjà gardé */
interface PlusEntrer {
  codeClub: string;
  motDePasse: string;
  ajouter: boolean;
}
type Manque = 'nouveau' | 'choisir' | 'demander';

interface CompteState {
  /** Ce qui est enregistré sur cet appareil : accès au compte, clé Claude personnelle, rien ; null = pas encore lu */
  acces: 'code' | 'cle' | 'rien' | null;
  moi: Moi | null;
  erreur: string | null;
  /** Peut-il choisir le modèle du coach ? Seulement l'admin, ou celui qui paie avec sa propre clé Claude */
  choixModele: boolean;
  /** Ce qui vient de changer sans que l'utilisateur le demande (enregistrement arrêté ailleurs, autre code) */
  avis: string | null;
  /** Relit le compte et le cap du club, puis envoie ou reçoit les données */
  relire: () => Promise<void>;
  /** La connexion par e-mail est-elle ouverte ? null = pas encore su */
  parMail: boolean | null;
  /** Change à chaque entrée dans un compte : la synchro repart avec ses connexions */
  entrees: number;
  /** Envoie un numéro de connexion à cette adresse */
  demanderNumero: (mail: string) => Promise<void>;
  /**
   * Entre avec le numéro reçu. « nouveau » = adresse inconnue, il faut aussi un code du club ; « choisir » ou « demander » =
   * compte admin, il faut aussi son mot de passe. null = entré, mais le compte n'a pas encore pu être lu.
   */
  entrer: (mail: string, numero: string, plus: PlusEntrer) => Promise<Moi | null | Manque>;
  /** Déconnecte cet appareil du compte ; les données y restent */
  sortir: () => Promise<void>;
  /** Enregistre un code ou une clé Claude s'il est bon (sinon l'ancien reste). Renvoie le compte, null pour une clé. */
  connecter: (code: string) => Promise<Moi | null>;
  /** Donne l'accord d'enregistrer, et renvoie l'état du compte */
  accepter: () => Promise<Moi>;
  /** Relie cet appareil : envoie ses données (compte vide), réunit les deux, ou prend celles du compte */
  relier: (moi: Moi, mode: 'envoyer' | 'reunir' | 'compte') => Promise<void>;
  /** Retire l'accord : efface les données du serveur, garde celles de l'appareil */
  arreter: () => Promise<void>;
  /** Date de la copie des données d'avant le branchement, gardée 30 jours ; null = pas de copie */
  copieAvant: string | null;
  reprendreAvant: () => Promise<void>;
  /** Dernière erreur de synchro, montrée dans l'espace admin */
  signaler: (erreur: string) => void;
}

const Ctx = createContext<CompteState | null>(null);

export function CompteProvider({ children }: { children: React.ReactNode }) {
  const { data, update, ready } = useStore();
  const [acces, setAcces] = useState<CompteState['acces']>(null);
  const [moi, setMoi] = useState<Moi | null>(null);
  const [parMail, setParMail] = useState<boolean | null>(null);
  const [entrees, setEntrees] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  const [copieAvant, setCopieAvant] = useState<string | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const erreurSync = useRef('');

  // Une opération à la fois : jamais un envoi pendant une réception
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const enFile = useCallback(<T,>(f: () => Promise<T>): Promise<T> => {
    const p = file.current.then(f, f);
    file.current = p.catch(() => {});
    return p;
  }, []);

  const delier = useCallback((raison: string) => {
    setAvis(raison);
    update(({ compte: _, ...d }) => d);
  }, [update]);

  const recevoir = useCallback(async () => {
    const lien = dataRef.current.compte;
    if (!lien) return;
    const r = await api<{ version: number; contenu: string }>('GET', `donnees?compte=${lien.id}`);
    const distant = lire(r.contenu);
    // Tout a été effacé pendant l'attente : rien ne doit revenir sur l'appareil
    if (dataRef.current.compte?.id !== lien.id) return;
    // Compte revenu en arrière côté serveur, ou base perdue : on réunit tout, sans rien supprimer
    const brut = r.version > lien.version ? await AsyncStorage.getItem(BASE + lien.version) : null;
    const base = brut ? (JSON.parse(brut) as Partage) : null;
    await ecrireBase(r.version, r.contenu, lien.version);
    // Fusion dans la mise à jour elle-même : elle part des données du moment, même si l'utilisateur vient de les changer
    update((d) => (d.compte?.id === lien.id ? { ...appliquer(d, fusion(base, partage(d), distant)), compte: { id: lien.id, version: r.version } } : d));
  }, [update]);

  const envoyer = useCallback(async () => {
    const lien = dataRef.current.compte;
    if (!lien) return;
    const contenu = texte(partage(dataRef.current));
    if (contenu === (await AsyncStorage.getItem(BASE + lien.version))) return setErreur(null);
    try {
      const r = await api<{ version: number }>('PUT', `donnees?compte=${lien.id}`, { version: lien.version, contenu });
      if (dataRef.current.compte?.id !== lien.id) return;
      await ecrireBase(r.version, contenu, lien.version);
      update((d) => (d.compte?.id === lien.id ? { ...d, compte: { id: lien.id, version: r.version } } : d));
      setMoi((m) => m && { ...m, version: r.version, enregistre: { version: r.version, date: new Date().toISOString() } });
      setErreur(null);
    } catch (e) {
      // Un autre appareil est passé avant : on réunit, et le changement de données relance l'envoi
      if (e instanceof CompteError && e.status === 409) return recevoir();
      if (e instanceof CompteError && e.status === 403) return delier(e.message);
      throw e;
    }
  }, [update, recevoir, delier]);

  const lireMoi = useCallback(async () => {
    const m = await api<Moi>('POST', 'moi', {
      version: process.env.EXPO_PUBLIC_BUILD ?? 'dev',
      plateforme: Platform.OS,
      intervals: !!(await getIcuKey()),
      epeak: await isEpeakConnected(),
      erreur: erreurSync.current,
    });
    // Avant d'annoncer le compte : la synchro qui suit trouve les connexions en place
    await rangerConnexions(m).catch(() => {});
    setMoi(m);
    setParMail(!!m.mailOuvert);
    update((d) => (texte(d.capClub ?? []) === texte(m.caps) ? d : { ...d, capClub: m.caps }));
    // Appareil resté sur Opus ou Automatique : il passe sur le coach commun
    if (m.coachUnique && m.role !== 'admin') update((d) => (d.coachEco ? d : { ...d, coachEco: true }));
    return m;
  }, [update]);

  const relire = useCallback(
    () =>
      enFile(async () => {
        try {
          const code = await getApiKey();
          setAcces(!code ? 'rien' : isRelayCode(code) ? 'code' : 'cle');
          if (!code || !isRelayCode(code)) {
            setErreur(null);
            setMoi(null);
            return setParMail(await demanderSiOuvert());
          }
          const m = await lireMoi();
          setErreur(null);
          const lien = dataRef.current.compte;
          if (!lien) return;
          if (lien.id !== m.id) return delier("Cet appareil est passé sur un autre compte : l'enregistrement est arrêté. Tes données restent ici.");
          if (!m.accord) return delier("L'enregistrement a été arrêté depuis un autre appareil. Tes données restent ici.");
          if (!m.enregistre) await oublierBase(m.version);
          if (m.version === lien.version) return await envoyer();
          if (m.enregistre) return await recevoir();
          update((d) => ({ ...d, compte: { id: m.id, version: m.version } }));
        } catch (e) {
          // Code coupé par l'admin, ou inconnu : ce qu'il ouvrait se referme
          if (e instanceof CompteError && e.status === 401) {
            setMoi(null);
            setParMail(await demanderSiOuvert());
          } else setParMail((v) => v ?? false);
          setErreur(e instanceof Error ? e.message : String(e));
        }
      }),
    [enFile, lireMoi, envoyer, recevoir, delier, update],
  );

  // Envoi peu après chaque changement, et tout de suite quand on quitte l'app
  const pousser = useCallback(() => enFile(envoyer).catch((e) => setErreur(e instanceof Error ? e.message : String(e))), [enFile, envoyer]);
  useEffect(() => {
    if (!ready || !data.compte) return;
    const t = setTimeout(pousser, 4000);
    return () => clearTimeout(t);
  }, [data, ready, pousser]);
  useEffect(() => {
    AsyncStorage.getItem(AVANT).then((v) => {
      const date: string | undefined = v && JSON.parse(v).date;
      if (date && Date.now() - Date.parse(date) > 30 * 864e5) AsyncStorage.removeItem(AVANT);
      else setCopieAvant(date ?? null);
    });
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && pousser());
    return () => sub.remove();
  }, [pousser]);

  const connecter = useCallback(
    (code: string) =>
      enFile(async () => {
        const avant = await getApiKey();
        await saveApiKey(code);
        try {
          const m = isRelayCode(code) ? await lireMoi() : await verifierCle(code);
          setAcces(m ? 'code' : 'cle');
          setErreur(null);
          setAvis(null);
          setEntrees((n) => n + 1);
          if (m) return m;
          setMoi(null);
          if (dataRef.current.compte) delier("Une clé Claude n'ouvre pas de compte : l'enregistrement est arrêté sur cet appareil. Tes données restent ici et sur ton compte.");
          return null;
        } catch (e) {
          await (avant ? saveApiKey(avant) : deleteApiKey());
          throw e;
        }
      }),
    [enFile, lireMoi, delier],
  );

  const demanderNumero = useCallback((mail: string) => appeler<void>('', 'POST', 'numero', { mail }), []);

  const entrer = useCallback(
    (mail: string, numero: string, { codeClub, motDePasse, ajouter }: PlusEntrer) =>
      enFile(async (): Promise<Moi | null | Manque> => {
        const code = ajouter ? ((await getApiKey()) ?? '') : codeClub;
        const r = await appeler<{ jeton?: string; motDePasse?: 'choisir' | 'demander' }>('', 'POST', 'entrer', { mail, numero, code, motDePasse });
        if (!r.jeton) return r.motDePasse ?? 'nouveau';
        // Gardé tout de suite : l'ancien code vient de s'arrêter
        await saveApiKey(r.jeton);
        setAcces('code');
        setAvis(null);
        setEntrees((n) => n + 1);
        return lireMoi().then(
          (m) => (setErreur(null), m),
          (e) => (setErreur(e instanceof Error ? e.message : String(e)), null),
        );
      }),
    [enFile, lireMoi],
  );

  const sortir = useCallback(
    () =>
      enFile(async () => {
        // Hors ligne, l'accès de cet appareil reste ouvert sur le serveur mais n'est plus nulle part ici
        await api('POST', 'sortir', {}).catch(() => {});
        await oublierConnexions();
        await deleteApiKey();
        setAcces('rien');
        setMoi(null);
        setErreur(null);
        setAvis(null);
        setEntrees((n) => n + 1);
        setParMail(await demanderSiOuvert());
      }),
    [enFile],
  );

  const accepter = useCallback(
    () =>
      enFile(async () => {
        await api('POST', 'accord', { connexions: true });
        return lireMoi();
      }),
    [enFile, lireMoi],
  );

  const relier = useCallback(
    (m: Moi, mode: 'envoyer' | 'reunir' | 'compte') =>
      enFile(async () => {
        setAvis(null);
        if (mode === 'envoyer') {
          await oublierBase(m.version);
          return update((d) => ({ ...d, compte: { id: m.id, version: m.version } }));
        }
        const r = await api<{ version: number; contenu: string }>('GET', `donnees?compte=${m.id}`);
        const distant = lire(r.contenu);
        if (aDesDonnees(dataRef.current)) {
          const date = new Date().toISOString();
          try {
            await AsyncStorage.setItem(AVANT, JSON.stringify({ date, data: dataRef.current }));
          } catch {
            throw new CompteError("Pas assez de place pour garder une copie de tes données. Fais d'abord une sauvegarde (Réglages, « Sauvegarde »).");
          }
          setCopieAvant(date);
        }
        await ecrireBase(r.version, r.contenu);
        update((d) => ({
          ...appliquer(d, mode === 'compte' ? complet(distant) : fusion(null, partage({ ...d, onboarded: true }), distant)),
          compte: { id: m.id, version: r.version },
        }));
      }),
    [enFile, update],
  );

  const arreter = useCallback(
    () =>
      enFile(async () => {
        await api('DELETE', `donnees?compte=${dataRef.current.compte?.id ?? ''}`);
        await detacherIntervals();
        setMoi((m) => m && { ...m, accord: null, enregistre: null, connexions: {}, accordConnexions: false });
        update(({ compte: _, ...d }) => d);
      }),
    [enFile, update],
  );

  const reprendreAvant = useCallback(
    () =>
      enFile(async () => {
        const v = await AsyncStorage.getItem(AVANT);
        if (!v) return;
        const copie = JSON.parse(v).data as AppData;
        update((d) => ({ ...copie, sync: d.sync, activities: d.activities, wellness: d.wellness, compte: d.compte, capClub: d.capClub }));
        await AsyncStorage.removeItem(AVANT);
        setCopieAvant(null);
      }),
    [enFile, update],
  );

  const signaler = useCallback(
    (e: string) => {
      if (e === erreurSync.current) return;
      erreurSync.current = e;
      relire();
    },
    [relire],
  );

  // Compte pas encore relu (hors ligne) : on se fie au dernier réglage reçu
  const choixModele = acces === 'cle' || (moi ? moi.role === 'admin' || !moi.coachUnique : acces === 'rien' ? false : !data.coachEco);

  const value = useMemo(
    () => ({ acces, moi, choixModele, erreur, avis, relire, parMail, entrees, demanderNumero, entrer, sortir, connecter, accepter, relier, arreter, copieAvant, reprendreAvant, signaler }),
    [acces, moi, choixModele, erreur, avis, relire, parMail, entrees, demanderNumero, entrer, sortir, connecter, accepter, relier, arreter, copieAvant, reprendreAvant, signaler],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCompte(): CompteState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCompte doit être utilisé dans CompteProvider');
  return c;
}
