import { Redirect, Tabs } from 'expo-router';
import { COLORS, Icon } from '../../components/ui';
import { useStore } from '../../lib/store';

type Name = 'calendar' | 'chat' | 'pulse' | 'user';
const icon =
  (name: Name) =>
  ({ focused }: { focused: boolean }) => <Icon name={name} color={focused ? COLORS.accentText : COLORS.muted} />;

export default function TabsLayout() {
  // Installation neuve : l'accueil remplit le profil avant tout
  if (!useStore().data.onboarded) return <Redirect href="/accueil" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.accentText,
        tabBarInactiveTintColor: COLORS.muted,
        tabBarStyle: { backgroundColor: '#0F1530', borderTopColor: COLORS.line },
        sceneStyle: { backgroundColor: COLORS.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Calendrier', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach', tabBarIcon: icon('chat') }} />
      <Tabs.Screen name="forme" options={{ title: 'Forme', tabBarIcon: icon('pulse') }} />
      <Tabs.Screen name="moi" options={{ title: 'Moi', tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
