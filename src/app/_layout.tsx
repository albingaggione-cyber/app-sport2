import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RoundIcon } from '../components/Decor';
import { LoadFailed, SaveFailedAlert } from '../components/DataGuard';
import { NotificationsManager } from '../components/NotificationsManager';
import { PhoneCalendarManager } from '../components/PhoneCalendarManager';
import { useFonts } from 'expo-font';
import { COLORS, FONT_TITLE, TITLE_FONT } from '../components/ui';
// Déclare la tâche de synchro en arrière-plan dès le chargement de l'app
import '../lib/background';
import { CompteProvider } from '../lib/compte';
import { goBack } from '../lib/nav';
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
  const [fontsLoaded, fontError] = useFonts({ [TITLE_FONT]: require('../../assets/fonts/ArchivoTitre.ttf') });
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
        screenOptions={({ navigation }) => ({
          headerStyle: { backgroundColor: COLORS.bg },
          headerTintColor: COLORS.text,
          headerTitleStyle: { ...FONT_TITLE, fontSize: 26 },
          contentStyle: { backgroundColor: COLORS.bg },
          // Écran rechargé tel quel : sans historique, il n'aurait aucun retour, et l'app posée sur l'iPhone n'a pas celui de Safari
          ...(navigation.canGoBack() ? null : { headerLeft: () => <RoundIcon name="chevronLeft" label="Retour" onPress={goBack} /> }),
        })}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="accueil" options={{ headerShown: false }} />
        <Stack.Screen name="session/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="session/edit" options={{ title: 'Séance' }} />
        <Stack.Screen name="saison" options={{ headerShown: false }} />
        <Stack.Screen name="objectif/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="reglages/index" options={{ title: 'Réglages' }} />
        <Stack.Screen name="reglages/[section]" options={{ title: 'Réglages' }} />
        <Stack.Screen name="moi/infos" options={{ title: 'Mes infos' }} />
        <Stack.Screen name="moi/zones" options={{ title: 'Mes zones' }} />
        <Stack.Screen name="remarque" options={{ title: 'Une remarque' }} />
        <Stack.Screen name="compte/index" options={{ title: 'Mon compte' }} />
        <Stack.Screen name="compte/admin" options={{ title: 'Espace admin' }} />
        <Stack.Screen name="compte/cap" options={{ title: 'Cap du club' }} />
        <Stack.Screen name="compte/semaine" options={{ title: 'Semaine du club' }} />
        <Stack.Screen name="coach-aide" options={{ title: 'Bien se servir du coach' }} />
        <Stack.Screen name="renfo/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="renfo/exercices" options={{ headerShown: false }} />
        <Stack.Screen name="renfo/reglages" options={{ title: 'Réglages renfo' }} />
        <Stack.Screen name="renfo/faite" options={{ title: 'Séance faite ailleurs' }} />
        <Stack.Screen name="epeak" options={{ headerShown: false }} />
        <Stack.Screen name="intervals" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

// Sur le web, expo-router annonce toujours des marges nulles : l'en-tête passait sous l'heure et la batterie de l'iPhone
const Marges = Platform.OS === 'web' ? SafeAreaProvider : Fragment;

export default function RootLayout() {
  return (
    <Marges>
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
    </Marges>
  );
}
