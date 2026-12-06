import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { COLORS } from '../components/ui';
import { StoreProvider, useStore } from '../lib/store';
import { SyncProvider } from '../lib/sync';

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
  const { ready } = useStore();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg }}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: COLORS.bg }, headerTintColor: COLORS.text, contentStyle: { backgroundColor: COLORS.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Séance' }} />
      <Stack.Screen name="session/edit" options={{ title: 'Séance' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider value={theme}>
      <StoreProvider>
        <SyncProvider>
          <StatusBar style="light" />
          <Gate />
        </SyncProvider>
      </StoreProvider>
    </ThemeProvider>
  );
}
