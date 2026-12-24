import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewInstance,
  TextInputInstance,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AiConsentText } from '../../components/SettingsCards';
import { FONDS, RoundIcon } from '../../components/Decor';
import { Appear } from '../../components/motion';
import { Big, Button, COLORS, fitTitle, FONT_TITLE, glue, Icon, Muted } from '../../components/ui';
import { loadChat, saveChat } from '../../lib/chatStorage';
import {
  applyProposal,
  COACH_PROMPT_VERSION,
  CoachFile,
  CoachProgress,
  describeProposal,
  isStale,
  ProposalRow,
  supersedes,
  doneProblems,
  ImageInput,
  Proposal,
  sendToCoach,
  stripThinking,
  wantsDeepThinking,
} from '../../lib/coach';
import { answeredBy, coachModel, ECO_IMAGES, modelLabel } from '../../lib/coachAccess';
import { erased } from '../../lib/erase';
import { Diagnosis, DIAGNOSIS_OK, splitLine, validationMessage } from '../../lib/diagnosis';
import { buildRecap, resetReason } from '../../lib/coachSession';
import { useCompte } from '../../lib/compte';
import { activeGenes, GENE_CHECK, HEALTH_FALLBACK, isHealth, noteGenes, urgent } from '../../lib/moteur/faits';
import { askEngine } from '../../lib/moteur/palier';
import { keepCaps } from '../../lib/moteur/cap';
import { keepReadings } from '../../lib/moteur/club';
import { proposalFaults } from '../../lib/moteur/controle';
import { shrinkForCoach } from '../../lib/shrinkImage';
import { pickFiles } from '../../lib/pickFiles';
import { sportInfo } from '../../lib/sports';
import { newId, useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';
import { todayISO } from '../../lib/dates';
import { CoachMode } from '../../lib/types';
import { useLive } from '../../lib/useLive';

export { parlerDuCap } from '../../lib/cap'; // pour l'écran Cap du club (voir compte/cap.tsx)

interface ChatItem {
  id: string;
  role: 'user' | 'coach';
  text?: string;
  /** Ancien format (une seule image) */
  imageUri?: string;
  imageUris?: string[];
  /** Noms des fichiers joints */
  files?: string[];
  proposal?: Proposal;
  /** Diagnostic avant un plan : validé (applied) ou en attente */
  diagnosis?: Diagnosis;
  status?: 'pending' | 'applied' | 'rejected' | 'replaced';
  /** Gêne en cours : la réponse et la carte attendent « rien de nouveau » */
  check?: ChatItem[];
  /** Lignes de la carte au moment de la décision : le calendrier change ensuite, pas ce qui a été décidé */
  rows?: ProposalRow[];
  error?: boolean;
  /** Séparateur : le coach repart d'une conversation neuve à partir d'ici */
  divider?: boolean;
  /** Information affichée comme un séparateur (ex : mémoire mise à jour) */
  notice?: boolean;
  /** Coût estimé de la demande (en dollars), affiché sous la dernière réponse */
  costUsd?: number;
  /** Modèle et réflexion de la demande, affichés avec le coût */
  modelLabel?: string;
  deep?: boolean;
}

interface ChatState {
  history: BetaMessageParam[];
  items: ChatItem[];
  /** Ce que l'athlète a fait des propositions depuis son dernier message, transmis au coach */
  notes: string[];
  /** Version du prompt et des outils du coach quand l'historique a été écrit */
  promptVersion?: string;
  /** Heure du dernier échange avec le coach (ms) : après une longue pause, on repart à zéro */
  lastAt?: number;
  /** Dernier contexte complet envoyé dans la conversation en cours */
  lastContext?: string;
  /** Dépense estimée du mois (dollars) */
  spend?: { month: string; usd: number };
  /** Images envoyées ce mois-ci en mode Éco */
  captures?: { month: string; n: number };
  /** Modèle de la conversation en cours (absent = Opus 5.5) */
  model?: CoachMode;
}

const thisMonth = () => new Date().toISOString().slice(0, 7);
const usd = (n: number) => `${n < 0.1 ? n.toFixed(3) : n.toFixed(2)} $`.replace('.', ',');

const MAX_IMAGES = 8;
type Picked = ImageInput & { uri: string };

const EMPTY: ChatState = { history: [], items: [], notes: [] };

// « deep » : demandes rares et lourdes de conséquences, le coach y réfléchit à fond (plus cher).
const QUICK: { label: string; icon: React.ComponentProps<typeof Icon>['name']; sub: string; text?: string; image?: boolean; deep?: boolean }[] = [
  { label: 'Planifier ma semaine', icon: 'calendar', sub: 'Autour des séances du club', text: 'Planifie mes séances en autonomie pour la semaine prochaine, autour du club.' },
  { label: 'Importer le club', icon: 'image', sub: "Depuis une capture d'écran du planning", image: true },
  { label: 'Bilan de ma forme', icon: 'pulse', sub: 'Tes 2 dernières semaines', text: 'Fais-moi un bilan de mes 2 dernières semaines : charge, régularité, signes de fatigue, et ce que tu ajustes.' },
  { label: 'Mes objectifs', icon: 'trophy', sub: 'Où tu en es, ce qui est réaliste', deep: true, text: 'Analyse mes objectifs : où j\'en suis, ce qui est réaliste, les grandes phases jusqu\'à chaque échéance.' },
  { label: 'Plan de saison', icon: 'chart', sub: "Bloc par bloc jusqu'à ta course", deep: true, text: 'Construis ou mets à jour mon plan de saison jusqu\'à mes échéances : blocs, volume, semaines de décharge.' },
];

export default function CoachScreen() {
  const store = useStore();
  const sync = useSync();
  const { choixModele } = useCompte();
  const [chat, setChat] = useState<ChatState>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [chatUnsaved, setChatUnsaved] = useState(false);
  const [input, setInput] = useState('');
  const [images, setImages] = useState<Picked[]>([]);
  const [files, setFiles] = useState<CoachFile[]>([]);
  // « Réfléchir à fond » : pour le prochain message seulement
  const [deep, setDeep] = useState(false);
  const params = useLocalSearchParams<{ prefill?: string; t?: string }>();

  // Message pré-rempli depuis un autre écran (ex : « structure cette séance vélo »)
  useEffect(() => {
    if (params.prefill) setInput(params.prefill);
  }, [params.prefill, params.t]);
  const [busy, setBusy] = useState(false);
  // Réponse en train de s'écrire, redessinée 10 fois par seconde au plus
  const [progress, setProgress] = useState<CoachProgress | null>(null);
  const nextProgress = useRef<CoachProgress | null>(null);
  const onProgress = (p: CoachProgress) => {
    if (!nextProgress.current)
      setTimeout(() => {
        setProgress(nextProgress.current);
        nextProgress.current = null;
      }, 100);
    nextProgress.current = p;
  };
  const inputRef = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const [menu, setMenu] = useState(false);
  // On reste collé en bas de la conversation, sauf si l'athlète remonte lire les anciens messages
  const atBottom = useRef(true);
  const toBottom = (animated: boolean) => scroll.current?.scrollToEnd({ animated });
  useFocusEffect(
    useCallback(() => {
      atBottom.current = true;
      const t = setTimeout(() => toBottom(false), 60);
      return () => clearTimeout(t);
    }, []),
  );

  useEffect(() => {
    loadChat<ChatState>().then((c) => {
      if (c) {
        const next = { ...EMPTY, ...c };
        // Après une mise à jour du coach, les anciennes réflexions ne sont plus acceptées par l'API : on les retire.
        if (next.promptVersion !== COACH_PROMPT_VERSION) {
          next.history = stripThinking(next.history);
          next.promptVersion = COACH_PROMPT_VERSION;
        }
        setChat(next);
      }
      setLoaded(true);
    }).catch(() => setChatUnsaved(true));
  }, []);

  useEffect(() => {
    if (loaded)
      saveChat(chat).then(
        () => setChatUnsaved(false),
        () => setChatUnsaved(true),
      );
  }, [chat, loaded]);

  // « Effacer toutes mes données » : la conversation ouverte dans cet onglet repart aussi de zéro
  useEffect(() => {
    if (!store.data.onboarded) setChat(EMPTY);
  }, [store.data.onboarded]);

  // Mode Éco : quelques captures par mois, le reste des demandes n'en a pas besoin
  const eco = coachModel(store.data) === 'eco';
  const seen = chat.captures?.month === thisMonth() ? chat.captures.n : 0;
  const maxImages = eco ? Math.max(0, ECO_IMAGES - seen) : MAX_IMAGES;
  const tooMany = () =>
    Alert.alert(
      'Maximum atteint',
      !eco
        ? `Tu peux joindre jusqu'à ${MAX_IMAGES} photos par message.`
        : maxImages
          ? `Il te reste ${maxImages} capture${maxImages > 1 ? 's' : ''} ou fichier${maxImages > 1 ? 's' : ''} ce mois-ci.`
          : `Le coach lit ${ECO_IMAGES} captures ou fichiers par mois et tu les as utilisés. Écris-lui le contenu, ou connecte Epeak dans Réglages : tes séances du club arrivent toutes seules.`,
    );

  const pickImages = async (thenSendText?: string) => {
    const room = maxImages - (thenSendText !== undefined ? 0 : images.length);
    if (room <= 0) return tooMany();
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.6,
      allowsMultipleSelection: true,
      selectionLimit: room,
      orderedSelection: true,
    });
    if (res.canceled || !res.assets?.length) return;
    // Réduites avant l'envoi : une capture pleine taille coûte environ 2 fois plus
    const picked: Picked[] = await Promise.all(
      res.assets
        .filter((a) => a.base64)
        .slice(0, room)
        .map((a) =>
          shrinkForCoach(
            {
              uri: a.uri,
              base64: a.base64!,
              mediaType: a.mimeType === 'image/png' ? 'image/png' : a.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg',
            },
            { width: a.width, height: a.height },
          ),
        ),
    );
    if (thenSendText !== undefined) send(thenSendText, picked);
    else setImages((cur) => [...cur, ...picked]);
  };

  const attachFiles = async () => {
    const res = await pickFiles();
    if (res.refused.length) Alert.alert('Fichier non ajouté', res.refused.join('\n'));
    if (res.images.length) {
      const small = await Promise.all(res.images.map((img) => shrinkForCoach(img)));
      setImages((cur) => [...cur, ...small].slice(0, MAX_IMAGES));
    }
    if (res.files.length) setFiles((cur) => [...cur, ...res.files]);
  };

  const choose = (what: 'photos' | 'file') => {
    setMenu(false);
    if (what === 'photos') pickImages();
    else attachFiles();
  };

  /**
   * deepArg : réflexion imposée (sinon : bouton, ou choisie selon la demande).
   * apiText : texte envoyé au coach à la place de celui affiché dans la bulle.
   */
  const send = async (textArg?: string, imagesArg?: Picked[], deepArg?: boolean, apiText?: string) => {
    const text = (textArg ?? input).trim();
    const imgs = imagesArg ?? images;
    const docs = imagesArg ? [] : files;
    if ((!text && !imgs.length && !docs.length) || busy) return;
    // « Oui » écrit au lieu du bouton
    const asked = chat.items.find((it) => it.check && it.status === 'pending');
    if (asked && !imgs.length && !docs.length && /^\W*(?:oui|ouais|rien de nouveau)\W*$/i.test(text)) {
      setInput('');
      return answerCheck(asked, true);
    }
    // Un fichier se lit avec le même grand modèle qu'une capture : même compteur
    const read = imgs.length + (eco ? docs.length : 0);
    if (read > maxImages) return tooMany();
    const userItem: ChatItem = { id: newId('m'), role: 'user', text, imageUris: imgs.map((i) => i.uri), files: docs.map((f) => f.name) };
    const notes = chat.notes;
    const fullText = [notes.length ? `(${notes.join(' ')})` : '', apiText ?? text].filter(Boolean).join('\n');
    setChat((c) => ({ ...c, items: [...c.items, userItem], notes: [] }));
    setInput('');
    setImages([]);
    setDeep(false);
    if (!imagesArg) setFiles([]);
    setBusy(true);
    const { count } = erased;
    let health = isHealth(text);
    // Après une pause ou si la conversation est trop longue, le coach repart d'une conversation neuve
    // (il garde l'état de l'app, sa mémoire et un résumé de la fin de la précédente).
    // Changer de modèle repart aussi à zéro : le cache et les réflexions sont propres à chaque modèle.
    const model = coachModel(store.data);
    let reason = chat.history.length && (chat.model ?? 'opus') !== model ? 'modele' : resetReason(chat.history, chat.lastAt);
    const recap = buildRecap(chat.items) || undefined;
    const waiting = !!asked;
    if (waiting) setChat((c) => ({ ...c, items: c.items.map((it) => (it.check && it.status === 'pending' ? { ...it, status: 'replaced' as const } : it)) }));
    try {
      // Mode Éco : le code d'abord. « Réfléchir à fond », un fichier ou un diagnostic validé vont droit au grand coach.
      const engine = eco && !deep && !docs.length && !apiText ? await askEngine({ text, data: store.data, images: imgs.map(({ base64, mediaType }) => ({ base64, mediaType })), recap, waiting }) : null;
      if (erased.count !== count) return;
      health ||= !!engine?.health;
      const readings = engine?.readings;
      if (readings) store.update((d) => ({ ...d, clubReadings: keepReadings(d.clubReadings, readings) }));
      const caps = engine?.caps;
      if (caps) store.update((d) => ({ ...d, capReadings: keepCaps(d, caps) }));
      if (engine?.done) reason = null;
      // Une urgence s'affiche sans attendre la réponse du grand coach
      else if (engine?.events.length) setChat((c) => ({ ...c, items: [...c.items, ...engine.events.flatMap((e) => (e.type === 'text' ? [{ id: newId('m'), role: 'coach' as const, text: e.text }] : []))] }));
      // Mode Éco : un mot (« programme ») ne suffit pas à payer le grand modèle, il faut le bouton. Sonnet lui passe la main s'il faut vraiment un plan.
      const isDeep = deepArg ?? (deep || (!eco && wantsDeepThinking(text)));
      const res = engine?.done ? { ...engine, history: [], context: undefined } : await sendToCoach({
        history: reason ? [] : chat.history,
        data: store.data,
        text: fullText,
        images: imgs.map(({ base64, mediaType }) => ({ base64, mediaType })),
        files: docs,
        previousContext: reason ? undefined : chat.lastContext,
        // Le moteur a répondu juste avant : le grand coach n'a que ce résumé pour suivre
        recap: reason || !chat.history.length ? recap : undefined,
        model: model === 'eco' ? 'auto' : model,
        deep: isDeep,
        motif: eco ? (health ? 'sante' : 'code') : undefined,
        rare: eco,
        control: eco ? (p) => proposalFaults(p, store.data) : undefined,
        onProgress,
      });
      if (erased.count !== count) return; // tout a été effacé pendant la réponse
      // Gêne traitée par le grand coach : la zone est suivie quelques jours, le code peut alors l'épargner sans lui
      if (health && !engine?.done && res.events.some((e) => e.type === 'text')) store.update((d) => ({ ...d, genes: noteGenes(d.genes, text) }));
      const costUsd = res.usage.costUsd + (engine && !engine.done ? engine.usage.costUsd : 0);
      const memory = [...res.events].reverse().find((e) => e.type === 'memory');
      if (memory?.type === 'memory') store.update((d) => ({ ...d, coachMemory: memory.notes }));
      const rules = res.events.flatMap((e) => (e.type === 'rule' ? [e.rule] : []));
      if (rules.length) store.update((d) => ({ ...d, coachRules: [...(d.coachRules ?? []), ...rules] }));
      const newItems: ChatItem[] = [];
      for (const e of res.events) {
        if (e.type === 'text') newItems.push({ id: newId('m'), role: 'coach', text: e.text });
        else if (e.type === 'proposal') newItems.push({ id: newId('m'), role: 'coach', proposal: e.proposal, status: 'pending' });
        else if (e.type === 'diagnosis') newItems.push({ id: newId('m'), role: 'coach', diagnosis: e.diagnosis, status: 'pending' });
      }
      if (memory?.type === 'memory') newItems.push({ id: newId('m'), role: 'coach', notice: true, text: 'Le coach a mis à jour sa mémoire (voir Réglages)' });
      for (const r of rules) newItems.push({ id: newId('m'), role: 'coach', notice: true, text: `Consigne permanente ajoutée : ${r}` });
      const lastText = [...newItems].reverse().find((it) => it.text && !it.notice);
      if (lastText && choixModele) Object.assign(lastText, { costUsd, modelLabel: answeredBy(res.model, eco ? { done: engine?.done, health, panne: engine?.panne } : undefined), deep: isDeep && !engine?.done });
      if (engine?.done && engine.check) newItems.splice(0, newItems.length, { id: newId('m'), role: 'coach', check: [...newItems], status: 'pending' });
      const divider: ChatItem = {
        id: newId('m'),
        role: 'coach',
        divider: true,
        text:
          reason === 'modele' && !choixModele
            ? 'Ton coach a été mis à jour : il repart sur une conversation neuve'
            : reason === 'modele'
            ? `Modèle changé (${modelLabel(model)}) : le coach repart sur une conversation neuve`
            : reason === 'taille'
              ? 'Conversation longue : le coach repart sur une conversation neuve'
              : 'Après une pause, le coach repart sur une conversation neuve',
      };
      setChat((c) => {
        const month = thisMonth();
        const spent = c.spend?.month === month ? c.spend.usd : 0;
        const fresh = newItems.flatMap((it) => it.proposal ?? []);
        // Une carte refaite éteint l'ancienne : il ne peut plus appliquer les deux
        const seenItems = c.items.map((it) => (it.status === 'pending' && it.proposal && fresh.some((p) => supersedes(p, it.proposal!)) ? { ...it, status: 'replaced' as const, rows: describeProposal(it.proposal, store.data) } : it));
        const items = reason ? seenItems.flatMap((it) => (it.id === userItem.id ? [divider, it] : [it])) : seenItems;
        return {
          ...c,
          history: res.history,
          items: [...items, ...newItems],
          promptVersion: COACH_PROMPT_VERSION,
          lastAt: Date.now(),
          lastContext: res.context,
          model,
          spend: { month, usd: spent + costUsd },
          ...(eco && read ? { captures: { month, n: seen + read } } : {}),
        };
      });
    } catch (e) {
      if (erased.count !== count) return;
      const msg = e instanceof Error ? e.message : String(e);
      // L'échange n'a pas abouti : on ne garde pas le message dans l'historique envoyé au coach.
      // Douleur ou maladie sans réponse de l'IA (budget, réseau) : jamais une simple erreur, la prudence est écrite d'avance
      const care: ChatItem[] = eco && health && !urgent(text) ? [{ id: newId('m'), role: 'coach', text: HEALTH_FALLBACK }] : [];
      setChat((c) => ({ ...c, notes, items: [...c.items, ...care, { id: newId('m'), role: 'coach', text: msg, error: true }] }));
      // Coupure (app quittée, réseau) : le message et ses pièces jointes reviennent dans la zone de saisie, prêts à renvoyer.
      setInput((cur) => cur || text);
      setImages((cur) => (cur.length ? cur : imgs));
      setFiles((cur) => (cur.length ? cur : docs));
    } finally {
      setBusy(false);
      nextProgress.current = null;
      setProgress(null);
    }
  };

  // Diagnostic validé : le coach écrit les séances en réflexion normale, en suivant le diagnostic.
  const validate = (item: ChatItem) => {
    if (!item.diagnosis || busy) return;
    setChat((c) => ({ ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, status: 'applied' } : i)) }));
    send(`${DIAGNOSIS_OK} : crée les séances.`, undefined, false, validationMessage(item.diagnosis));
  };
  const correct = () => {
    setInput('Corrige le diagnostic : ');
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const decide = (item: ChatItem, apply: boolean) => {
    if (!item.proposal) return;
    const rows = describeProposal(item.proposal, store.data);
    if (apply) {
      if (isStale(item.proposal, store.data)) return Alert.alert('Carte dépassée', "Une séance qu'elle change n'est plus dans ton calendrier. Redemande au coach : il repartira de ton calendrier d'aujourd'hui.");
      // La carte a pu attendre : une séance faite entre-temps ne doit pas être effacée
      if (doneProblems(item.proposal, store.data).length)
        return Alert.alert('Séance déjà faite', 'Cette proposition changerait une séance que tu as faite depuis. Redemande au coach de la mettre à jour.');
      store.update((d) => applyProposal(d, item.proposal!, newId));
      // Envoie tout de suite les nouvelles séances vers la montre et MyWhoosh
      if (sync.connected && store.data.sync.pushPlanned) setTimeout(sync.syncNow, 500);
    }
    setChat((c) => ({
      ...c,
      items: c.items.map((i) => (i.id === item.id ? { ...i, rows, status: apply ? 'applied' : 'rejected' } : i)),
      notes: [...c.notes, `J'ai ${apply ? 'appliqué' : 'refusé'} ta proposition « ${item.proposal!.summary} ».`],
    }));
  };

  /** « Rien de nouveau » : la carte s'affiche. Sinon, le grand coach reprend. */
  const answerCheck = (item: ChatItem, same: boolean) => {
    if (busy || !item.check) return;
    const today = todayISO();
    if (same) {
      const active = activeGenes(store.data, today).map((g) => g.id);
      store.update((d) => ({ ...d, genes: d.genes?.map((g) => (active.includes(g.id) ? { ...g, ok: today } : g)) }));
    }
    const fresh = same ? item.check.flatMap((x) => x.proposal ?? []) : [];
    setChat((c) => ({
      ...c,
      items: c.items.flatMap((i) => {
        if (i.id === item.id) return [{ ...i, check: [], status: same ? ('applied' as const) : ('rejected' as const) }, ...(same ? item.check! : [])];
        return i.status === 'pending' && i.proposal && fresh.some((p) => supersedes(p, i.proposal!)) ? [{ ...i, status: 'replaced' as const, rows: describeProposal(i.proposal, store.data) }] : [i];
      }),
    }));
    if (!same) send('Non, ma gêne a changé.');
  };

  // Fonctions stables pour Messages, qui appellent toujours la dernière version de celles d'ici
  const latest = useRef({ decide, validate, correct, answerCheck });
  latest.current = { decide, validate, correct, answerCheck };
  const onDecide = useCallback((item: ChatItem, apply: boolean) => latest.current.decide(item, apply), []);
  const onValidate = useCallback((item: ChatItem) => latest.current.validate(item), []);
  const onCheck = useCallback((item: ChatItem, same: boolean) => latest.current.answerCheck(item, same), []);
  const onCorrect = useCallback(() => latest.current.correct(), []);

  const { width } = useWindowDimensions();
  const quick = (q: (typeof QUICK)[number]) =>
    q.image ? pickImages('Voici mon planning club, ajoute ces séances au calendrier.') : send(q.text, undefined, q.deep ? true : undefined);

  const reset = () =>
    Alert.alert('Nouvelle conversation ?', "Le coach repart de zéro (ton calendrier, ton profil et tes objectifs restent).", [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Effacer', style: 'destructive', onPress: () => setChat((c) => ({ ...EMPTY, spend: c.spend, captures: c.captures })) },
    ]);

  // Pas d'accord pour envoyer ses données au coach (choisi à l'accueil) : on le redemande ici
  if (store.data.aiConsent === false)
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg, padding: 16 }}>
        <Text style={styles.h1}>Coach</Text>
        <View style={{ marginTop: 12 }}>
          <AiConsentText />
          <Button label="J'accepte" onPress={() => store.update((d) => ({ ...d, aiConsent: true }))} />
        </View>
      </SafeAreaView>
    );

  const fresh = !chat.items.length && loaded;
  const salut = glue(`Salut${store.data.profile.name ? ` ${store.data.profile.name}` : ''}, on fait quoi ?`);
  const spend = chat.spend?.month === thisMonth() && chat.spend.usd > 0 ? `Ce mois-ci : ${usd(chat.spend.usd)}` : '';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      {fresh ? <Image source={FONDS.coach} style={{ position: 'absolute', left: 0, top: 0, width, height: width }} accessibilityIgnoresInvertColors /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.header, fresh && { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1 }}>
            {fresh ? null : <Text style={styles.h1}>Coach</Text>}
            {spend ? <Text style={{ color: fresh ? COLORS.text : COLORS.muted, fontSize: 14 }}>{spend}</Text> : null}
          </View>
          {chat.items.length ? <RoundIcon name="trash" label="Nouvelle conversation" onPress={reset} /> : null}
          <RoundIcon name="help" label="Bien se servir du coach" onPress={() => router.push('/coach-aide')} />
        </View>

        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 20 }}
          onContentSizeChange={() => {
            if (atBottom.current && chat.items.length) toBottom(loaded);
          }}
          onLayout={() => {
            if (atBottom.current && chat.items.length) toBottom(false);
          }}
          onScroll={(e) => {
            const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
            atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
          }}
          scrollEventThrottle={100}
          keyboardShouldPersistTaps="handled"
        >
          {fresh ? (
            <View style={{ paddingHorizontal: 6 }}>
              <View style={{ height: Math.max(40, width * 0.36) }} />
              <Big size={fitTitle(salut, width - 40, 60, 3)}>{salut}</Big>
              <View style={{ marginTop: 10 }}>
                {QUICK.map((q, i) => (
                  <Pressable
                    key={q.label}
                    onPress={() => quick(q)}
                    accessibilityRole="button"
                    accessibilityHint={q.sub}
                    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.line }, pressed && { opacity: 0.7 }]}
                  >
                    <Icon name={q.icon} size={24} color={COLORS.accentText} />
                    <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 }}>{q.label}</Text>
                    <Icon name="chevronRight" size={20} color={COLORS.muted} />
                  </Pressable>
                ))}
              </View>
              <Muted style={{ marginTop: 6 }}>Rien ne bouge sans ton accord.</Muted>
            </View>
          ) : null}
          <Messages items={chat.items} loaded={loaded} busy={busy} onDecide={onDecide} onValidate={onValidate} onCorrect={onCorrect} onCheck={onCheck} />
          {chatUnsaved ? <Muted style={{ textAlign: 'center' }}>Stockage plein ou illisible : cette conversation ne sera pas gardée à la fermeture.</Muted> : null}
          {busy && progress?.text ? <Bubble item={{ id: 'brouillon', role: 'coach', text: progress.text }} /> : null}
          {busy ? (
            <View style={[styles.bubble, styles.coachBubble, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
              <ActivityIndicator color={COLORS.accent} size="small" />
              <Text style={{ color: COLORS.muted }}>{progress?.step ?? 'Le coach réfléchit…'}</Text>
            </View>
          ) : null}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 6, paddingBottom: 8 }} style={{ flexGrow: 0 }}>
          {choixModele ? <Pressable
            disabled={busy}
            onPress={() => setDeep((d) => !d)}
            accessibilityRole="switch"
            accessibilityState={{ checked: deep }}
            accessibilityLabel="Réfléchir à fond pour le prochain message"
            style={[styles.quick, deep && { borderColor: COLORS.action, backgroundColor: COLORS.action }, busy && { opacity: 0.5 }]}
          >
            <Text style={[styles.quickText, deep && { color: COLORS.onAction }]}>{deep ? '✓ Réfléchir à fond' : 'Réfléchir à fond'}</Text>
          </Pressable> : null}
          {(chat.items.length ? QUICK : []).map((q) => (
            <Pressable accessibilityRole="button"
              key={q.label}
              disabled={busy}
              onPress={() => quick(q)}
              style={[styles.quick, busy && { opacity: 0.5 }]}
            >
              <Text style={styles.quickText}>{q.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {images.length ? (
          <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={styles.preview}>
            {images.map((img, i) => (
              <View key={img.uri + i}>
                <Image source={{ uri: img.uri }} style={{ width: 58, height: 58, borderRadius: 8 }} />
                <Pressable accessibilityRole="button"
                  onPress={() => setImages((cur) => cur.filter((_, j) => j !== i))}
                  accessibilityLabel="Retirer la photo"
                  hitSlop={12}
                  style={styles.removeImg}
                >
                  <Icon name="x" color={COLORS.text} size={12} stroke={3} />
                </Pressable>
              </View>
            ))}
            <Muted style={{ alignSelf: 'center', marginLeft: 4 }}>
              {images.length} photo{images.length > 1 ? 's' : ''}
            </Muted>
          </ScrollView>
        ) : null}

        {files.length ? (
          <View style={[styles.preview, { flexWrap: 'wrap' }]}>
            {files.map((f, i) => (
              <View key={f.name + i} style={styles.fileChip}>
                <Text style={styles.fileText} numberOfLines={1}>
                  {f.name}
                </Text>
                <Pressable accessibilityRole="button" onPress={() => setFiles((cur) => cur.filter((_, j) => j !== i))} accessibilityLabel="Retirer le fichier" hitSlop={15}>
                  <Icon name="x" color={COLORS.muted} size={14} stroke={2.5} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {menu ? (
          <>
            <Pressable accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={() => setMenu(false)} accessibilityLabel="Fermer le menu" />
            <View style={styles.menu}>
              <Pressable onPress={() => choose('photos')} style={styles.menuItem} accessibilityRole="button">
                <View style={styles.menuIcon}>
                  <Icon name="image" color={COLORS.text} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuText}>Photos</Text>
                  <Muted>Capture du planning, photo d'une séance</Muted>
                </View>
              </Pressable>
              <Pressable onPress={() => choose('file')} style={styles.menuItem} accessibilityRole="button">
                <View style={styles.menuIcon}>
                  <Icon name="file" color={COLORS.text} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuText}>Fichier</Text>
                  <Muted>PDF, Excel, texte</Muted>
                </View>
              </Pressable>
            </View>
          </>
        ) : null}

        <View style={styles.inputRow}>
          <Pressable accessibilityRole="button"
            onPress={() => setMenu((m) => !m)}
            style={[styles.iconBtn, menu && { borderColor: COLORS.accent }]}
            accessibilityLabel="Joindre des photos ou un fichier"
          >
            <Icon name={menu ? 'x' : 'plus'} color={menu ? COLORS.accent : COLORS.textSoft} size={22} stroke={2.4} />
          </Pressable>
          <TextInput
            ref={inputRef}
            value={input}
            onChangeText={setInput}
            placeholder="Écris au coach…"
            placeholderTextColor={COLORS.faint}
            style={styles.input}
            multiline
          />
          <Pressable accessibilityRole="button"
            onPress={() => send()}
            disabled={busy || (!input.trim() && !images.length && !files.length)}
            style={[styles.iconBtn, { backgroundColor: COLORS.accent, borderColor: COLORS.accent, opacity: busy || (!input.trim() && !images.length && !files.length) ? 0.4 : 1 }]}
            accessibilityLabel="Envoyer"
          >
            <Icon name="send" color={COLORS.onAccent} size={20} stroke={2.4} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function RichText({ text, color }: { text: string; color: string }) {
  // Mise en forme minimale : **gras** et listes à tirets
  const lines = text.split('\n');
  return (
    <View style={{ gap: 2 }}>
      {lines.map((line, i) => {
        const bullet = /^\s*[-•*]\s+/.test(line);
        const content = line.replace(/^\s*[-•*]\s+/, '').replace(/^#+\s*/, '');
        const parts = content.split(/(\*\*[^*]+\*\*)/g);
        return (
          <Text key={i} selectable style={{ color, fontSize: 16, lineHeight: 23, paddingLeft: bullet ? 12 : 0 }}>
            {bullet ? '• ' : ''}
            {parts.map((p, j) =>
              p.startsWith('**') && p.endsWith('**') ? (
                <Text key={j} style={{ fontWeight: '800' }}>
                  {p.slice(2, -2)}
                </Text>
              ) : (
                p
              ),
            )}
          </Text>
        );
      })}
    </View>
  );
}

function Bubble({ item }: { item: ChatItem }) {
  const isUser = item.role === 'user';
  const live = useLive();
  const imgs = item.imageUris ?? (item.imageUri ? [item.imageUri] : []);
  return (
    <View style={{ alignItems: isUser ? 'flex-end' : 'flex-start', gap: 6 }}>
      {imgs.length ? (
        <View style={styles.sentImages}>
          {imgs.map((uri, i) => (
            <Image key={uri + i} source={{ uri }} style={imgs.length > 1 ? styles.sentThumb : styles.sentImage} resizeMode="cover" />
          ))}
        </View>
      ) : null}
      {item.files?.length ? (
        <View style={[styles.sentImages, { alignSelf: isUser ? 'flex-end' : 'flex-start' }]}>
          {item.files.map((f, i) => (
            <View key={f + i} style={styles.fileChip}>
              <Text style={styles.fileText} numberOfLines={1}>
                {f}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {item.text ? (
        <View style={[styles.bubble, isUser ? styles.userBubble : styles.coachBubble, item.error && { backgroundColor: '#3A1C1E' }]}>
          <RichText text={isUser ? item.text : live(item.text)} color={isUser ? COLORS.onAction : item.error ? '#FFB4B6' : COLORS.textSoft} />
        </View>
      ) : null}
      {item.costUsd !== undefined ? (
        <Muted style={{ fontSize: 13, marginTop: -2, marginLeft: 4 }}>
          ≈ {usd(item.costUsd)}
          {item.modelLabel ? ` · ${item.modelLabel}` : ''}
          {item.deep ? ' · réflexion à fond' : ''}
        </Muted>
      ) : null}
    </View>
  );
}

function DiagnosisCard({
  item,
  busy,
  onValidate,
  onCorrect,
}: {
  item: ChatItem;
  busy: boolean;
  onValidate: (item: ChatItem) => void;
  onCorrect: () => void;
}) {
  const d = item.diagnosis!;
  const live = useLive();
  const Part = ({ title, text }: { title: string; text?: string }) =>
    text ? (
      <View style={{ marginTop: 10 }}>
        <Text style={{ color: COLORS.muted, fontSize: 14, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 21, marginTop: 2 }}>{live(text)}</Text>
      </View>
    ) : null;
  return (
    <View style={styles.card}>
      <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 16 }}>Diagnostic · {d.period}</Text>
      <Part title="Écarts" text={d.gaps} />
      <Part title="Priorités" text={d.priorities} />
      <View style={{ marginTop: 10 }}>
        <Text style={{ color: COLORS.muted, fontSize: 14, fontWeight: '700' }}>Répartition par semaine</Text>
        {d.split.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 6, marginTop: 4, alignItems: 'flex-start' }}>
            <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: sportInfo(s.sport).color, marginTop: 6 }} />
            <Text style={{ color: COLORS.text, fontSize: 15, lineHeight: 21, flex: 1 }}>{splitLine(s)}</Text>
          </View>
        ))}
      </View>
      <Part title="Séances clés" text={d.keySessions} />
      <Part title="Vigilance" text={d.watchouts} />
      {item.status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Pressable
            disabled={busy}
            onPress={() => onValidate(item)}
            style={[styles.cardBtn, { backgroundColor: COLORS.action, opacity: busy ? 0.5 : 1 }]}
            accessibilityRole="button"
          >
            <Text style={{ color: COLORS.onAction, fontWeight: '800', fontSize: 15 }}>Créer les séances</Text>
          </Pressable>
          <Pressable onPress={onCorrect} style={[styles.cardBtn, { borderWidth: 1, borderColor: COLORS.border }]} accessibilityRole="button">
            <Text style={{ color: COLORS.textSoft, fontWeight: '600' }}>Corriger</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
          <Icon name="check" size={15} color={COLORS.success} stroke={3} />
          <Text style={{ color: COLORS.success, fontWeight: '700', fontSize: 15 }}>Validé : le coach crée les séances</Text>
        </View>
      )}
    </View>
  );
}

/** Fil de la conversation, à part : il n'est pas redessiné à chaque lettre tapée */
const Messages = memo(function Messages({
  items,
  loaded,
  busy,
  onDecide,
  onValidate,
  onCorrect,
  onCheck,
}: {
  items: ChatItem[];
  loaded: boolean;
  busy: boolean;
  onDecide: (item: ChatItem, apply: boolean) => void;
  onValidate: (item: ChatItem) => void;
  onCorrect: () => void;
  onCheck: (item: ChatItem, same: boolean) => void;
}) {
  // Ce qui arrive pendant qu'on regarde entre en douceur ; la conversation relue s'affiche d'un coup
  const old = useRef<Set<string> | null>(null);
  if (!old.current && loaded) old.current = new Set(items.map((i) => i.id));
  const play = (item: ChatItem) => !!old.current && !old.current.has(item.id);
  return (
    <>
      {items.map((item) =>
        item.divider || item.notice ? (
          <View key={item.id} style={styles.divider}>
            <View style={styles.dividerLine} />
            <Muted style={{ fontSize: 13, textAlign: 'center', flexShrink: 1 }}>{item.text}</Muted>
            <View style={styles.dividerLine} />
          </View>
        ) : item.check ? (
          <Appear key={item.id} play={play(item)}>
            <CheckCard item={item} busy={busy} onCheck={onCheck} />
          </Appear>
        ) : item.proposal ? (
          <Appear key={item.id} play={play(item)}>
            <ProposalCard item={item} onDecide={onDecide} />
          </Appear>
        ) : item.diagnosis ? (
          <Appear key={item.id} play={play(item)}>
            <DiagnosisCard item={item} busy={busy} onValidate={onValidate} onCorrect={onCorrect} />
          </Appear>
        ) : (
          // La réponse du coach s'est déjà écrite sous les yeux : seul ton message glisse
          <Appear key={item.id} play={item.role === 'user' && play(item)}>
            <Bubble item={item} />
          </Appear>
        ),
      )}
    </>
  );
});

/** Une question de sécurité avant la carte, une fois par jour */
function CheckCard({ item, busy, onCheck }: { item: ChatItem; busy: boolean; onCheck: (item: ChatItem, same: boolean) => void }) {
  return (
    <View style={styles.card}>
      <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15, lineHeight: 21 }}>{GENE_CHECK}</Text>
      {item.status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onCheck(item, true)} style={[styles.cardBtn, { backgroundColor: COLORS.action, opacity: busy ? 0.5 : 1 }]}>
            <Text style={{ color: COLORS.onAction, fontWeight: '800', fontSize: 15 }}>Rien de nouveau</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onCheck(item, false)} style={[styles.cardBtn, { borderWidth: 1, borderColor: COLORS.border, opacity: busy ? 0.5 : 1 }]}>
            <Text style={{ color: COLORS.textSoft, fontWeight: '600' }}>Ça a changé</Text>
          </Pressable>
        </View>
      ) : (
        <Muted style={{ marginTop: 8 }}>{item.status === 'applied' ? 'Rien de nouveau' : item.status === 'rejected' ? 'Ça a changé' : 'Sans réponse'}</Muted>
      )}
    </View>
  );
}

function ProposalCard({ item, onDecide }: { item: ChatItem; onDecide: (item: ChatItem, apply: boolean) => void }) {
  const { data } = useStore();
  const [open, setOpen] = useState<number | null>(null);
  const rows = item.rows ?? describeProposal(item.proposal!, data, item.status !== 'pending');
  const color = { '+': COLORS.success, '~': COLORS.warning, '−': COLORS.danger };
  return (
    <View style={styles.card}>
      <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 16, lineHeight: 22 }}>{item.proposal!.summary}</Text>
      <View style={{ gap: 8, marginTop: 10 }}>
        {rows.map((r, i) => (
          <Pressable accessibilityRole="button" key={i} onPress={() => setOpen(open === i ? null : i)} style={{ flexDirection: 'row', gap: 8 }}>
            <View style={[styles.sign, { backgroundColor: color[r.kind] + '26' }]}>
              <Text style={{ color: color[r.kind], fontWeight: '800', fontSize: 13 }}>{r.kind}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {r.sport ? <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: sportInfo(r.sport).color }} /> : null}
                <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: '600', flex: 1 }}>{r.label}</Text>
              </View>
              {r.detail ? (
                <Text style={{ color: COLORS.muted, fontSize: 14, marginTop: 2, lineHeight: 20 }} numberOfLines={open === i ? undefined : 2}>
                  {r.detail}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>
      {item.status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Pressable accessibilityRole="button" onPress={() => onDecide(item, true)} style={[styles.cardBtn, { backgroundColor: COLORS.action }]}>
            <Text style={{ color: COLORS.onAction, fontWeight: '800', fontSize: 15 }}>Appliquer</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => onDecide(item, false)} style={[styles.cardBtn, { borderWidth: 1, borderColor: COLORS.border }]}>
            <Text style={{ color: COLORS.textSoft, fontWeight: '600' }}>Refuser</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
          <Icon name={item.status === 'applied' ? 'check' : 'x'} size={15} color={item.status === 'applied' ? COLORS.success : COLORS.muted} stroke={3} />
          <Text style={{ color: item.status === 'applied' ? COLORS.success : COLORS.muted, fontWeight: '700', fontSize: 15 }}>
            {item.status === 'applied' ? 'Appliqué au calendrier' : item.status === 'replaced' ? 'Remplacée par une carte plus récente' : 'Refusé'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  h1: { fontSize: 32, lineHeight: 33, paddingRight: 3, color: COLORS.text, ...FONT_TITLE },
  bubble: { maxWidth: '88%', paddingVertical: 10, paddingHorizontal: 13, borderRadius: 18 },
  userBubble: { backgroundColor: COLORS.action, borderBottomRightRadius: 5 },
  coachBubble: { backgroundColor: COLORS.card, borderBottomLeftRadius: 5, alignSelf: 'flex-start' },
  fileChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.cardAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, maxWidth: 240 },
  fileText: { color: COLORS.text, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  sentImages: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end', maxWidth: 260 },
  sentThumb: { width: 84, height: 84, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  removeImg: { position: 'absolute', top: -4, right: -4, width: 20, height: 20, borderRadius: 10, backgroundColor: '#000C', alignItems: 'center', justifyContent: 'center' },
  sentImage: { width: 160, height: 120, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border },
  card: { backgroundColor: COLORS.card, borderRadius: 18, padding: 16, width: '100%' },
  sign: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  cardBtn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  quick: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, borderRadius: 22, minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  quickText: { color: COLORS.textSoft, fontWeight: '600', fontSize: 14 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, marginBottom: 8, padding: 8, backgroundColor: COLORS.card, borderRadius: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
  menu: {
    position: 'absolute',
    left: 12,
    bottom: 68,
    width: 260,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 6,
    gap: 2,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12 },
  menuIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
  menuText: { color: COLORS.text, fontWeight: '700', fontSize: 15 },
  iconBtn: { width: 50, height: 50, borderRadius: 16, borderWidth: 1, borderColor: COLORS.card, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minHeight: 50,
    maxHeight: 120,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.card,
    backgroundColor: COLORS.card,
    color: COLORS.text,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 16,
  },
});
