import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCompte } from '../lib/compte';
import { useStore } from '../lib/store';
import { Button, COLORS, Field, FONT_TITLE, Icon, Muted } from './ui';

/** creer et entrer mènent au même endroit, seuls les mots changent ; ajouter : on met une adresse sur le compte de cet appareil */
export type ModeConnexion = 'creer' | 'entrer' | 'ajouter';
type Etape = 'mail' | 'numero' | 'club' | 'choisir' | 'demander';

/** Sur iPhone, l'app web peut se recharger pendant qu'on lit le mail : on retient l'adresse, le temps que le numéro marche */
const EN_COURS = 'connexion-en-cours';
const VALABLE_MS = 10 * 60_000;
export async function connexionEnCours(): Promise<{ mail: string; mode: ModeConnexion } | null> {
  const v = await AsyncStorage.getItem(EN_COURS);
  const e = v && JSON.parse(v);
  return e && Date.now() - e.date < VALABLE_MS ? e : null;
}

/** Entrer avec son e-mail, une page par étape : adresse, numéro reçu par mail, puis le code du club la toute première fois. */
export function ConnexionMail({ mode }: { mode: ModeConnexion }) {
  const { demanderNumero, entrer, relier } = useCompte();
  const { data } = useStore();
  const [etape, setEtape] = useState<Etape>('mail');
  const [mail, setMail] = useState('');
  const [numero, setNumero] = useState('');
  const [club, setClub] = useState('');
  const [mdp, setMdp] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [attente, setAttente] = useState(0);

  useEffect(() => {
    connexionEnCours().then((e) => {
      if (!e) return;
      setMail(e.mail);
      setEtape('numero');
    });
  }, []);
  useEffect(() => {
    if (!attente) return;
    const t = setTimeout(() => setAttente(attente - 1), 1000);
    return () => clearTimeout(t);
  }, [attente]);

  const faire = async (f: () => Promise<unknown>) => {
    if (occupe) return;
    setOccupe(true);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setNumero((n) => (etape === 'numero' ? '' : n));
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };
  const quitter = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const envoyer = () =>
    faire(async () => {
      await demanderNumero(mail);
      await AsyncStorage.setItem(EN_COURS, JSON.stringify({ mail: mail.trim(), mode, date: Date.now() }));
      setNumero('');
      setAttente(30);
      setEtape('numero');
    });
  const valider = (n = numero) =>
    faire(async () => {
      const r = await entrer(mail, n, { codeClub: club.trim(), motDePasse: mdp, ajouter: mode === 'ajouter' });
      if (r === 'nouveau') return setEtape('club');
      if (r === 'choisir' || r === 'demander') return setEtape(r);
      await AsyncStorage.removeItem(EN_COURS);
      // Appareil neuf : les données du compte arrivent et l'accueil est sauté. Si elles ne viennent pas, l'accueil les repropose.
      if (data.onboarded || !r?.enregistre || !(await relier(r, 'compte').then(() => true, () => false))) return quitter();
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    });
  const recommencer = () => {
    AsyncStorage.removeItem(EN_COURS);
    setMsg(null);
    setClub('');
    setMdp('');
    setEtape('mail');
  };

  const erreur = msg ? (
    <Text accessibilityLiveRegion="polite" style={{ color: COLORS.danger, marginBottom: 12, lineHeight: 21, fontSize: 15 }}>
      {msg}
    </Text>
  ) : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={etape === 'mail' ? 'Retour' : "Changer d'adresse"}
        onPress={etape === 'mail' ? quitter : recommencer}
        style={{ width: 48, height: 48, marginLeft: 8, marginTop: 4, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="chevronLeft" size={26} />
      </Pressable>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 12, width: '100%', maxWidth: 460, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        {etape === 'mail' ? (
          <Page
            key="mail"
            icone="mail"
            titre={mode === 'creer' ? 'Créer mon compte' : mode === 'entrer' ? 'Me connecter' : 'Ajouter mon e-mail'}
            texte={mode === 'entrer' ? "Tape l'adresse de ton compte : tu y recevras un numéro. Pas de mot de passe à retenir." : 'Tape ton adresse : tu y recevras un numéro. Pas de mot de passe à retenir, et elle sert seulement à te connecter.'}
          >
            <Field label="Ton e-mail" value={mail} onChangeText={setMail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="prenom@exemple.fr" autoFocus onSubmitEditing={() => mail.includes('@') && envoyer()} />
            {erreur}
            <Button label={occupe ? 'Envoi…' : 'Recevoir mon numéro'} disabled={occupe || !mail.includes('@')} onPress={envoyer} />
          </Page>
        ) : etape === 'numero' ? (
          <Page key="numero" icone="mail" fait titre="Mail envoyé !" texte="Ouvre ta boîte mail et tape ici le numéro à 6 chiffres envoyé à" fort={mail.trim()}>
            <SixCases
              value={numero}
              onChange={(n) => {
                setNumero(n);
                if (n.length === 6) valider(n);
              }}
            />
            {erreur}
            <Muted style={{ lineHeight: 20, marginBottom: 14 }}>{occupe ? 'Vérification…' : 'Il marche 10 minutes. Rien reçu ? Regarde dans les indésirables.'}</Muted>
            <Button label={attente ? `Renvoyer le mail (${attente} s)` : 'Renvoyer le mail'} variant="secondary" disabled={occupe || !!attente} onPress={envoyer} />
            <Button label="Changer d'adresse" variant="ghost" disabled={occupe} style={{ marginTop: 6 }} onPress={recommencer} />
          </Page>
        ) : etape === 'club' ? (
          <Page
            key="club"
            icone="key"
            titre={mode === 'entrer' ? 'Pas encore de compte' : 'Ton code du club'}
            texte={
              mode === 'entrer'
                ? "Cette adresse n'a pas de compte. Le club t'a donné un code ? Entre-le pour créer ton compte. Sinon, reviens en arrière et vérifie ton adresse."
                : "Ton e-mail est vérifié. Entre le code que le club t'a donné : tu n'auras plus jamais à le retaper."
            }
          >
            <Field label="Code du club" value={club} onChangeText={setClub} autoCapitalize="none" autoCorrect={false} placeholder="xxxx-xxxx-xxxx" autoFocus onSubmitEditing={() => club.trim() && valider()} />
            {erreur}
            <Button label={occupe ? 'Vérification…' : 'Créer mon compte'} disabled={occupe || !club.trim()} onPress={() => valider()} />
          </Page>
        ) : (
          <Page
            key="mdp"
            icone="lock"
            titre="Mot de passe admin"
            texte={
              etape === 'choisir'
                ? "Ton compte ouvre l'espace admin : il lui faut une protection de plus. Choisis un mot de passe d'au moins 10 caractères et garde-le bien. Il te sera demandé sur chaque nouvel appareil."
                : 'Le mot de passe que tu as choisi pour ton compte admin.'
            }
          >
            <Field label="Mot de passe" value={mdp} onChangeText={setMdp} secureTextEntry autoCapitalize="none" autoComplete={etape === 'choisir' ? 'new-password' : 'current-password'} autoFocus onSubmitEditing={() => mdp && valider()} />
            {erreur}
            <Button label={occupe ? 'Vérification…' : 'Me connecter'} disabled={occupe || (etape === 'choisir' ? mdp.length < 10 : !mdp)} onPress={() => valider()} />
          </Page>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Une étape : pictogramme, grand titre, et l'entrée par la droite qui montre qu'on a changé de page */
function Page({ icone, fait, titre, texte, fort, children }: { icone: 'mail' | 'key' | 'lock'; fait?: boolean; titre: string; texte: string; fort?: string; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(titre);
    AccessibilityInfo.isReduceMotionEnabled().then((sans) => Animated.timing(v, { toValue: 1, duration: sans ? 0 : 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start());
  }, [v, titre]);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }] }}>
      <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center', marginBottom: 24 }}>
        <Icon name={icone} size={46} color={COLORS.accentText} stroke={1.6} />
        {fait ? (
          <View style={{ position: 'absolute', right: -2, bottom: -2, width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.success, borderWidth: 4, borderColor: COLORS.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={18} color={COLORS.onAccent} stroke={3} />
          </View>
        ) : null}
      </View>
      <Text accessibilityRole="header" style={{ color: COLORS.text, fontSize: 40, lineHeight: 44, ...FONT_TITLE }}>
        {titre}
      </Text>
      <Text style={{ color: COLORS.textSoft, fontSize: 16, lineHeight: 24, marginTop: 8, marginBottom: 24 }}>
        {texte}
        {fort ? <Text style={{ color: COLORS.text, fontWeight: '700' }}> {fort}</Text> : null}
      </Text>
      {children}
    </Animated.View>
  );
}

/** Six cases, un seul champ invisible par-dessus : le collage et le remplissage automatique du téléphone marchent */
function SixCases({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [actif, setActif] = useState(false);
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', gap: 8 }} importantForAccessibility="no-hide-descendants" aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 64,
              marginLeft: i === 3 ? 10 : 0,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: actif && i === Math.min(value.length, 5) ? COLORS.accent : value[i] ? COLORS.faint : COLORS.border,
              backgroundColor: COLORS.card,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: COLORS.text, fontSize: 34, ...FONT_TITLE, letterSpacing: 0 }}>{value[i] ?? ''}</Text>
          </View>
        ))}
      </View>
      <TextInput
        accessibilityLabel="Numéro de connexion"
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, 6))}
        onFocus={() => setActif(true)}
        onBlur={() => setActif(false)}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        caretHidden
        // Assez grand pour que l'iPhone ne zoome pas sur le champ
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, fontSize: 20, color: 'transparent' }}
      />
    </View>
  );
}
