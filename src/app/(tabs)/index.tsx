import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { heroOf, toValidate } from '../../components/calendar/bits';
import { DayView } from '../../components/calendar/DayView';
import { MonthView } from '../../components/calendar/MonthView';
import { Summary, WeekList } from '../../components/calendar/WeekList';
import { Vignettes } from '../../components/calendar/Vignettes';
import { Halo, SPORT_PHOTOS } from '../../components/Decor';
import { Glider, leave, lessMotion, settle, Tap, useBoxes } from '../../components/motion';
import { SideMenu } from '../../components/SideMenu';
import { GUTTER, Timeline } from '../../components/Timeline';
import { Big, Button, COLORS, FONT_TITLE, Icon, Muted } from '../../components/ui';
import { volumeOf } from '../../lib/calendarStats';
import { addDays, addMonths, dayOfMonth, daysBetween, formatLong, formatShort, fromISO, monthName, shortDayName, todayISO, weekDays, weekNumber } from '../../lib/dates';
import { pendingCheck } from '../../lib/points';
import { currentBlock, seasonSummary } from '../../lib/season';
import { sortSessions, useStore } from '../../lib/store';
import { Session } from '../../lib/types';

type Mode = 'day' | 'week' | 'month';
const MODES: { key: Mode; label: string }[] = [
  { key: 'day', label: 'Jour' },
  { key: 'week', label: 'Semaine' },
  { key: 'month', label: 'Mois' },
];

export default function CalendarScreen() {
  const { data, update } = useStore();
  const today = todayISO();
  const [mode, setMode] = useState<Mode>('day');
  const [cursor, setCursor] = useState(today);
  const [menuOpen, setMenuOpen] = useState(false);
  const view = data.calendarView ?? 'list';
  const setView = (v: 'list' | 'grid') => update((d) => ({ ...d, calendarView: v }));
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
  // La page revient à sa place en dépassant un peu
  const back = () => settle(tx, 0).start();
  // Toucher un autre jour : il est là tout de suite, et se pose
  const goTo = (day: string) => {
    if (day === cursor) return;
    setCursor(day);
    if (lessMotion()) return;
    tx.setValue(day > cursor ? 40 : -40);
    back();
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) => tx.setValue(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          const dir = g.dx < -60 || g.vx < -0.5 ? 1 : g.dx > 60 || g.vx > 0.5 ? -1 : 0;
          if (!dir) return back();
          leave(tx, -dir * screenW, 120).start(() => {
            stepRef.current(dir);
            tx.setValue(lessMotion() ? 0 : dir * screenW * 0.4);
            back();
          });
        },
        onPanResponderTerminate: back,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tx, screenW],
  );
  const across = (at: number, mid: number) => tx.interpolate({ inputRange: [-screenW, 0, screenW], outputRange: [at, mid, at] });
  const { boxes, measure } = useBoxes();

  const week = weekDays(cursor);
  const weekSessions = week.flatMap((d) => byDate.get(d) ?? []);
  const volume = volumeOf(weekSessions, acts);
  const sameMonth = fromISO(week[0]).getMonth() === fromISO(week[6]).getMonth();
  const subtitle =
    mode === 'month'
      ? `${monthName(cursor)} ${fromISO(cursor).getFullYear()}${block && cursor.slice(0, 7) === today.slice(0, 7) ? ` · ${seasonSummary(data.season, today)}` : ''}`
      : mode === 'day'
        ? cap(formatLong(cursor).replace(/ \d{4}$/, ''))
        : `${sameMonth ? dayOfMonth(week[0]) : formatShort(week[0])} au ${formatShort(week[6])} · sem. ${weekNumber(cursor)}`;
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
  const dayList = byDate.get(cursor) ?? [];
  const hero = dayList.find((s) => highlight?.has(s.id)) ?? heroOf(dayList);
  const addDate = mode === 'day' ? cursor : week.includes(today) || mode === 'month' ? today : week[0];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      {/* La photo glisse moins vite que le texte et s'efface : elle est derrière */}
      {mode === 'day' ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: across(0, 1), transform: [{ translateY: Animated.multiply(scrollY, -1) }, { translateX: Animated.multiply(tx, 0.5) }] }]}>
          {hero ? (
            <Image source={SPORT_PHOTOS[hero.sport].affiche} style={{ width: screenW, height: (screenW * 700) / 390 }} accessibilityIgnoresInvertColors />
          ) : (
            <Halo top={120} />
          )}
        </Animated.View>
      ) : null}
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={() => setMenuOpen(true)} hitSlop={6} accessibilityLabel="Ouvrir le menu" style={styles.menuBtn}>
          <Icon name="menu" color={COLORS.text} />
        </Pressable>
        <View style={styles.modes} accessibilityRole="tablist">
          {MODES.map((m) => (
            <Pressable key={m.key} onPress={() => setMode(m.key)} accessibilityRole="tab" accessibilityState={{ selected: mode === m.key }} hitSlop={{ left: 10, right: 10 }} onLayout={measure(m.key)} style={styles.mode}>
              <Text maxFontSizeMultiplier={1.15} style={[styles.modeText, mode === m.key && { color: COLORS.text }]}>
                {m.label}
              </Text>
            </Pressable>
          ))}
          <Glider box={boxes[mode]} style={styles.modeBar} skew="-12deg" />
        </View>
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Ajouter une séance"
          onPress={() => router.push({ pathname: '/session/edit', params: { date: addDate } })}
          style={styles.add}
        >
          <Icon name="plus" color={COLORS.onAccent} size={24} stroke={2.5} />
        </Tap>
      </View>
      <View style={styles.sub}>
        <Text numberOfLines={1} style={{ color: COLORS.text, fontSize: 15, fontWeight: '700', flex: 1 }}>
          {subtitle}
        </Text>
        {isNow ? null : (
          <Pressable onPress={() => goTo(today)} accessibilityRole="button" hitSlop={6} style={styles.subBtn}>
            <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 14 }}>Aujourd'hui</Text>
          </Pressable>
        )}
        {mode === 'week' ? (
          <Pressable onPress={() => setView(view === 'list' ? 'grid' : 'list')} accessibilityRole="button" hitSlop={6} style={styles.subBtn}>
            <Icon name={view === 'list' ? 'columns' : 'list'} size={16} />
            <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 14 }}>{view === 'list' ? 'Heures' : 'Photos'}</Text>
          </Pressable>
        ) : null}
      </View>
      <Animated.View style={{ flex: 1, transform: [{ translateX: tx }, { translateY: across(16, 0) }] }} {...pan.panHandlers}>
        {!data.sessions.length && mode === 'day' ? (
          <View style={{ paddingHorizontal: 20 }}>
            <EmptyCalendar epeak={!!data.sync.epeakLastSync} />
            {foot}
          </View>
        ) : mode === 'month' ? (
          <MonthView cursor={cursor} today={today} byDate={byDate} sessions={data.sessions} acts={acts} season={data.season} onOpenDay={openDay} />
        ) : mode === 'day' ? (
          <DayView key={page} day={cursor} today={today} hero={hero} list={dayList} acts={acts} data={data} highlight={highlight} onScroll={onScroll} foot={<>{alert}{foot}</>} />
        ) : view === 'list' ? (
          <WeekList
            key={page}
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
          />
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

      {mode === 'day' && data.sessions.length ? <Vignettes days={week} today={today} byDate={byDate} selected={cursor} onPress={goTo} /> : null}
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

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8, paddingRight: 14, gap: 6 },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modes: { flex: 1, flexDirection: 'row', gap: 20, paddingLeft: 4 },
  mode: { minHeight: 44, justifyContent: 'center' },
  modeText: { fontSize: 26, lineHeight: 29, paddingRight: 3, color: COLORS.muted, ...FONT_TITLE },
  modeBar: { bottom: 4, height: 4, backgroundColor: COLORS.accent },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, minHeight: 36, paddingBottom: 4 },
  subBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.cardAlt, borderRadius: 16, paddingHorizontal: 12, minHeight: 32 },
  add: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.line },
  gridHead: { flexDirection: 'row', paddingLeft: GUTTER, paddingRight: 8, paddingBottom: 4 },
  gridDay: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4, borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  gridToday: { backgroundColor: 'rgba(255,255,255,0.045)' },
  dayLetter: { fontSize: 12, color: COLORS.muted, fontWeight: '600' },
  dayNum: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayNumText: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  pendingDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.warning },
});
