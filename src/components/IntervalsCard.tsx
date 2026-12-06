import React, { useState } from 'react';
import { ActivityIndicator, Linking, Switch, Text, View } from 'react-native';
import { deleteIcuKey, IcuError, saveIcuKey, testIcuKey } from '../lib/intervals';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { Button, Card, COLORS, Field, Icon, Muted, Title } from './ui';

// Connexion à la montre Garmin (et MyWhoosh) via Intervals.icu
export function IntervalsCard() {
  const { data, update } = useStore();
  const sync = useSync();
  const [value, setValue] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        <Title style={{ marginBottom: 0, flex: 1 }}>Montre Garmin (Intervals.icu)</Title>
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: COLORS.text, fontWeight: '600' }}>Envoyer mes séances prévues</Text>
              <Muted style={{ fontSize: 12 }}>Les 14 prochains jours, vers ta montre Garmin et MyWhoosh (via Intervals.icu)</Muted>
            </View>
            <Switch
              value={data.sync.pushPlanned}
              onValueChange={(v) => update((d) => ({ ...d, sync: { ...d.sync, pushPlanned: v } }))}
              trackColor={{ true: COLORS.accent, false: COLORS.border }}
              thumbColor={COLORS.text}
            />
          </View>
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
              await deleteIcuKey();
              await sync.refreshConnected();
            }}
          />
        </>
      ) : (
        <>
          <Muted style={{ marginBottom: 8, lineHeight: 19 }}>
            1. Crée un compte gratuit sur intervals.icu et connecte Garmin Connect (et MyWhoosh) dans Settings.{'\n'}
            2. Tout en bas de Settings, dans « Developer Settings », génère une API key.{'\n'}
            3. Colle-la ici. Elle reste chiffrée sur ton téléphone.
          </Muted>
          <Field
            label="Clé API Intervals.icu"
            value={value}
            onChangeText={setValue}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
          {error ? <Text style={{ color: COLORS.danger, marginBottom: 8, fontSize: 13 }}>{error}</Text> : null}
          {testing ? (
            <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 10 }} />
          ) : (
            <Button label="Connecter" disabled={!value.trim()} onPress={connect} />
          )}
          <Button label="Ouvrir intervals.icu" variant="ghost" onPress={() => Linking.openURL('https://intervals.icu/settings')} />
        </>
      )}
    </Card>
  );
}
