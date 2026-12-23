import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Moi, useCompte } from '../lib/compte';
import { Button, COLORS, Field, Muted } from './ui';

/** Sur iPhone, l'app web peut se recharger pendant qu'on lit le mail : on retient l'adresse, le temps que le numéro marche */
const EN_COURS = 'connexion-en-cours';
const VALABLE_MS = 10 * 60_000;

/**
 * Entrer avec son e-mail, sans mot de passe : adresse, numéro reçu par mail, puis le code du club la toute première fois.
 * ajouter : l'appareil a déjà un accès par code, on met une adresse dessus.
 */
export function ConnexionMail({ ajouter, onEntre }: { ajouter?: boolean; onEntre?: (m: Moi | null) => void }) {
  const { demanderNumero, entrer } = useCompte();
  const [etape, setEtape] = useState<'mail' | 'numero' | 'club'>('mail');
  const [mail, setMail] = useState('');
  const [numero, setNumero] = useState('');
  const [club, setClub] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(EN_COURS).then((v) => {
      const e = v && JSON.parse(v);
      if (!e || Date.now() - e.date > VALABLE_MS) return;
      setMail(e.mail);
      setEtape('numero');
    });
  }, []);

  const faire = (f: () => Promise<unknown>) => async () => {
    setOccupe(true);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
    setOccupe(false);
  };
  const envoyer = faire(async () => {
    await demanderNumero(mail);
    await AsyncStorage.setItem(EN_COURS, JSON.stringify({ mail: mail.trim(), date: Date.now() }));
    setNumero('');
    setEtape('numero');
  });
  const valider = faire(async () => {
    const r = await entrer(mail, numero, club.trim(), !!ajouter);
    if (r === 'nouveau') return setEtape('club');
    await AsyncStorage.removeItem(EN_COURS);
    onEntre?.(r);
  });
  const recommencer = () => {
    AsyncStorage.removeItem(EN_COURS);
    setMsg(null);
    setClub('');
    setEtape('mail');
  };

  const complet = numero.replace(/\D/g, '').length === 6;
  return (
    <>
      {etape === 'mail' ? (
        <>
          <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
            Pas de mot de passe : tu reçois un numéro par mail. Ton adresse sert seulement à te connecter.
          </Muted>
          <Field label="Ton e-mail" value={mail} onChangeText={setMail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="prenom@exemple.fr" />
          <Button label={occupe ? 'Envoi…' : 'Recevoir mon numéro'} disabled={occupe || !mail.includes('@')} onPress={envoyer} />
        </>
      ) : etape === 'numero' ? (
        <>
          <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
            Un numéro à 6 chiffres est parti vers {mail.trim()}. Il marche 10 minutes. Rien reçu ? Regarde dans les indésirables.
          </Muted>
          <Field label="Numéro de connexion" value={numero} onChangeText={setNumero} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={7} placeholder="123 456" />
          <Button label={occupe ? 'Vérification…' : ajouter ? 'Ajouter cet e-mail' : 'Me connecter'} disabled={occupe || !complet} onPress={valider} />
        </>
      ) : (
        <>
          <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
            Ton e-mail est vérifié. Première fois ici : entre le code que le club t&apos;a donné. Tu n&apos;auras plus jamais à le retaper.
          </Muted>
          <Field label="Code du club" value={club} onChangeText={setClub} autoCapitalize="none" autoCorrect={false} placeholder="xxxx-xxxx-xxxx" />
          <Button label={occupe ? 'Vérification…' : 'Créer mon compte'} disabled={occupe || !club.trim()} onPress={valider} />
        </>
      )}
      {msg ? (
        <Text accessibilityLiveRegion="polite" style={{ color: COLORS.danger, marginTop: 8, lineHeight: 20 }}>
          {msg}
        </Text>
      ) : null}
      {etape !== 'mail' ? <Button label="Changer d'adresse ou renvoyer" variant="ghost" disabled={occupe} style={{ marginTop: 6 }} onPress={recommencer} /> : null}
    </>
  );
}
