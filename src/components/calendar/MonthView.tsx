import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Acts, kmText, sessionMin, volumeOf, VOLUME_SPORTS } from '../../lib/calendarStats';
import { addDays, dayOfMonth, formatShort, fromISO, monthGrid, monthName } from '../../lib/dates';
import { PHASES } from '../../lib/season';
import { sportInfo } from '../../lib/sports';
import { Phase, SeasonPlan, Session } from '../../lib/types';
import { Grow } from '../motion';
import { Big, COLORS, Icon } from '../ui';

/** Une séance dure pèse plus lourd qu'une facile de même durée */
const WEIGHT = { easy: 0.7, moderate: 1, hard: 1.35 } as const;
const CRETE_H = 64;

/** Une semaine en relief : la hauteur dit l'effort, l'orange aujourd'hui */
function Crete({ week, doneUntil, now, delay }: { week: number[]; doneUntil: number; now: number; delay: number }) {
  const { width: W } = useWindowDimensions();
  const col = W / 7;
  // Semaine sans rien : juste la ligne
  const base = week.some(Boolean) ? CRETE_H : 16;
  const hill = (i: number) => {
    const x = col * (i + 0.5);
    const y = CRETE_H - Math.max(8, week[i] * (CRETE_H - 4));
    return `M${x - col * 0.8} ${CRETE_H}C${x - col * 0.32} ${CRETE_H} ${x - col * 0.3} ${y} ${x} ${y}S${x + col * 0.32} ${CRETE_H} ${x + col * 0.8} ${CRETE_H}Z`;
  };
  const order = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => +(a === now) - +(b === now));
  return (
    <Grow height={base + 2} delay={delay}>
    <Svg width={W} height={base + 2} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {order.map((i) => (week[i] ? <Path key={i} d={hill(i)} fill={i === now ? COLORS.accent : i < doneUntil ? COLORS.bar : '#2B3C85'} /> : null))}
      <Path d={`M0 ${base}H${W}`} stroke={now >= 0 ? COLORS.text : COLORS.border} strokeWidth={2} />
    </Svg>
    </Grow>
  );
}

// Vue Mois : une crête par semaine, un point par séance, la phase du plan de saison,
// jusqu'où va le plan détaillé, et le volume du mois.
export function MonthView({
  cursor,
  today,
  byDate,
  sessions,
  acts,
  season,
  onOpenDay,
}: {
  cursor: string;
  today: string;
  byDate: Map<string, Session[]>;
  sessions: Session[];
  acts: Acts;
  season?: SeasonPlan;
  onOpenDay: (iso: string) => void;
}) {
  const month = fromISO(cursor).getMonth();
  const weeks = monthGrid(cursor);
  const phaseOf = (monday: string): Phase | undefined => season?.blocks.find((b) => b.start <= addDays(monday, 3) && b.end >= addDays(monday, 3))?.phase;
  const loadOf = (d: string) => (byDate.get(d) ?? []).reduce((t, x) => (x.status === 'missed' ? t : t + (sessionMin(x, acts) || 30) * WEIGHT[x.intensity ?? 'moderate']), 0);
  const top = Math.max(1, ...weeks.flat().map(loadOf));

  // Jusqu'où le plan est détaillé : dernière séance prévue à partir d'aujourd'hui
  const horizon = sessions
    .filter((s) => s.status === 'planned' && s.date >= today)
    .reduce((m, s) => (s.date > m ? s.date : m), '');
  const monthEnd = weeks[weeks.length - 1][6];
  const showHorizon = monthEnd >= today;

  const inMonth = sessions.filter((s) => fromISO(s.date).getMonth() === month && s.date.slice(0, 4) === cursor.slice(0, 4));
  const vol = volumeOf(inMonth, acts);
  const sports = VOLUME_SPORTS.filter((s) => vol.km[s]);

  const askNext = () => {
    const from = horizon ? addDays(horizon, 1) : today;
    router.navigate({
      pathname: '/coach',
      params: { prefill: `Prépare la suite de mon plan à partir du ${formatShort(from)}.`, t: String(Date.now()) },
    });
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 60 }}>
      {weeks.map((week, w) => {
        const ph = phaseOf(week[0]);
        const newPhase = ph && ph !== (w ? phaseOf(weeks[w - 1][0]) : undefined);
        return (
          <View key={week[0]}>
            {newPhase ? <Text style={styles.phase}>{PHASES[ph].label}</Text> : null}
            <Crete week={week.map((d) => loadOf(d) / top)} doneUntil={week.filter((d) => d < today).length} now={week.indexOf(today)} delay={w * 45} />
            <View style={{ flexDirection: 'row' }}>
              {week.map((d) => {
                const list = (byDate.get(d) ?? []).filter((s) => s.status !== 'missed');
                const out = fromISO(d).getMonth() !== month;
                const isToday = d === today;
                return (
                  <Pressable
                    key={d}
                    onPress={() => onOpenDay(d)}
                    accessibilityRole="button"
                    accessibilityLabel={`${isToday ? "Aujourd'hui, " : ''}${dayOfMonth(d)}, ${list.length ? `${list.length} séance${list.length > 1 ? 's' : ''}` : 'rien'}`}
                    style={[styles.cell, out && { opacity: 0.4 }]}
                  >
                    <Big size={22} style={isToday && { color: COLORS.accentText }}>
                      {dayOfMonth(d)}
                    </Big>
                    <View style={styles.dots}>
                      {list.slice(0, 4).map((s) => (
                        <View key={s.id} style={[styles.dot, s.status === 'done' ? { backgroundColor: sportInfo(s.sport).color } : { borderWidth: 1.5, borderColor: sportInfo(s.sport).color }]} />
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}

      <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
      {showHorizon ? (
        <View style={styles.card}>
          <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15 }}>
            {horizon ? `Plan détaillé jusqu'au ${formatShort(horizon)}` : 'Rien de prévu à partir d’aujourd’hui'}
          </Text>
          {horizon && horizon < monthEnd ? (
            <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 2 }}>La suite est encore vide.</Text>
          ) : null}
          {!horizon || horizon < monthEnd ? (
            <Pressable onPress={askNext} accessibilityRole="button" style={({ pressed }) => [styles.ask, pressed && { opacity: 0.75 }]}>
              <Icon name="chat" size={16} color={COLORS.accentText} />
              <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 15 }}>Demander la suite au coach</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {sports.length ? (
        <View style={styles.card}>
          <Text style={{ color: COLORS.muted, fontSize: 12, fontWeight: '700' }}>{monthName(cursor)}, fait et prévu</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 6 }}>
            {sports.map((s) => (
              <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: sportInfo(s).color }} />
                <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 14 }}>
                  {kmText(vol.km[s] ?? 0)}
                  <Text style={{ color: COLORS.muted, fontWeight: '400' }}> {sportInfo(s).label.toLowerCase()}</Text>
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  phase: { color: COLORS.muted, fontSize: 13, fontWeight: '700', paddingHorizontal: 20, marginTop: 6 },
  cell: { flex: 1, minHeight: 48, alignItems: 'center', paddingTop: 4, gap: 3 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 3, height: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  card: { backgroundColor: COLORS.card, borderRadius: 14, padding: 14, marginBottom: 10 },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: COLORS.accent,
    borderRadius: 999,
    paddingVertical: 11,
    marginTop: 12,
  },
});
