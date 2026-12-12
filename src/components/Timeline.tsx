import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { todayISO } from '../lib/dates';
import { sportInfo } from '../lib/sports';
import { Session } from '../lib/types';
import { COLORS, Icon } from './ui';

/** Séance guidée encore à faire : on peut la lancer directement depuis le calendrier */
export const launchable = (s: Session) => !!s.renfo && s.status === 'planned';

function LaunchPill({ id, compact }: { id: string; compact: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Lancer la séance guidée"
      hitSlop={8}
      onPress={() => router.push(`/renfo/${id}`)}
      style={({ pressed }) => [styles.launch, compact && styles.launchCompact, { opacity: pressed ? 0.75 : 1 }]}
    >
      <Icon name="play" size={compact ? 10 : 12} color={COLORS.onAccent} stroke={2} />
      {compact ? null : <Text style={{ color: COLORS.onAccent, fontSize: 12, fontWeight: '800' }}>Lancer</Text>}
    </Pressable>
  );
}

// Grille horaire façon agenda : une colonne par jour, une case par heure.
export const HOUR_START = 5;
export const HOUR_END = 23;
export const GUTTER = 34;

function toHours(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h + (m || 0) / 60;
}

interface Placed {
  s: Session;
  top: number;
  height: number;
  col: number;
  cols: number;
}

// Place les séances d'une journée, côte à côte si elles se chevauchent.
function layoutDay(sessions: Session[], hourPx: number): Placed[] {
  const timed = sessions
    .filter((s) => s.startTime)
    .map((s) => {
      const start = Math.max(toHours(s.startTime), HOUR_START);
      const end = Math.min(start + Math.max(s.durationMin || 45, 30) / 60, HOUR_END);
      return { s, start, end };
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
    const p = {
      s: t.s,
      start: t.start,
      end: t.end,
      top: (t.start - HOUR_START) * hourPx,
      height: (t.end - t.start) * hourPx,
      col,
      cols: 1,
    };
    placed.push(p);
    group.push(p);
    groupEnd = Math.max(groupEnd, t.end);
  }
  if (group.length) flush();
  return placed;
}

function blockStyle(s: Session) {
  const color = sportInfo(s.sport).color;
  if (s.status === 'done') return { bg: color, fg: COLORS.onAccent, border: color };
  if (s.status === 'missed') return { bg: '#2A2F38', fg: COLORS.muted, border: '#2A2F38' };
  return { bg: color + '26', fg: color, border: color };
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
  minHourPx = 16,
  detailed,
  highlight,
}: {
  days: string[];
  byDate: Map<string, Session[]>;
  /** Hauteur d'une heure en dessous de laquelle on fait défiler plutôt que de tout tasser */
  minHourPx?: number;
  /** Vue jour : blocs plus larges avec le détail */
  detailed?: boolean;
  /** Séances à mettre en avant (ouverture depuis une notification) */
  highlight?: Set<string>;
}) {
  const today = todayISO();
  const nowH = useNowHours();
  const [width, setWidth] = useState(0);
  const [gridH, setGridH] = useState(0);
  // Toute la journée tient dans l'écran : la hauteur d'une heure s'adapte à la place disponible.
  const fitPx = gridH ? (gridH - 30) / (HOUR_END - HOUR_START) : 0;
  const hourPx = Math.max(fitPx, minHourPx);
  const scrolls = fitPx < minHourPx;
  const colW = width ? (width - GUTTER) / days.length : 0;
  const hours = Array.from({ length: HOUR_END - HOUR_START + 1 }, (_, i) => HOUR_START + i);
  const untimed = days.map((d) => (byDate.get(d) ?? []).filter((s) => !s.startTime));
  const hasUntimed = untimed.some((u) => u.length);

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {hasUntimed ? (
        <View style={styles.allDay}>
          <Text style={styles.allDayLabel}>libre</Text>
          {untimed.map((list, i) => (
            <View key={days[i]} style={{ width: colW, paddingHorizontal: 1.5, gap: 2 }}>
              {list.map((s) => {
                const st = blockStyle(s);
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.id } })}
                    style={[
                      styles.allDayChip,
                      { backgroundColor: st.bg, borderColor: st.border },
                      highlight?.has(s.id) && styles.focused,
                    ]}
                  >
                    <Text numberOfLines={1} style={{ color: st.fg, fontSize: 10, fontWeight: '700' }}>
                      {detailed ? s.title || sportInfo(s.sport).label : sportInfo(s.sport).short}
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
          <ScrollView
            scrollEnabled={scrolls}
            contentOffset={{ x: 0, y: scrolls ? (6 - HOUR_START) * hourPx : 0 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ height: (HOUR_END - HOUR_START) * hourPx + 20, marginTop: 8 }}>
              {hours.map((h) => (
                <View key={h} style={[styles.hourLine, { top: (h - HOUR_START) * hourPx }]}>
                  <Text style={styles.hourLabel}>{h}h</Text>
                </View>
              ))}
              {days.map((d, i) => (i > 0 ? <View key={'sep' + d} style={[styles.dayLine, { left: GUTTER + i * colW }]} /> : null))}
              {colW > 0 &&
                days.map((d, i) =>
                  layoutDay(byDate.get(d) ?? [], hourPx).map((p) => {
                    const st = blockStyle(p.s);
                    const w = colW / p.cols;
                    return (
                      <Pressable
                        key={p.s.id}
                        onPress={() => router.push({ pathname: '/session/[id]', params: { id: p.s.id } })}
                        style={[
                          styles.block,
                          {
                            top: p.top + 1,
                            height: Math.max(p.height - 2, 18),
                            left: GUTTER + i * colW + p.col * w + 1.5,
                            width: w - 3,
                            backgroundColor: st.bg,
                            borderColor: st.border,
                          },
                          highlight?.has(p.s.id) && styles.focused,
                        ]}
                      >
                        {detailed && p.height < 44 ? (
                          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                            {p.s.source === 'club' ? <Icon name="lock" size={10} color={st.fg} stroke={3} /> : null}
                            {p.s.source === 'ai' ? <Icon name="spark" size={10} color={st.fg} stroke={3} /> : null}
                            {p.s.status === 'done' ? <Icon name="check" size={11} color={st.fg} stroke={3.5} /> : null}
                            <Text
                              numberOfLines={1}
                              style={{
                                flex: 1,
                                color: st.fg,
                                fontSize: 12,
                                fontWeight: '700',
                                textDecorationLine: p.s.status === 'missed' ? 'line-through' : 'none',
                              }}
                            >
                              <Text style={{ fontWeight: '600' }}>{p.s.startTime} </Text>
                              {p.s.title || sportInfo(p.s.sport).label}
                            </Text>
                          </View>
                        ) : (
                          <>
                            <View style={{ flexDirection: 'row', gap: 2, alignItems: 'center' }}>
                              {p.s.source === 'club' ? <Icon name="lock" size={9} color={st.fg} stroke={3} /> : null}
                              {p.s.source === 'ai' ? <Icon name="spark" size={9} color={st.fg} stroke={3} /> : null}
                              {p.s.status === 'done' ? <Icon name="check" size={10} color={st.fg} stroke={3.5} /> : null}
                              {detailed ? <Text style={{ color: st.fg, fontSize: 11, fontWeight: '600' }}>{p.s.startTime}</Text> : null}
                            </View>
                            <Text
                              numberOfLines={detailed ? 2 : Math.max(1, Math.floor((p.height - 14) / 11))}
                              style={{
                                color: st.fg,
                                fontSize: detailed ? 13 : 9.5,
                                letterSpacing: detailed ? 0 : -0.2,
                                fontWeight: '700',
                                textDecorationLine: p.s.status === 'missed' ? 'line-through' : 'none',
                              }}
                            >
                              {detailed ? p.s.title || sportInfo(p.s.sport).label : p.s.title || sportInfo(p.s.sport).short}
                            </Text>
                            {detailed && p.height > 60 && p.s.description ? (
                              <Text
                                numberOfLines={Math.floor((p.height - 44) / 16) - (launchable(p.s) ? 1 : 0)}
                                style={{ color: st.fg, fontSize: 12, opacity: 0.85, marginTop: 2 }}
                              >
                                {p.s.description}
                              </Text>
                            ) : null}
                          </>
                        )}
                        {detailed && launchable(p.s) ? <LaunchPill id={p.s.id} compact={p.height < 44} /> : null}
                      </Pressable>
                    );
                  }),
                )}
              {colW > 0 && days.includes(today) && nowH >= HOUR_START && nowH <= HOUR_END ? (
                <View
                  pointerEvents="none"
                  style={[styles.now, { top: (nowH - HOUR_START) * hourPx, left: GUTTER + days.indexOf(today) * colW, width: colW }]}
                />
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
  block: { position: 'absolute', borderRadius: 7, borderWidth: 1.5, paddingHorizontal: 2, paddingVertical: 3, overflow: 'hidden' },
  now: { position: 'absolute', height: 2, backgroundColor: COLORS.danger },
  focused: { borderColor: COLORS.accent, borderWidth: 3, shadowColor: COLORS.accent, shadowOpacity: 0.6, shadowRadius: 8, elevation: 6 },
  allDay: { flexDirection: 'row', paddingLeft: 0, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: COLORS.line, marginBottom: 2 },
  allDayLabel: { width: GUTTER, fontSize: 9, color: COLORS.faint, textAlign: 'right', paddingRight: 6, paddingTop: 3 },
  allDayChip: { borderRadius: 5, borderWidth: 1, paddingHorizontal: 3, paddingVertical: 2 },
  launch: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accent,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  launchCompact: { top: 2, bottom: 2, paddingHorizontal: 7, paddingVertical: 0 },
});
