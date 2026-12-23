import React, { useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { canConnectIcu, connectIcu, IcuError, saveIcuKey, testIcuKey } from '../lib/intervals';
import { useCompte } from '../lib/compte';
import { deconnecter } from '../lib/connexions';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { Button, Card, COLORS, Field, Icon, Muted, Title } from './ui';

// Connexion à la montre Garmin (et MyWhoosh) via Intervals.icu
export function IntervalsCard() {
  const { data } = useStore();
  const sync = useSync();
  const { relire } = useCompte();
  const [value, setValue] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const oauth = canConnectIcu();
  const [showKey, setShowKey] = useState(!oauth);

  const connectOneClick = async () => {
    setTesting(true);
    setError(null);
    try {
      if (await connectIcu()) {
        // La connexion part sur le compte, pour les autres appareils
        await relire();
        await sync.refreshConnected();
        sync.syncNow();
      }
    } catch (e) {
      setError(e instanceof IcuError ? e.message : 'Connexion impossible. Réessaie.');
    } finally {
      setTesting(false);
    }
  };

  const connect = async () => {
    setTesting(true);
    setError(null);
    try {
      await testIcuKey(value.trim());
      await saveIcuKey(value);
      setValue('');
      await sync.refreshConnected();
      sync.syncNow();
    } catch (e) {
      setError(e instanceof IcuError ? e.message : 'Connexion impossible. Vérifie la clé et ta connexion.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Icon name="watch" color={COLORS.accent} size={20} />
        <Title style={{ marginBottom: 0, flex: 1 }}>Montre (Intervals.icu)</Title>
        {sync.connected ? <Text style={{ color: COLORS.success, fontWeight: '700', fontSize: 12 }}>Connecté</Text> : null}
      </View>
      {sync.connected ? (
        <>
          <Muted style={{ marginBottom: 10 }}>
            {sync.syncing
              ? 'Synchronisation…'
              : sync.error
                ? sync.error
                : `Dernière synchro : ${data.sync.lastSync ? new Date(data.sync.lastSync).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais'}`}
          </Muted>
          <Button
            label={sync.syncing ? 'Synchronisation…' : 'Synchroniser maintenant'}
            variant="secondary"
            disabled={sync.syncing}
            onPress={sync.syncNow}
          />
          <Button
            label="Déconnecter"
            variant="ghost"
            onPress={async () => {
              setError(null);
              try {
                await deconnecter('intervals');
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
              await sync.refreshConnected();
            }}
          />
          {error ? <Text style={{ color: COLORS.danger, marginTop: 4, fontSize: 13 }}>{error}</Text> : null}
        </>
      ) : (
        <>
          {oauth ? (
            <>
              <Muted style={{ marginBottom: 10, lineHeight: 19 }}>
                Intervals.icu récupère ta montre (Garmin, COROS…) et ton home trainer (MyWhoosh, Zwift). Compte gratuit sur intervals.icu.
              </Muted>
              {testing && !showKey ? (
                <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 10 }} />
              ) : (
                <Button label="Connecter Intervals.icu" onPress={connectOneClick} />
              )}
              {!showKey ? <Button label="J'ai une clé API" variant="ghost" onPress={() => setShowKey(true)} /> : null}
            </>
          ) : null}
          {showKey ? (
            <>
              <Muted style={{ marginBottom: 8, lineHeight: 19 }}>
                1. Crée un compte gratuit sur intervals.icu et connecte ta montre (Garmin, Polar, Suunto, COROS…) et ton home trainer (MyWhoosh, Zwift) dans Settings.{'\n'}
                2. Tout en bas de Settings, dans « Developer Settings », génère une API key.{'\n'}
                3. Colle-la ici. Elle reste sur cet appareil.
              </Muted>
              <Field
                label="Clé API Intervals.icu"
                value={value}
                onChangeText={setValue}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              {testing ? (
                <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 10 }} />
              ) : (
                <Button label="Connecter avec la clé" disabled={!value.trim()} onPress={connect} />
              )}
              <Button label="Ouvrir intervals.icu" variant="ghost" onPress={() => Linking.openURL('https://intervals.icu/settings')} />
            </>
          ) : null}
          {error ? <Text style={{ color: COLORS.danger, marginTop: 4, fontSize: 13 }}>{error}</Text> : null}
        </>
      )}
    </Card>
  );
}
