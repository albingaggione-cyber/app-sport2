import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { todayISO } from '../lib/dates';
import { sportInfo } from '../lib/sports';
import { Session } from '../lib/types';
import { COLORS, Icon } from './ui';

// Semaine en grille horaire, façon agenda : une colonne par jour séparée d'un trait,
// heures resserrées sur celles utilisées (au moins 8 h à 21 h).
export const GUTTER = 34;
const MIN_START = 8;
const MIN_END = 21;

function toHours(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h + (m || 0) / 60;
}

const span = (s: Session) => {
  const start = toHours(s.startTime);
  return { start, end: start + Math.max(s.durationMin || 45, 30) / 60 };
};

/** Plage d'heures affichée pour ces jours */
function hourRange(days: string[], byDate: Map<string, Session[]>): [number, number] {
  let lo = MIN_START;
  let hi = MIN_END;
  for (const d of days)
    for (const s of byDate.get(d) ?? []) {
      if (!s.startTime) continue;
      const { start, end } = span(s);
      lo = Math.min(lo, Math.floor(start));
      hi = Math.max(hi, Math.ceil(end));
    }
  return [Math.max(lo, 0), Math.min(hi, 24)];
}

interface Placed {
  s: Session;
  top: number;
  height: number;
  col: number;
  cols: number;
}

// Place les séances d'une journée, côte à côte si elles se chevauchent.
function layoutDay(sessions: Session[], hourPx: number, h0: number, h1: number): Placed[] {
  const timed = sessions
    .filter((s) => s.startTime)
    .map((s) => {
      const { start: st, end: en } = span(s);
      const start = Math.max(st, h0);
      return { s, start, end: Math.min(Math.max(en, start + 0.5), h1) };
    })
    .sort((a, b) => a.start - b.start);
  const placed: (Placed & { end: number; start: number })[] = [];
  let group: typeof placed = [];
  let groupEnd = -1;
  const flush = () => {
    const cols = Math.max(...group.map((g) => g.col)) + 1;
    group.forEach((g) => (g.cols = cols));
    group = [];
  };
  for (const t of timed) {
    if (t.start >= groupEnd && group.length) flush();
    const used = new Set(group.filter((g) => g.end > t.start).map((g) => g.col));
    let col = 0;
    while (used.has(col)) col++;
    const p = { s: t.s, start: t.start, end: t.end, top: (t.start - h0) * hourPx, height: (t.end - t.start) * hourPx, col, cols: 1 };
    placed.push(p);
    group.push(p);
    groupEnd = Math.max(groupEnd, t.end);
  }
  if (group.length) flush();
  return placed;
}

/** Prévue : bloc plein ; faite : couleur assourdie et ✓ ; à valider : pointillés orange ; manquée : grisée */
function blockStyle(s: Session, today: string) {
  const color = sportInfo(s.sport).color;
  if (s.status === 'done') return { bg: color + '55', fg: COLORS.text, border: 'transparent', dashed: false };
  if (s.status === 'missed') return { bg: '#2E3866', fg: COLORS.muted, border: 'transparent', dashed: false };
  if (s.date < today) return { bg: 'transparent', fg: COLORS.warning, border: COLORS.warning, dashed: true };
  return { bg: color, fg: COLORS.onAccent, border: 'transparent', dashed: false };
}

function useNowHours() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return now.getHours() + now.getMinutes() / 60;
}

export function Timeline({
  days,
  byDate,
  minHourPx = 26,
  highlight,
}: {
  days: string[];
  byDate: Map<string, Session[]>;
  /** Hauteur d'une heure en dessous de laquelle on fait défiler plutôt que de tout tasser */
  minHourPx?: number;
  /** Séances à mettre en avant (ouverture depuis une notification) */
  highlight?: Set<string>;
}) {
  const today = todayISO();
  const nowH = useNowHours();
  const [width, setWidth] = useState(0);
  const [gridH, setGridH] = useState(0);
  const [h0, h1] = hourRange(days, byDate);
  // Toute la plage tient dans l'écran si possible : la hauteur d'une heure s'adapte à la place disponible.
  const fitPx = gridH ? (gridH - 24) / (h1 - h0) : 0;
  const hourPx = Math.max(fitPx, minHourPx);
  const scrolls = fitPx < minHourPx;
  const colW = width ? (width - GUTTER) / days.length : 0;
  const hours = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i);
  const untimed = days.map((d) => (byDate.get(d) ?? []).filter((s) => !s.startTime));
  const hasUntimed = untimed.some((u) => u.length);
  const todayIdx = days.indexOf(today);

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {hasUntimed ? (
        <View style={styles.allDay}>
          <Text style={styles.allDayLabel}>libre</Text>
          {untimed.map((list, i) => (
            <View key={days[i]} style={{ width: colW, paddingHorizontal: 1.5, gap: 2 }}>
              {list.map((s) => {
                const st = blockStyle(s, today);
                return (
                  <Pressable accessibilityRole="button"
                    key={s.id}
                    onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.id } })}
                    style={[
                      styles.allDayChip,
                      { backgroundColor: st.bg, borderColor: st.dashed ? st.border : 'transparent', borderStyle: st.dashed ? 'dashed' : 'solid' },
                      highlight?.has(s.id) && styles.focused,
                    ]}
                  >
                    <Text numberOfLines={1} style={{ color: st.fg, fontSize: 10, fontWeight: '700' }}>
                      {sportInfo(s.sport).short}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flex: 1 }} onLayout={(e) => setGridH(e.nativeEvent.layout.height)}>
        {gridH > 0 ? (
          <ScrollView scrollEnabled={scrolls} showsVerticalScrollIndicator={false}>
            <View style={{ height: (h1 - h0) * hourPx + 16, marginTop: 8 }}>
              {colW > 0 && todayIdx >= 0 ? <View style={[styles.todayCol, { left: GUTTER + todayIdx * colW, width: colW }]} /> : null}
              {hours.map((h) => (
                <View key={h} style={[styles.hourLine, { top: (h - h0) * hourPx }]}>
                  <Text style={styles.hourLabel}>{h}h</Text>
                </View>
              ))}
              {days.map((d, i) => <View key={'sep' + d} style={[styles.dayLine, { left: GUTTER + i * colW }]} />)}
              {colW > 0 &&
                days.map((d, i) =>
                  layoutDay(byDate.get(d) ?? [], hourPx, h0, h1).map((p) => {
                    const st = blockStyle(p.s, today);
                    const w = colW / p.cols;
                    const h = Math.max(p.height - 2, 18);
                    const showTime = h >= 30;
                    return (
                      <Pressable accessibilityRole="button"
                        key={p.s.id}
                        accessibilityLabel={`${p.s.startTime} ${p.s.title || sportInfo(p.s.sport).label}`}
                        onPress={() => router.push({ pathname: '/session/[id]', params: { id: p.s.id } })}
                        style={[
                          styles.block,
                          {
                            top: p.top + 1,
                            height: h,
                            left: GUTTER + i * colW + p.col * w + 2,
                            width: w - 4,
                            backgroundColor: st.bg,
                            borderColor: st.border,
                            borderStyle: st.dashed ? 'dashed' : 'solid',
                            borderWidth: st.dashed ? 1.5 : 0,
                          },
                          highlight?.has(p.s.id) && styles.focused,
                        ]}
                      >
                        {showTime ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                            {p.s.status === 'done' ? <Icon name="check" size={9} color={st.fg} stroke={3.5} /> : null}
                            <Text style={{ color: st.fg, fontSize: 9, fontWeight: '600', opacity: 0.9 }}>{p.s.startTime}</Text>
                          </View>
                        ) : null}
                        <Text
                          numberOfLines={Math.max(1, Math.floor((h - (showTime ? 16 : 4)) / 12))}
                          style={{
                            color: st.fg,
                            fontSize: 10,
                            lineHeight: 12,
                            fontWeight: '700',
                            textDecorationLine: p.s.status === 'missed' ? 'line-through' : 'none',
                          }}
                        >
                          {!showTime && p.s.status === 'done' ? '✓ ' : ''}
                          {p.s.title || sportInfo(p.s.sport).label}
                        </Text>
                      </Pressable>
                    );
                  }),
                )}
              {colW > 0 && todayIdx >= 0 && nowH >= h0 && nowH <= h1 ? (
                <View pointerEvents="none" style={[styles.now, { top: (nowH - h0) * hourPx - 1, left: GUTTER + todayIdx * colW, width: colW }]}>
                  <View style={styles.nowDot} />
                </View>
              ) : null}
            </View>
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hourLine: { position: 'absolute', left: 0, right: 0, height: 1, borderTopWidth: 1, borderTopColor: COLORS.line },
  hourLabel: {
    position: 'absolute',
    left: 0,
    width: GUTTER - 6,
    top: -7,
    textAlign: 'right',
    fontSize: 10,
    color: COLORS.faint,
    backgroundColor: COLORS.bg,
  },
  dayLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: COLORS.line },
  todayCol: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.045)' },
  block: { position: 'absolute', borderRadius: 6, paddingHorizontal: 3, paddingVertical: 3, overflow: 'hidden' },
  now: { position: 'absolute', height: 2, backgroundColor: COLORS.danger },
  nowDot: { position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.danger },
  focused: { borderColor: COLORS.accent, borderWidth: 3, borderStyle: 'solid' },
  allDay: { flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: COLORS.line, marginBottom: 2 },
  allDayLabel: { width: GUTTER, fontSize: 9, color: COLORS.faint, textAlign: 'right', paddingRight: 6, paddingTop: 3 },
  allDayChip: { borderRadius: 5, borderWidth: 1, paddingHorizontal: 3, paddingVertical: 2 },
});
