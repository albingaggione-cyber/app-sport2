import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { heroOf, toValidate } from '../../components/calendar/bits';
import { DayView } from '../../components/calendar/DayView';
import { MonthView } from '../../components/calendar/MonthView';
import { Summary, WeekList, WeekListHandle } from '../../components/calendar/WeekList';
import { WeekStrip } from '../../components/calendar/WeekStrip';
import { FondSeance, fondDuSport } from '../../components/Decor';
import { SideMenu } from '../../components/SideMenu';
import { GUTTER, Timeline } from '../../components/Timeline';
import { Big, Button, COLORS, FONT_TITLE, Icon, Muted, Segmented } from '../../components/ui';
import { volumeOf } from '../../lib/calendarStats';
import { addDays, addMonths, dayOfMonth, daysBetween, formatLong, formatShort, fromISO, monthName, shortDayName, todayISO, weekDays, weekNumber } from '../../lib/dates';
import { pendingCheck } from '../../lib/points';
import { currentBlock, seasonSummary } from '../../lib/season';
import { sortSessions, useStore } from '../../lib/store';
import { Session } from '../../lib/types';

type Mode = 'day' | 'week' | 'month';

export default function CalendarScreen() {
  const { data, update } = useStore();
  const today = todayISO();
  const [mode, setMode] = useState<Mode>('week');
  const [cursor, setCursor] = useState(today);
  const [menuOpen, setMenuOpen] = useState(false);
  const view = data.calendarView ?? 'list';
  const setView = (v: 'list' | 'grid') => update((d) => ({ ...d, calendarView: v }));
  const list = useRef<WeekListHandle>(null);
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
      const l = map.get(s.date) ?? [];
      l.push(s);
      map.set(s.date, l);
    }
    return map;
  }, [data.sessions]);
  const acts = useMemo(() => new Map(data.activities.map((a) => [a.id, a])), [data.activities]);

  const nextGoal = useMemo(
    () => [...data.goals].filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0],
    [data.goals, today],
  );
  const block = currentBlock(data.season, today);

  // La photo du sport suit la liste quand on défile
  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }), [scrollY]);
  const [listTop, setListTop] = useState(190);
  const page = `${mode}${view}${mode === 'day' ? cursor : weekDays(cursor)[0]}`;
  useEffect(() => scrollY.setValue(0), [page, scrollY]);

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

  const week = weekDays(cursor);
  const weekSessions = week.flatMap((d) => byDate.get(d) ?? []);
  const volume = volumeOf(weekSessions, acts);
  const sameMonth = fromISO(week[0]).getMonth() === fromISO(week[6]).getMonth();
  const subtitle =
    mode === 'month'
      ? `${fromISO(cursor).getFullYear()}${block && cursor.slice(0, 7) === today.slice(0, 7) ? ` · ${seasonSummary(data.season, today)}` : ''}`
      : mode === 'day'
        ? cap(formatLong(cursor).replace(/ \d{4}$/, ''))
        : `Sem. ${weekNumber(cursor)} · du ${sameMonth ? dayOfMonth(week[0]) : formatShort(week[0])} au ${sameMonth ? dayOfMonth(week[6]) : formatShort(week[6])}`;
  const isNow = mode === 'month' ? cursor.slice(0, 7) === today.slice(0, 7) : mode === 'week' ? week.includes(today) : cursor === today;

  const openDay = (iso: string) => {
    setCursor(iso);
    setMode('day');
  };

  // Séances à valider hors de la semaine affichée (celles de la semaine sont marquées dans la liste)
  const toCheckElsewhere = pendingCheck(data.sessions, today).filter((s) => !week.includes(s.date)).length;
  const alert = toCheckElsewhere ? (
    <Pressable onPress={() => router.push('/forme')} style={styles.link} accessibilityRole="button">
      <Text style={{ color: COLORS.accentText, fontSize: 16, fontWeight: '700', flex: 1 }}>
        {toCheckElsewhere} séance{toCheckElsewhere > 1 ? 's' : ''} passée{toCheckElsewhere > 1 ? 's' : ''} à valider
      </Text>
      <Icon name="chevronRight" size={18} color={COLORS.muted} />
    </Pressable>
  ) : null;
  const foot =
    nextGoal || data.season ? (
      <Pressable onPress={() => router.push('/saison')} style={styles.link} accessibilityRole="button">
        {nextGoal ? <Big size={30} style={{ color: COLORS.accentText }}>{`J-${daysBetween(today, nextGoal.date)}`}</Big> : null}
        <View style={{ flex: 1 }}>
          {nextGoal ? (
            <Text style={{ fontWeight: '700', color: COLORS.text, fontSize: 16 }} numberOfLines={1}>
              {nextGoal.name}
            </Text>
          ) : null}
          <Text style={{ color: COLORS.muted, fontSize: 14 }} numberOfLines={1}>
            {seasonSummary(data.season, today)}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={COLORS.muted} />
      </Pressable>
    ) : null;

  const highlight = focus && focus.day === cursor ? focus.ids : undefined;
  const dayList = byDate.get(mode === 'day' ? cursor : today) ?? [];
  const hero = dayList.find((s) => mode === 'day' && highlight?.has(s.id)) ?? heroOf(dayList);
  const showPhoto = mode === 'day' || (mode === 'week' && view === 'list');
  const photo = hero && (mode === 'day' || week.includes(today)) ? fondDuSport(hero.sport) : null;
  const addDate = mode === 'day' ? cursor : week.includes(today) || mode === 'month' ? today : week[0];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      {showPhoto ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateY: Animated.multiply(scrollY, -1) }, { translateX: tx }] }]}>
          <FondSeance source={photo} top={listTop} dim={hero?.sport === 'strength' ? 0.42 : 0} />
        </Animated.View>
      ) : null}
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={() => setMenuOpen(true)} hitSlop={6} accessibilityLabel="Ouvrir le menu" style={styles.menuBtn}>
          <Icon name="menu" color={COLORS.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.h1} numberOfLines={1}>
            {monthName(cursor)}
          </Text>
          <Text numberOfLines={1} style={{ color: COLORS.textSoft, fontSize: 14 }}>
            {subtitle}
          </Text>
        </View>
        {!isNow ? (
          <Pressable onPress={() => setCursor(today)} accessibilityRole="button" style={styles.todayBtn}>
            <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 13 }}>Aujourd'hui</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ajouter une séance"
          onPress={() => router.push({ pathname: '/session/edit', params: { date: addDate } })}
          style={({ pressed }) => [styles.add, pressed && { opacity: 0.8 }]}
        >
          <Icon name="plus" color={COLORS.onAccent} size={24} stroke={2.5} />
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
        {mode === 'week' ? (
          <View style={styles.toggle}>
            {(['list', 'grid'] as const).map((v) => (
              <Pressable
                key={v}
                onPress={() => setView(v)}
                accessibilityRole="button"
                accessibilityLabel={v === 'list' ? 'Semaine en liste' : 'Semaine en grille'}
                accessibilityState={{ selected: view === v }}
                style={[styles.toggleBtn, view === v && { backgroundColor: COLORS.cardAlt }]}
              >
                <Icon name={v === 'list' ? 'list' : 'columns'} size={19} color={view === v ? COLORS.text : COLORS.muted} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      <Animated.View style={{ flex: 1, transform: [{ translateX: tx }] }} onLayout={(e) => setListTop(e.nativeEvent.layout.y + STRIP_H)} {...pan.panHandlers}>
        {mode === 'month' ? (
          <MonthView cursor={cursor} today={today} byDate={byDate} sessions={data.sessions} acts={acts} season={data.season} onOpenDay={openDay} />
        ) : mode === 'day' ? (
          <>
            <WeekStrip days={week} today={today} byDate={byDate} selected={cursor} onPress={setCursor} />
            <DayView
              key={page}
              day={cursor}
              today={today}
              list={byDate.get(cursor) ?? []}
              acts={acts}
              data={data}
              highlight={highlight}
              onScroll={onScroll}
            />
          </>
        ) : view === 'list' ? (
          <>
            <WeekStrip days={week} today={today} byDate={byDate} selected={today} onPress={(d) => list.current?.scrollToDay(d)} />
            <WeekList
              key={page}
              ref={list}
              days={week}
              today={today}
              byDate={byDate}
              acts={acts}
              data={data}
              volume={volume}
              alert={alert}
              foot={foot}
              empty={data.sessions.length ? undefined : <EmptyCalendar epeak={!!data.sync.epeakLastSync} />}
              highlight={focus?.ids}
              onOpenDay={openDay}
              onScroll={onScroll}
            />
          </>
        ) : (
          <>
            <Summary volume={volume} inline />
            <View style={styles.gridHead}>
              {week.map((d) => {
                const isToday = d === today;
                const pending = (byDate.get(d) ?? []).some((s) => toValidate(s, today));
                return (
                  <Pressable accessibilityRole="button" key={d} onPress={() => openDay(d)} style={[styles.gridDay, isToday && styles.gridToday]} accessibilityLabel={`Ouvrir le ${dayOfMonth(d)}`}>
                    <Text style={[styles.dayLetter, isToday && { color: COLORS.accentText }]}>{shortDayName(d)}</Text>
                    <View style={[styles.dayNum, isToday && { backgroundColor: COLORS.accent }]}>
                      <Text style={[styles.dayNumText, isToday && { color: COLORS.onAccent }]}>{dayOfMonth(d)}</Text>
                    </View>
                    {pending ? <View style={styles.pendingDot} /> : null}
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Timeline days={week} byDate={byDate} highlight={focus && week.includes(focus.day) ? focus.ids : undefined} />
            </View>
          </>
        )}
      </Animated.View>

      <SideMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </SafeAreaView>
  );
}

/** Aucune séance nulle part : deux façons de commencer, plutôt que 7 jours de « Repos » */
function EmptyCalendar({ epeak }: { epeak: boolean }) {
  return (
    <View style={{ paddingTop: 24, paddingBottom: 24 }}>
      <Big size={52}>Ta semaine commence ici</Big>
      <Muted style={{ fontSize: 16, lineHeight: 23, marginTop: 10, marginBottom: 12 }}>
        {epeak
          ? 'Coche tes séances du club sur Epeak, elles arrivent ici. Le coach complète autour.'
          : 'Branche Epeak pour voir tes séances du club, puis le coach complète autour.'}
      </Muted>
      {epeak ? null : <Button label="Brancher Epeak" onPress={() => router.push('/reglages/epeak')} />}
      <Button
        label="Demander ma semaine au coach"
        variant={epeak ? 'primary' : 'secondary'}
        onPress={() =>
          router.push({ pathname: '/coach', params: { prefill: 'Planifie mes séances de la semaine, autour du club.', t: String(Date.now()) } })
        }
      />
    </View>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Hauteur de la bande des 7 jours, pour caler la photo sous le titre */
const STRIP_H = 74;

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8, paddingRight: 14, gap: 6 },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  h1: { fontSize: 30, lineHeight: 31, paddingRight: 3, color: COLORS.text, ...FONT_TITLE },
  todayBtn: { backgroundColor: COLORS.cardAlt, borderRadius: 22, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  add: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  modeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 10 },
  toggle: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 14, padding: 3 },
  toggleBtn: { width: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.line },
  gridHead: { flexDirection: 'row', paddingLeft: GUTTER, paddingRight: 8, paddingBottom: 4 },
  gridDay: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  gridToday: { backgroundColor: 'rgba(255,255,255,0.045)' },
  dayLetter: { fontSize: 12, color: COLORS.muted, fontWeight: '600' },
  dayNum: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayNumText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  pendingDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.warning },
});
