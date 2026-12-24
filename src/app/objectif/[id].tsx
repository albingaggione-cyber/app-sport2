import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Image, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';
import { jMoins, jourDe } from '../../components/Affiche';
import { FONDS, RoundIcon, TopBar } from '../../components/Decor';
import { Big, Button, COLORS, fitTitle, glue, Muted } from '../../components/ui';
import { useStore } from '../../lib/store';

/** L'objectif en affiche, plein écran */
export default function Objectif() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goal = useStore().data.goals.find((g) => g.id === id);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [titleH, setTitleH] = useState(110);
  if (!goal)
    return (
      <View style={{ flex: 1, padding: 24, paddingTop: insets.top + 80 }}>
        <Muted>Cet objectif n'existe plus.</Muted>
        <TopBar />
      </View>
    );
  const name = glue(goal.name);
  const top = insets.top + 62;
  // Bas de l'aplat orange, à droite puis à gauche
  const right = top + titleH + 18;
  const left = right + width * 0.21;
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView contentContainerStyle={{ minHeight: height, paddingTop: top, paddingHorizontal: 20, paddingBottom: insets.bottom + 28 }}>
        <Image source={FONDS.tri} style={{ position: 'absolute', left: 0, top: right - 6, width, height: Math.max((width * 502) / 390, height - right + 6) }} resizeMode="cover" accessibilityIgnoresInvertColors />
        <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
          <Defs>
            <LinearGradient id="bas" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={COLORS.bg} stopOpacity={0} />
              <Stop offset="0.75" stopColor={COLORS.bg} stopOpacity={0.94} />
              <Stop offset="1" stopColor={COLORS.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={height - 380} width={width} height={380} fill="url(#bas)" />
          <Polygon points={`0,0 ${width},0 ${width},${right} 0,${left}`} fill={COLORS.accent} />
        </Svg>
        <View onLayout={(e) => setTitleH(e.nativeEvent.layout.height)}>
          <Big tight size={fitTitle(name, width - 40, 116, 3, 32)} style={{ color: COLORS.onAction }}>
            {name}
          </Big>
        </View>
        <View style={{ flex: 1, minHeight: 90 }} />
        <Big size={height < 700 ? 80 : 104}>{jMoins(goal)}</Big>
        <Text style={{ color: COLORS.text, fontSize: 16, lineHeight: 23, fontWeight: '700' }}>{jourDe(goal)}</Text>
        {goal.targets ? <Text style={{ color: COLORS.textSoft, fontSize: 16, lineHeight: 23 }}>{goal.targets}</Text> : null}
        <Button label="Voir mon plan" onPress={() => router.push('/saison')} style={{ marginTop: 16 }} />
      </ScrollView>
      <TopBar right={<RoundIcon name="pencil" label="Modifier l'objectif" onPress={() => router.navigate({ pathname: '/moi', params: { modifier: goal.id, t: String(Date.now()) } })} />} />
    </View>
  );
}
