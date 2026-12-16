import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Acts, kmText, volumeOf, VOLUME_SPORTS } from '../../lib/calendarStats';
import { addDays, dayOfMonth, formatShort, fromISO, monthGrid, monthName, WEEK_HEADER } from '../../lib/dates';
import { PHASES } from '../../lib/season';
import { sportInfo } from '../../lib/sports';
import { Phase, SeasonPlan, Session } from '../../lib/types';
import { COLORS, Icon } from '../ui';

// Vue Mois : les phases du plan de saison (trait à gauche de chaque semaine), un point par séance,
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
  const phases = [...new Set(weeks.map((w) => phaseOf(w[0])).filter(Boolean))] as Phase[];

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
    <ScrollView contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: 110 }}>
      <View style={styles.row}>
        <View style={styles.phaseCol} />
        {WEEK_HEADER.map((h, i) => (
          <Text key={i} style={styles.head}>
            {h}
          </Text>
        ))}
      </View>
      {weeks.map((week) => {
        const ph = phaseOf(week[0]);
        return (
          <View key={week[0]} style={styles.row}>
            <View style={styles.phaseCol}>
              <View style={[styles.phaseBar, { backgroundColor: ph ? PHASES[ph].color : 'transparent' }]} />
            </View>
            {week.map((d) => {
              const list = (byDate.get(d) ?? []).filter((s) => s.status !== 'missed');
              const out = fromISO(d).getMonth() !== month;
              const isToday = d === today;
              const rest = !list.length && d >= today && horizon && d <= horizon;
              return (
                <Pressable
                  key={d}
                  onPress={() => onOpenDay(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayOfMonth(d)}, ${list.length ? `${list.length} séance${list.length > 1 ? 's' : ''}` : 'rien'}`}
                  style={[styles.cell, out && { opacity: 0.35 }]}
                >
                  <View style={[styles.num, isToday && { backgroundColor: COLORS.accent }]}>
                    <Text style={{ color: isToday ? COLORS.onAccent : COLORS.text, fontWeight: '800', fontSize: 14 }}>{dayOfMonth(d)}</Text>
                  </View>
                  <View style={styles.dots}>
                    {list.slice(0, 4).map((s) => (
                      <View
                        key={s.id}
                        style={[
                          styles.dot,
                          s.status === 'done'
                            ? { backgroundColor: sportInfo(s.sport).color }
                            : { borderWidth: 1.5, borderColor: sportInfo(s.sport).color },
                        ]}
                      />
                    ))}
                    {rest ? <Text style={styles.rest}>repos</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
      })}

      <View style={styles.legend}>
        {phases.map((p) => (
          <View key={p} style={styles.legendItem}>
            <View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: PHASES[p].color }} />
            <Text style={styles.legendText}>{PHASES[p].label}</Text>
          </View>
        ))}
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.muted }]} />
          <Text style={styles.legendText}>fait</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { borderWidth: 1.5, borderColor: COLORS.muted }]} />
          <Text style={styles.legendText}>prévu</Text>
        </View>
      </View>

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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  phaseCol: { width: 6, alignItems: 'center' },
  phaseBar: { width: 4, flex: 1, borderRadius: 2 },
  head: { flex: 1, textAlign: 'center', color: COLORS.muted, fontWeight: '700', fontSize: 12, paddingVertical: 4 },
  cell: { flex: 1, minHeight: 64, backgroundColor: COLORS.card, borderRadius: 10, alignItems: 'center', paddingTop: 6, gap: 6 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  rest: { color: COLORS.faint, fontSize: 9 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8, marginBottom: 12, paddingHorizontal: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { color: COLORS.muted, fontSize: 12 },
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
