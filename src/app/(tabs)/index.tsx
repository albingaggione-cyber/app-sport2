import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SessionCard } from '../../components/SessionCard';
import { Button, COLORS, Muted, Segmented } from '../../components/ui';
import {
  WEEK_HEADER,
  addDays,
  addMonths,
  dayOfMonth,
  daysBetween,
  formatLong,
  formatShort,
  fromISO,
  monthGrid,
  monthTitle,
  shortDayName,
  startOfWeek,
  todayISO,
  weekDays,
} from '../../lib/dates';
import { pendingCheck } from '../../lib/points';
import { sportInfo } from '../../lib/sports';
import { sortSessions, useStore } from '../../lib/store';
import { Session } from '../../lib/types';

type View3 = 'day' | 'week' | 'month';

export default function CalendarScreen() {
  const { data } = useStore();
  const today = todayISO();
  const [mode, setMode] = useState<View3>('week');
  const [cursor, setCursor] = useState(today);

  const byDate = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const s of sortSessions(data.sessions)) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [data.sessions]);

  const nextGoal = useMemo(
    () => [...data.goals].filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0],
    [data.goals, today],
  );
  const toCheck = pendingCheck(data.sessions, today).length;

  const step = (dir: number) => {
    if (mode === 'day') setCursor(addDays(cursor, dir));
    else if (mode === 'week') setCursor(addDays(cursor, 7 * dir));
    else setCursor(addMonths(cursor, dir));
  };

  const header =
    mode === 'day'
      ? formatLong(cursor)
      : mode === 'week'
        ? `Semaine du ${formatShort(startOfWeek(cursor))}`
        : monthTitle(cursor);

  const openDay = (iso: string) => {
    setCursor(iso);
    setMode('day');
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
        {nextGoal ? (
          <View style={styles.goalBanner}>
            <Text style={styles.goalText}>
              🎯 {nextGoal.name} dans {daysBetween(today, nextGoal.date)} jours
            </Text>
          </View>
        ) : null}
        {toCheck > 0 ? (
          <Pressable onPress={() => router.push('/suivi')} style={styles.checkBanner}>
            <Text style={{ color: '#8A5300', fontWeight: '600' }}>
              {toCheck} séance{toCheck > 1 ? 's' : ''} passée{toCheck > 1 ? 's' : ''} à valider (faite ou manquée) →
            </Text>
          </Pressable>
        ) : null}

        <Segmented
          options={[
            { key: 'day', label: 'Jour' },
            { key: 'week', label: 'Semaine' },
            { key: 'month', label: 'Mois' },
          ]}
          value={mode}
          onChange={setMode}
        />

        <View style={styles.nav}>
          <Pressable onPress={() => step(-1)} hitSlop={12}>
            <Text style={styles.arrow}>‹</Text>
          </Pressable>
          <Pressable onPress={() => setCursor(today)}>
            <Text style={styles.navTitle}>{header}</Text>
            {cursor !== today ? <Muted style={{ textAlign: 'center', fontSize: 12 }}>Revenir à aujourd'hui</Muted> : null}
          </Pressable>
          <Pressable onPress={() => step(1)} hitSlop={12}>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
        </View>

        {mode === 'day' ? <DayView sessions={byDate.get(cursor) ?? []} /> : null}
        {mode === 'week' ? <WeekView cursor={cursor} today={today} byDate={byDate} onOpenDay={openDay} /> : null}
        {mode === 'month' ? <MonthView cursor={cursor} today={today} byDate={byDate} onOpenDay={openDay} /> : null}
      </ScrollView>

      <Pressable
        style={styles.fab}
        onPress={() => router.push({ pathname: '/session/edit', params: { date: mode === 'month' ? today : cursor } })}
      >
        <Text style={{ color: '#fff', fontSize: 30, lineHeight: 32 }}>+</Text>
      </Pressable>
    </View>
  );
}

function DayView({ sessions }: { sessions: Session[] }) {
  if (!sessions.length) {
    return <Muted style={{ textAlign: 'center', marginTop: 24 }}>Repos 😴 (aucune séance ce jour-là)</Muted>;
  }
  return (
    <View style={{ marginTop: 8 }}>
      {sessions.map((s) => (
        <SessionCard key={s.id} session={s} showDescription />
      ))}
    </View>
  );
}

function WeekView({
  cursor,
  today,
  byDate,
  onOpenDay,
}: {
  cursor: string;
  today: string;
  byDate: Map<string, Session[]>;
  onOpenDay: (iso: string) => void;
}) {
  const days = weekDays(cursor);
  const totalMin = days.reduce((sum, d) => sum + (byDate.get(d) ?? []).reduce((a, s) => a + (s.durationMin || 0), 0), 0);
  return (
    <View style={{ marginTop: 4 }}>
      <Muted style={{ marginBottom: 8 }}>Volume prévu : {Math.round((totalMin / 60) * 10) / 10} h</Muted>
      {days.map((d) => {
        const list = byDate.get(d) ?? [];
        return (
          <View key={d} style={{ marginBottom: 6 }}>
            <Pressable onPress={() => onOpenDay(d)}>
              <Text style={[styles.dayLabel, d === today && { color: COLORS.primary }]}>
                {shortDayName(d)} {dayOfMonth(d)} {d === today ? '· aujourd’hui' : ''}
              </Text>
            </Pressable>
            {list.length ? list.map((s) => <SessionCard key={s.id} session={s} />) : <Muted style={{ marginBottom: 6 }}>—</Muted>}
          </View>
        );
      })}
    </View>
  );
}

function MonthView({
  cursor,
  today,
  byDate,
  onOpenDay,
}: {
  cursor: string;
  today: string;
  byDate: Map<string, Session[]>;
  onOpenDay: (iso: string) => void;
}) {
  const month = fromISO(cursor).getMonth();
  return (
    <View style={{ marginTop: 4 }}>
      <View style={styles.monthRow}>
        {WEEK_HEADER.map((h, i) => (
          <Text key={i} style={[styles.monthCell, styles.monthHead]}>
            {h}
          </Text>
        ))}
      </View>
      {monthGrid(cursor).map((week) => (
        <View key={week[0]} style={styles.monthRow}>
          {week.map((d) => {
            const list = byDate.get(d) ?? [];
            const inMonth = fromISO(d).getMonth() === month;
            return (
              <Pressable key={d} onPress={() => onOpenDay(d)} style={[styles.monthCell, styles.monthDay, d === today && styles.todayCell]}>
                <Text style={{ color: inMonth ? COLORS.text : '#C0C4CC', fontWeight: d === today ? '800' : '500' }}>{dayOfMonth(d)}</Text>
                <View style={styles.dots}>
                  {list.slice(0, 4).map((s) => (
                    <View
                      key={s.id}
                      style={[
                        styles.dot,
                        { backgroundColor: sportInfo(s.sport).color, opacity: s.status === 'missed' ? 0.3 : 1 },
                        s.source === 'club' && styles.dotClub,
                      ]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      <Muted style={{ marginTop: 8, fontSize: 12 }}>Touchez un jour pour voir le détail. Point carré = séance club.</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
        {['swim', 'bike', 'run', 'strength'].map((k) => {
          const info = sportInfo(k as Session['sport']);
          return (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 12 }}>
              <View style={[styles.dot, { backgroundColor: info.color }]} />
              <Muted style={{ fontSize: 12 }}> {info.label}</Muted>
            </View>
          );
        })}
      </View>
      <Button label="Voir la semaine en cours" variant="ghost" onPress={() => onOpenDay(startOfWeek(today))} />
    </View>
  );
}

const styles = StyleSheet.create({
  goalBanner: { backgroundColor: COLORS.primarySoft, padding: 12, borderRadius: 12, marginBottom: 10 },
  goalText: { color: COLORS.primary, fontWeight: '700' },
  checkBanner: { backgroundColor: '#FFF4E0', padding: 12, borderRadius: 12, marginBottom: 10 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12 },
  arrow: { fontSize: 34, color: COLORS.primary, paddingHorizontal: 12 },
  navTitle: { fontSize: 17, fontWeight: '700', color: COLORS.text, textAlign: 'center' },
  dayLabel: { fontWeight: '700', color: COLORS.muted, marginBottom: 4, textTransform: 'capitalize' },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  monthRow: { flexDirection: 'row' },
  monthCell: { flex: 1, alignItems: 'center' },
  monthHead: { color: COLORS.muted, fontWeight: '700', paddingVertical: 6, textAlign: 'center' },
  monthDay: { paddingVertical: 8, minHeight: 52, borderRadius: 10 },
  todayCell: { backgroundColor: COLORS.primarySoft },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 4, maxWidth: 30 },
  dot: { width: 7, height: 7, borderRadius: 4, margin: 1 },
  dotClub: { borderRadius: 1 },
});
