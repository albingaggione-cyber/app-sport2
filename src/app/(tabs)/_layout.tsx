import { Tabs } from 'expo-router';
import { COLORS, Icon } from '../../components/ui';

type Name = 'calendar' | 'chat' | 'trophy' | 'user';
const icon =
  (name: Name) =>
  ({ focused }: { focused: boolean }) => <Icon name={name} color={focused ? COLORS.accent : COLORS.muted} />;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.accent,
        tabBarInactiveTintColor: COLORS.muted,
        tabBarStyle: { backgroundColor: '#0A0D11', borderTopColor: COLORS.line },
        sceneStyle: { backgroundColor: COLORS.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Calendrier', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach', tabBarIcon: icon('chat') }} />
      <Tabs.Screen name="suivi" options={{ title: 'Suivi', tabBarIcon: icon('trophy') }} />
      <Tabs.Screen name="profil" options={{ title: 'Profil', tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
