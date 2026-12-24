import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayOfMonth, fromISO } from '../../lib/dates';
import { sportInfo } from '../../lib/sports';
import { Session, Sport } from '../../lib/types';
import { COLORS, FONT_TITLE } from '../ui';

const LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/** Couleurs des sports sur la pastille blanche du jour choisi */
const DARK: Record<Sport, string> = { swim: '#0B78A0', bike: '#946800', run: '#12803C', strength: '#7B3FC4', other: '#5B6480' };

// Bande des 7 jours : le jour choisi sur blanc, aujourd'hui en orange, un point par séance, « repos » sinon.
export function WeekStrip({
  days,
  today,
  byDate,
  selected,
  onPress,
}: {
  days: string[];
  today: string;
  byDate: Map<string, Session[]>;
  /** Jour mis en avant */
  selected?: string;
  onPress: (day: string) => void;
}) {
  return (
    <View style={styles.row}>
      {days.map((d) => {
        const all = byDate.get(d) ?? [];
        const list = all.filter((s) => s.status !== 'missed');
        const missed = all.length - list.length;
        const isToday = d === today;
        const isSel = d === selected;
        const ink = isSel ? COLORS.onAction : isToday ? COLORS.accentText : COLORS.text;
        const color = (s: Session) => (isSel ? DARK[s.sport] : sportInfo(s.sport).color);
        return (
          <Pressable
            key={d}
            onPress={() => onPress(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={`${isToday ? "Aujourd'hui, " : ''}${dayOfMonth(d)}, ${list.length ? `${list.length} séance${list.length > 1 ? 's' : ''}` : 'repos'}`}
            style={[styles.day, isSel && styles.selected]}
          >
            <Text style={[styles.letter, isSel && { color: ink }]}>{LETTERS[fromISO(d).getDay()]}</Text>
            <Text style={[styles.numText, { color: ink }]}>{dayOfMonth(d)}</Text>
            <View style={styles.dots}>
              {list.length ? (
                list.slice(0, 4).map((s) => (
                  <View
                    key={s.id}
                    style={[
                      styles.dot,
                      s.status === 'done'
                        ? { backgroundColor: color(s) }
                        : { borderWidth: 2, borderColor: color(s) },
                    ]}
                  />
                ))
              ) : missed ? (
                <View style={[styles.dot, { backgroundColor: COLORS.faint }]} />
              ) : (
                <Text style={[styles.rest, isSel && { color: ink }]}>repos</Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 12, paddingBottom: 4 },
  day: { flex: 1, alignItems: 'center', height: 70, paddingTop: 6, borderRadius: 16 },
  selected: { backgroundColor: COLORS.action },
  letter: { fontSize: 13, lineHeight: 17, color: COLORS.muted, fontWeight: '600' },
  numText: { fontSize: 25, lineHeight: 28, paddingRight: 2, ...FONT_TITLE },
  dots: { flexDirection: 'row', gap: 3, height: 12, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rest: { color: COLORS.muted, fontSize: 11, lineHeight: 12 },
});
