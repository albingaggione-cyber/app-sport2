import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, View } from 'react-native';
import { COLORS, Group, GroupLabel, Row, SwitchRow } from '../../components/ui';
import { loadChat } from '../../lib/chatStorage';
import { clubCoaching } from '../../lib/clubCoaching';
import { coachModel, modelLabel } from '../../lib/coachAccess';
import { eraseOutsideStore } from '../../lib/erase';
import { askExactAlarms, askPermission, notifPrefs, NotifStatus, notifStatus, rescheduleNotifications, testNotification } from '../../lib/notifications';
import { effacerCopies, useCompte } from '../../lib/compte';
import { sportInfo, trainerName } from '../../lib/sports';
import { useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';
import { Sync } from '../../lib/types';

const usd = (n: number) => `${n < 0.1 ? n.toFixed(3) : n.toFixed(2)} $`.replace('.', ',');

// Tous les réglages en lignes groupées : chaque ligne montre l'état, et ouvre sa page si besoin.
export default function Reglages() {
  const { data, update, resetAll } = useStore();
  const sync = useSync();
  const { acces, moi, choixModele, erreur, relire } = useCompte();
  const eraseAll = async () => {
    await eraseOutsideStore(data);
    resetAll();
    sync.refreshConnected();
    // Une réception du compte a pu finir pendant l'effacement : une fois terminée, ses copies partent aussi
    relire().then(effacerCopies);
  };
  const set = (patch: Partial<Sync>) => update((d) => ({ ...d, sync: { ...d.sync, ...patch } }));
  const prefs = notifPrefs(data.sync);
  const notifOn = data.sync.notifications;
  const club = clubCoaching(data).sports;
  const notes = (data.coachMemory?.length ?? 0) + (data.coachRules?.length ?? 0);

  // Dépense du mois : relue à chaque retour sur l'écran
  const [spend, setSpend] = useState<number | null>(null);
  const [nstat, setNstat] = useState<NotifStatus | null>(null);
  const refreshNotif = useCallback(() => {
    notifStatus().then(setNstat).catch(() => setNstat(null));
  }, []);
  useFocusEffect(
    useCallback(() => {
      refreshNotif();
      loadChat<{ spend?: { month: string; usd: number } }>().catch(() => null).then((c) =>
        setSpend(c?.spend?.month === new Date().toISOString().slice(0, 7) ? c.spend.usd : 0),
      );
    }, []),
  );

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <GroupLabel>Compte</GroupLabel>
      <Group>
        <Row
          title="Mon compte"
          sub={acces === 'cle' ? 'Clé Claude, sans compte' : data.compte ? 'Tes données sont enregistrées' : moi ? 'Tes données restent sur cet appareil' : undefined}
          value={acces === 'rien' ? "Entrer mon code d'accès" : erreur ? (moi ? 'Pas à jour' : 'Code à vérifier') : moi?.nom}
          valueColor={acces === 'rien' || erreur ? COLORS.warning : COLORS.success}
          onPress={() => router.push('/compte')}
        />
        {moi && moi.role !== 'athlete' ? (
          <Row title="Cap du club" value={moi.caps.length ? `${moi.caps.length} en cours` : 'Aucun'} onPress={() => router.push('/compte/cap')} />
        ) : null}
        {moi?.role === 'admin' ? <Row title="Espace admin" value="Comptes et codes" onPress={() => router.push('/compte/admin')} /> : null}
      </Group>

      <GroupLabel>Montre et données</GroupLabel>
      <Group>
        <Row
          title="Garmin via Intervals.icu"
          value={sync.connected ? 'Connectée' : 'À connecter'}
          valueColor={sync.connected ? COLORS.success : COLORS.warning}
          onPress={() => router.push('/reglages/montre')}
        />
        <Row
          title="Sommeil et nuits douteuses"
          value={`${data.sync.useWatchSleep ? 'Durée montre · ' : ''}< ${data.sync.doubtfulSleepH ?? 4} h`}
          onPress={() => router.push('/reglages/sommeil')}
        />
        <Row title="Envoi des séances" value={data.sync.pushPlanned ? ['Montre', trainerName(data.profile)].filter(Boolean).join(', ') : 'Non'} onPress={() => router.push('/reglages/envoi')} />
        <Row
          title="Séances du club (Epeak)"
          value={sync.epeak ? 'Connecté' : 'À connecter'}
          valueColor={sync.epeak ? COLORS.success : COLORS.warning}
          onPress={() => router.push('/reglages/epeak')}
        />
        {Platform.OS === 'web' ? null : (
          <Row
            title="Google Agenda"
            value={data.phoneCalendar ? 'Activé' : 'Non'}
            valueColor={data.phoneCalendar ? COLORS.success : undefined}
            onPress={() => router.push('/reglages/agenda')}
          />
        )}
      </Group>

      <GroupLabel>Coach</GroupLabel>
      <Group>
        {choixModele ? <Row title="Modèle" value={modelLabel(coachModel(data))} onPress={() => router.push('/reglages/modele')} /> : null}
        <Row
          title="Mes coachs du club"
          value={club.length ? club.map((s) => sportInfo(s).label).join(', ') : 'Aucun'}
          onPress={() => router.push('/reglages/club')}
        />
        <Row title="Ce que le coach retient" value={notes ? `${notes} note${notes > 1 ? 's' : ''}` : 'Rien'} onPress={() => router.push('/reglages/memoire')} />
        <Row title="Dépense du mois" value={spend === null ? undefined : `≈ ${usd(spend)}`} />
        <SwitchRow
          title="Accord pour le coach IA"
          sub="Envoi de tes données à Claude pour qu'il te réponde. Coupé : plus rien ne part."
          value={data.aiConsent !== false}
          onChange={(v) => update((d) => ({ ...d, aiConsent: v }))}
        />
      </Group>

      {/* Version web : ni notifications ni agenda du téléphone, on ne propose pas ce qui ne marchera pas */}
      {Platform.OS === 'web' ? null : (
        <>
          <GroupLabel>Notifications</GroupLabel>
          <Group>
            <SwitchRow
              title="Me prévenir"
              value={notifOn}
              onChange={async (v) => {
                if (v) await askPermission();
                set({ notifications: v });
              }}
            />
            <View style={{ opacity: notifOn ? 1 : 0.4 }} pointerEvents={notifOn ? 'auto' : 'none'}>
              <SwitchRow title="« Séance faite ? »" sub={`${prefs.delayH} h après la fin, si la montre n'a rien envoyé`} value={prefs.check} onChange={(v) => set({ checkNotif: v })} />
            </View>
            <View style={{ opacity: notifOn ? 1 : 0.4 }} pointerEvents={notifOn ? 'auto' : 'none'}>
              <SwitchRow title="Le soir vers 21 h" sub="Avant une grosse journée ou si ta récup est moyenne" value={prefs.evening} onChange={(v) => set({ eveningNotif: v })} />
            </View>
            <View style={{ opacity: notifOn ? 1 : 0.4 }} pointerEvents={notifOn ? 'auto' : 'none'}>
              <Row title="Délai et heures de silence" value={`${prefs.delayH} h · ${prefs.quietFrom} h – ${prefs.quietTo} h`} onPress={() => router.push('/reglages/notifs')} />
            </View>
            {notifOn && nstat && !nstat.granted ? (
              <Row
                title="Bloquées par Android"
                titleColor={COLORS.danger}
                sub="Autorise les notifications d'AT coach"
                onPress={async () => {
                  if (!(nstat.canAsk && (await askPermission()))) await Linking.openSettings();
                  refreshNotif();
                }}
              />
            ) : null}
            {notifOn && nstat && nstat.granted && !nstat.exact && Platform.OS === 'android' ? (
              <Row
                title="À l'heure prévue"
                sub="Sinon Android peut les décaler"
                value="À autoriser"
                valueColor={COLORS.warning}
                onPress={async () => {
                  await askExactAlarms();
                  await rescheduleNotifications(data).catch(() => {});
                  refreshNotif();
                }}
              />
            ) : null}
            {notifOn && nstat ? (
              <Row
                title="Envoyer un essai"
                value={nstat.next ? `prochaine ${nstat.next.toLocaleDateString('fr-FR', { weekday: 'short' })} ${nstat.next.getHours()} h ${String(nstat.next.getMinutes()).padStart(2, '0')}` : 'aucune prévue'}
                onPress={async () => {
                  const ok = await testNotification();
                  if (!ok) Alert.alert('Notifications bloquées', "Autorise les notifications d'AT coach dans les réglages d'Android.");
                  refreshNotif();
                }}
              />
            ) : null}
          </Group>
        </>
      )}

      <GroupLabel>Données</GroupLabel>
      <Group>
        <Row title="Autres connecteurs" value="Bryton, Strava, Whoop…" onPress={() => router.push('/reglages/connecteurs')} />
        <Row title="Sauvegarde" value="Enregistrer, restaurer" onPress={() => router.push('/reglages/sauvegarde')} />
        <Row
          title="Effacer toutes mes données"
          titleColor={COLORS.danger}
          onPress={() =>
            Alert.alert(
              'Tout effacer ?',
              `Séances, profil, conversation avec le coach, code d'accès et connexions (montre, Epeak, agenda) sont effacés de cet appareil. ${
                data.compte
                  ? "Ce qui est enregistré sur ton compte y reste : pour l'effacer aussi, commence par Mon compte, « Arrêter et effacer du serveur »."
                  : "Pour les retrouver plus tard, fais d'abord une sauvegarde."
              }`,
              [
                { text: 'Annuler', style: 'cancel' },
                { text: 'Effacer', style: 'destructive', onPress: eraseAll },
              ],
            )
          }
        />
      </Group>

      <GroupLabel>Version</GroupLabel>
      <Group>
        {/* Numéro posé par le workflow (APK ou version web), le même que dans les remarques */}
        <Row title={Platform.OS === 'web' ? 'Version web' : "Version de l'APK"} value={(process.env.EXPO_PUBLIC_BUILD ?? 'dev').replace('web-', '')} />
      </Group>
    </ScrollView>
  );
}
