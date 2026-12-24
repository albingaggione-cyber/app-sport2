import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pop } from '../../components/motion';
import { COLORS, Icon } from '../../components/ui';
import { useStore } from '../../lib/store';

type Name = 'calendar' | 'chat' | 'pulse' | 'user';
const icon =
  (name: Name) =>
  ({ focused }: { focused: boolean }) => (
    <Pop on={focused ? 1 : null}>
      <Icon name={name} color={focused ? COLORS.accentText : COLORS.muted} />
    </Pop>
  );

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  // Installation neuve : l'accueil remplit le profil avant tout
  if (!useStore().data.onboarded) return <Redirect href="/accueil" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.accentText,
        tabBarInactiveTintColor: COLORS.muted,
        tabBarStyle: { backgroundColor: COLORS.bg, borderTopColor: COLORS.line, height: 58 + bottom, paddingTop: 4 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: COLORS.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Aujourd'hui", tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach', tabBarIcon: icon('chat') }} />
      <Tabs.Screen name="forme" options={{ title: 'Forme', tabBarIcon: icon('pulse') }} />
      <Tabs.Screen name="moi" options={{ title: 'Moi', tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
