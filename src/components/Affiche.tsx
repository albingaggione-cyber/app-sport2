import React from 'react';
import { Image, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { daysBetween, formatLong, todayISO } from '../lib/dates';
import { goalGapBadges, parseTargets } from '../lib/goalGaps';
import { AppData, Goal, Sport } from '../lib/types';
import { FONDS } from './Decor';
import { Big, COLORS, fitTitle, glue, Muted, SportBadge } from './ui';

export const jMoins = (goal: Goal, today = todayISO()) => {
  const n = daysBetween(today, goal.date);
  return n > 0 ? `J-${n}` : n === 0 ? 'Jour J' : 'Passé';
};
/** « 6 février 2027 » */
export const jourDe = (goal: Goal) => formatLong(goal.date).replace(/^\S+ /, '');

/** L'objectif en affiche : le seul grand aplat orange de l'app */
export function Affiche({ goal, onPress }: { goal: Goal; onPress: () => void }) {
  const { width } = useWindowDimensions();
  const w = width - 40;
  const h = Math.round(Math.min(w, 460) * 0.77);
  const name = glue(goal.name);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${goal.name}, ${jMoins(goal)}, ouvrir l'affiche`}
      style={({ pressed }) => ({ height: h, borderRadius: 20, overflow: 'hidden', backgroundColor: COLORS.accent, opacity: pressed ? 0.9 : 1 })}
    >
      <View style={{ position: 'absolute', top: 0, bottom: 0, right: -30, width: w * 0.55, overflow: 'hidden', transform: [{ skewX: '-10deg' }] }}>
        <Image source={FONDS.tri} style={{ position: 'absolute', top: -4, left: -w * 0.16, width: w * 0.8, height: (w * 0.8 * 502) / 390, transform: [{ skewX: '10deg' }] }} accessibilityIgnoresInvertColors />
      </View>
      <View style={{ position: 'absolute', left: 16, top: 12, bottom: 14, width: w * 0.52, justifyContent: 'space-between' }}>
        <Big tight size={fitTitle(name, w * 0.47, 80, 3, 24)} numberOfLines={4} style={{ color: COLORS.onAction }}>
          {name}
        </Big>
        <View>
          <Big size={40} style={{ color: COLORS.onAction }}>
            {jMoins(goal)}
          </Big>
          <Text style={{ color: COLORS.onAction, fontSize: 15, lineHeight: 20, fontWeight: '700' }}>{jourDe(goal)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

/** Les chronos visés, un par ligne, avec ce qu'il reste à gagner */
export function Cibles({ goal, profile }: { goal: Goal; profile: AppData['profile'] }) {
  const parts = goal.targets.split(/[;\n]|,\s(?=\d)|\bet\s(?=\d)/).map((x) => x.trim()).filter(Boolean);
  return (
    <View style={{ marginTop: 8 }}>
      {parts.map((part, i) => {
        const sport = parseTargets(part)[0]?.sport as Sport | null | undefined;
        const gap = goalGapBadges({ targets: part }, profile)[0];
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.line }}>
            <SportBadge sport={sport ?? 'other'} size={44} />
            <Text style={{ color: COLORS.text, fontSize: 16, lineHeight: 21, fontWeight: '700', flex: 1 }}>{part.replace(/\s*<\s*/, ' en moins de ')}</Text>
            {gap ? (
              <Muted style={{ color: gap.ok ? COLORS.success : COLORS.accentText, fontWeight: '700', maxWidth: 120, textAlign: 'right' }}>{gap.text.replace(/^[^:]+ : /, '')}</Muted>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
