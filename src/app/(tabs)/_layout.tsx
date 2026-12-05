import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { COLORS } from '../../components/ui';

const icon = (emoji: string) => ({ focused }: { focused: boolean }) => (
  <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>
);

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: COLORS.primary }}>
      <Tabs.Screen name="index" options={{ title: 'Calendrier', tabBarIcon: icon('📅') }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach IA', tabBarIcon: icon('🤖') }} />
      <Tabs.Screen name="suivi" options={{ title: 'Suivi', tabBarIcon: icon('🏆') }} />
      <Tabs.Screen name="profil" options={{ title: 'Profil', tabBarIcon: icon('👤') }} />
    </Tabs>
  );
}
