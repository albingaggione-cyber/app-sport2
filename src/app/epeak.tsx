import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { Button, COLORS, Muted } from '../components/ui';
import { finishEpeakWeb } from '../lib/epeak';
import { useCompte } from '../lib/compte';
import { useSync } from '../lib/sync';

// Retour de la page de connexion d'Epeak (coachtri://epeak sur le téléphone, /epeak sur la version web)
export default function EpeakReturn() {
  const params = useLocalSearchParams<{ code?: string; state?: string; error?: string }>();
  const sync = useSync();
  const { relire } = useCompte();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Téléphone : la connexion se termine dans la carte Epeak, cet écran s'efface
    if (Platform.OS !== 'web') {
      if (router.canGoBack()) router.back();
      else router.replace('/');
      return;
    }
    finishEpeakWeb(params)
      .then(async () => {
        // La connexion part sur le compte, pour les autres appareils
        await relire();
        await sync.refreshConnected();
        sync.syncNow();
        router.replace('/');
        router.push('/reglages/epeak');
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: COLORS.bg }}>
      {error ? (
        <>
          <Muted style={{ textAlign: 'center', marginBottom: 12 }}>{error}</Muted>
          <Button label="Retour aux réglages" onPress={() => router.replace('/reglages/epeak')} />
        </>
      ) : (
        <ActivityIndicator size="large" color={COLORS.accent} />
      )}
    </View>
  );
}
