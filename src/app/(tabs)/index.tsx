import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SideMenu } from '../../components/SideMenu';
import { GUTTER, Timeline } from '../../components/Timeline';
import { COLORS, Icon, Muted, Segmented, FONT_TITLE } from '../../components/ui';
import {
  WEEK_HEADER,
  addDays,
  addMonths,
  dayOfMonth,
  daysBetween,
  formatLong,
  fromISO,
  monthGrid,
  monthName,
  shortDayName,
  todayISO,
  weekDays,
  weekNumber,
} from '../../lib/dates';
import { pendingCheck } from '../../lib/points';
import { currentBlock, PHASES, seasonSummary } from '../../lib/season';
import { sportInfo } from '../../lib/sports';
import { sortSessions, useStore } from '../../lib/store';
import { Session } from '../../lib/types';

type Mode = 'day' | 'week' | 'month';

export default function CalendarScreen() {
  const { data } = useStore();
  const today = todayISO();
  const [mode, setMode] = useState<Mode>('week');
  const [cursor, setCursor] = useState(today);
  const [menuOpen, setMenuOpen] = useState(false);
  // Séances mises en avant (ouverture depuis la notif du soir), jusqu'à ce qu'on change de jour
  const [focus, setFocus] = useState<{ day: string; ids: Set<string> } | null>(null);
  const params = useLocalSearchParams<{ day?: string; focus?: string; t?: string }>();

  useEffect(() => {
    if (!params.day || !/^\d{4}-\d{2}-\d{2}$/.test(params.day)) return;
    setCursor(params.day);
    setMode('day');
    setFocus({ day: params.day, ids: new Set((params.focus ?? '').split(',').filter(Boolean)) });
  }, [params.day, params.focus, params.t]);
  useEffect(() => {
    if (focus && cursor !== focus.day) setFocus(null);
  }, [cursor, focus]);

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
  // Où on en est dans le plan de saison (bandeau en haut, ouvre la vue Saison)
  const block = currentBlock(data.season, today);
  const seasonLine = seasonSummary(data.season, today);

  const step = (dir: number) => {
    if (mode === 'day') setCursor(addDays(cursor, dir));
    else if (mode === 'week') setCursor(addDays(cursor, 7 * dir));
    else setCursor(addMonths(cursor, dir));
  };

  // Glisser à gauche / à droite pour passer au jour (ou à la semaine, au mois) suivant
  const { width: screenW } = useWindowDimensions();
  const tx = useRef(new Animated.Value(0)).current;
  const stepRef = useRef(step);
  stepRef.current = step;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) => tx.setValue(g.dx * 0.8),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          const dir = g.dx < -60 || g.vx < -0.5 ? 1 : g.dx > 60 || g.vx > 0.5 ? -1 : 0;
          if (!dir) {
            Animated.spring(tx, { toValue: 0, useNativeDriver: true }).start();
            return;
          }
          Animated.timing(tx, { toValue: -dir * screenW, duration: 140, useNativeDriver: true }).start(() => {
            stepRef.current(dir);
            tx.setValue(dir * screenW * 0.6);
            Animated.timing(tx, { toValue: 0, duration: 160, useNativeDriver: true }).start();
          });
        },
        onPanResponderTerminate: () => Animated.spring(tx, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [tx, screenW],
  );

  const days = mode === 'day' ? [cursor] : weekDays(cursor);
  const plannedMin = days.reduce((sum, d) => sum + (byDate.get(d) ?? []).reduce((a, s) => a + (s.durationMin || 0), 0), 0);
  const subtitle =
    mode === 'month'
      ? `${fromISO(cursor).getFullYear()}`
      : mode === 'day'
        ? formatLong(cursor).replace(/ \d{4}$/, '')
        : `Sem. ${weekNumber(cursor)} · ${String(Math.round((plannedMin / 60) * 10) / 10).replace('.', ',')} h`;

  const openDay = (iso: string) => {
    setCursor(iso);
    setMode('day');
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={styles.header}>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={6} accessibilityLabel="Ouvrir le menu" style={styles.menuBtn}>
          <Icon name="menu" color={COLORS.text} />
        </Pressable>
        <Pressable onPress={() => setCursor(today)} hitSlop={8} style={{ flex: 1 }} accessibilityLabel="Revenir à aujourd'hui">
          <Text style={styles.h1} numberOfLines={1}>
            {monthName(cursor)}
          </Text>
          <Muted numberOfLines={1} style={{ fontSize: 12 }}>
            {subtitle}
          </Muted>
        </Pressable>
        <Pressable onPress={() => step(-1)} hitSlop={6} accessibilityLabel="Précédent" style={styles.navBtn}>
          <Icon name="chevronLeft" color={COLORS.textSoft} />
        </Pressable>
        <Pressable onPress={() => step(1)} hitSlop={6} accessibilityLabel="Suivant" style={styles.navBtn}>
          <Icon name="chevronRight" color={COLORS.textSoft} />
        </Pressable>
      </View>
      <View style={styles.modeRow}>
        <Segmented
          stretch
          options={[
            { key: 'day', label: 'Jour' },
            { key: 'week', label: 'Semaine' },
            { key: 'month', label: 'Mois' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>

      {nextGoal || data.season || toCheck ? (
        <View style={{ paddingHorizontal: 16, gap: 6, marginBottom: 8 }}>
          {nextGoal || data.season ? (
            <Pressable onPress={() => router.push('/saison')} style={styles.banner}>
              <View style={[styles.dot, block ? { backgroundColor: PHASES[block.phase].color } : null]} />
              <Text style={styles.bannerText} numberOfLines={2}>
                {nextGoal ? (
                  <Text style={{ fontWeight: '800', color: COLORS.text }}>
                    {nextGoal.name} J-{daysBetween(today, nextGoal.date)}
                  </Text>
                ) : null}
                {nextGoal ? ' · ' : ''}
                {seasonLine}
              </Text>
              <Icon name="chevronRight" size={16} color={COLORS.muted} />
            </Pressable>
          ) : null}
          {toCheck ? (
            <Pressable onPress={() => router.push('/forme')} style={[styles.banner, { backgroundColor: '#3B2C40' }]}>
              <Text style={[styles.bannerText, { color: COLORS.warning }]}>
                {toCheck} séance{toCheck > 1 ? 's' : ''} passée{toCheck > 1 ? 's' : ''} à valider
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Animated.View style={{ flex: 1, transform: [{ translateX: tx }] }} {...pan.panHandlers}>
        {mode !== 'month' ? (
          <View style={styles.nav}>
            {days.map((d) => {
              const isToday = d === today;
              const count = (byDate.get(d) ?? []).length;
              return (
                <Pressable key={d} onPress={() => openDay(d)} style={styles.dayHead}>
                  <Text style={[styles.dayLetter, isToday && { color: COLORS.accentText }]}>{shortDayName(d)}</Text>
                  <View style={[styles.dayNum, isToday && { backgroundColor: COLORS.accent }]}>
                    <Text style={[styles.dayNumText, isToday && { color: COLORS.onAccent }]}>{dayOfMonth(d)}</Text>
                  </View>
                  {mode === 'day' ? (
                    <Muted style={{ fontSize: 11 }}>{count ? `${count} séance${count > 1 ? 's' : ''}` : 'repos'}</Muted>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {mode === 'month' ? (
          <MonthView cursor={cursor} today={today} byDate={byDate} onOpenDay={openDay} />
        ) : (
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Timeline
              days={days}
              byDate={byDate}
              detailed={mode === 'day'}
              highlight={focus && days.includes(focus.day) ? focus.ids : undefined}
            />
          </View>
        )}
      </Animated.View>

      <Pressable
        style={styles.fab}
        accessibilityLabel="Ajouter une séance"
        onPress={() =>
          router.push({ pathname: '/session/edit', params: { date: mode === 'month' ? today : mode === 'day' ? cursor : today } })
        }
      >
        <Icon name="plus" color={COLORS.onAccent} size={26} stroke={2.5} />
      </Pressable>
      <SideMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </SafeAreaView>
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
    <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 100 }}>
      <View style={styles.monthRow}>
        {WEEK_HEADER.map((h, i) => (
          <Text key={i} style={styles.monthHead}>
            {h}
          </Text>
        ))}
      </View>
      {monthGrid(cursor).map((week) => (
        <View key={week[0]} style={styles.monthRow}>
          {week.map((d) => {
            const list = byDate.get(d) ?? [];
            const inMonth = fromISO(d).getMonth() === month;
            const isToday = d === today;
            return (
              <Pressable key={d} onPress={() => onOpenDay(d)} style={[styles.monthCell, isToday && styles.todayCell]}>
                <Text
                  style={{
                    color: isToday ? COLORS.accentText : inMonth ? COLORS.text : '#4A5585',
                    fontWeight: isToday ? '800' : '600',
                    fontSize: 13,
                  }}
                >
                  {dayOfMonth(d)}
                </Text>
                <View style={{ gap: 2, marginTop: 4, width: '100%' }}>
                  {list.slice(0, 3).map((s) => {
                    const c = sportInfo(s.sport).color;
                    return (
                      <View
                        key={s.id}
                        style={{
                          height: 13,
                          borderRadius: 3,
                          backgroundColor: s.status === 'done' ? c : s.status === 'missed' ? '#2E3866' : c + '33',
                          paddingHorizontal: 2,
                          justifyContent: 'center',
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 8.5,
                            fontWeight: '700',
                            color: s.status === 'done' ? COLORS.onAccent : s.status === 'missed' ? COLORS.muted : c,
                          }}
                        >
                          {sportInfo(s.sport).short}
                        </Text>
                      </View>
                    );
                  })}
                  {list.length > 3 ? <Text style={{ fontSize: 9, color: COLORS.muted }}>+{list.length - 3}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12, paddingHorizontal: 4 }}>
        {(['swim', 'bike', 'run', 'strength'] as const).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: sportInfo(k).color }} />
            <Muted style={{ fontSize: 12 }}>{sportInfo(k).label}</Muted>
          </View>
        ))}
      </View>
      <Muted style={{ marginTop: 8, fontSize: 12, paddingHorizontal: 4 }}>Plein = faite · clair = prévue · gris = manquée</Muted>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 6, gap: 4 },
  modeRow: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 10 },
  h1: { fontSize: 30, lineHeight: 32, color: COLORS.text, ...FONT_TITLE },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
  bannerText: { color: COLORS.textSoft, fontSize: 13, flex: 1, fontWeight: '600' },
  nav: { flexDirection: 'row', paddingLeft: GUTTER, paddingRight: 8, paddingBottom: 6 },
  navBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  menuBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 2 },
  dayHead: { flex: 1, alignItems: 'center', gap: 3 },
  dayLetter: { fontSize: 11, color: COLORS.muted, fontWeight: '600' },
  dayNum: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayNumText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  monthRow: { flexDirection: 'row' },
  monthHead: { flex: 1, textAlign: 'center', color: COLORS.muted, fontWeight: '700', paddingVertical: 6, fontSize: 12 },
  monthCell: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 6,
    paddingHorizontal: 2,
    minHeight: 74,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  todayCell: { backgroundColor: '#3A2B3B', borderRadius: 8 },
});
