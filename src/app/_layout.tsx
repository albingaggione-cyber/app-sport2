import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { LoadFailed, SaveFailedAlert } from '../components/DataGuard';
import { NotificationsManager } from '../components/NotificationsManager';
import { PhoneCalendarManager } from '../components/PhoneCalendarManager';
import { BebasNeue_400Regular, useFonts } from '@expo-google-fonts/bebas-neue';
import { Button, COLORS, FONT_TITLE } from '../components/ui';
// Déclare la tâche de synchro en arrière-plan dès le chargement de l'app
import '../lib/background';
import { CompteProvider } from '../lib/compte';
import { signalerPlantage, suivrePlantages } from '../lib/plantages';
import { StoreProvider, useStore } from '../lib/store';
import { SyncProvider } from '../lib/sync';
// Version web : les confirmations (Alert à plusieurs boutons) passent par la boîte du navigateur
import '../lib/webAlert';

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: COLORS.accent,
    background: COLORS.bg,
    card: COLORS.bg,
    text: COLORS.text,
    border: COLORS.line,
  },
};

function Gate() {
  const { ready, loadFailed } = useStore();
  // Police des titres ; en cas d'échec de chargement, l'app s'ouvre quand même (police système)
  const [fontsLoaded, fontError] = useFonts({ BebasNeue_400Regular });
  if (loadFailed) return <LoadFailed />;
  if (!ready || (!fontsLoaded && !fontError)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg }}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }
  return (
    <>
      <SaveFailedAlert />
      <NotificationsManager />
      <PhoneCalendarManager />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: COLORS.bg },
          headerTintColor: COLORS.text,
          headerTitleStyle: { ...FONT_TITLE, fontSize: 26 },
          contentStyle: { backgroundColor: COLORS.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="accueil" options={{ headerShown: false }} />
        <Stack.Screen name="connexion" options={{ headerShown: false }} />
        <Stack.Screen name="session/[id]" options={{ title: 'Séance' }} />
        <Stack.Screen name="session/edit" options={{ title: 'Séance' }} />
        <Stack.Screen name="saison" options={{ title: 'Plan de saison' }} />
        <Stack.Screen name="reglages/index" options={{ title: 'Réglages' }} />
        <Stack.Screen name="reglages/[section]" options={{ title: 'Réglages' }} />
        <Stack.Screen name="moi/infos" options={{ title: 'Mes infos' }} />
        <Stack.Screen name="moi/zones" options={{ title: 'Mes zones' }} />
        <Stack.Screen name="remarque" options={{ title: 'Une remarque' }} />
        <Stack.Screen name="compte/index" options={{ title: 'Mon compte' }} />
        <Stack.Screen name="compte/admin" options={{ title: 'Espace admin' }} />
        <Stack.Screen name="compte/cap" options={{ title: 'Cap du club' }} />
        <Stack.Screen name="coach-aide" options={{ title: 'Bien se servir du coach' }} />
        <Stack.Screen name="renfo/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="renfo/exercices" options={{ title: 'Exercices de renfo' }} />
        <Stack.Screen name="renfo/reglages" options={{ title: 'Réglages renfo' }} />
        <Stack.Screen name="renfo/faite" options={{ title: 'Séance faite ailleurs' }} />
        <Stack.Screen name="epeak" options={{ headerShown: false }} />
        <Stack.Screen name="intervals" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

suivrePlantages();

/** Un écran qui plante : dit simplement, et l'admin est prévenu */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => signalerPlantage(error), [error]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: COLORS.bg }}>
      <Text style={{ color: COLORS.text, fontSize: 22, fontWeight: '700', marginBottom: 8 }}>Cette page a planté</Text>
      <Text style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 22, marginBottom: 20 }}>Tes données ne sont pas touchées. Réessaie, ou ferme l&apos;app et rouvre-la.</Text>
      <Button label="Réessayer" onPress={retry} />
      <Text selectable style={{ color: COLORS.muted, fontSize: 12, marginTop: 20 }}>{error.message}</Text>
    </View>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider value={theme}>
      <StoreProvider>
        <CompteProvider>
          <SyncProvider>
            <StatusBar style="light" />
            <Gate />
          </SyncProvider>
        </CompteProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
