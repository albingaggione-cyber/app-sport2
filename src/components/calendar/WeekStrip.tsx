import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayOfMonth, fromISO } from '../../lib/dates';
import { sportInfo } from '../../lib/sports';
import { Session } from '../../lib/types';
import { COLORS } from '../ui';

const LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

// Bande des 7 jours : lettre, numéro (aujourd'hui en orange), un point par séance, « repos » sinon.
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
  /** Jour encadré (vue Jour) */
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
        return (
          <Pressable
            key={d}
            onPress={() => onPress(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={`${isToday ? "Aujourd'hui, " : ''}${dayOfMonth(d)}, ${list.length ? `${list.length} séance${list.length > 1 ? 's' : ''}` : 'repos'}`}
            style={[styles.day, isSel && styles.selected]}
          >
            <Text style={[styles.letter, isToday && { color: COLORS.accentText }]}>{LETTERS[fromISO(d).getDay()]}</Text>
            <View style={[styles.num, isToday && { backgroundColor: COLORS.accent }]}>
              <Text style={[styles.numText, isToday && { color: COLORS.onAccent }]}>{dayOfMonth(d)}</Text>
            </View>
            <View style={styles.dots}>
              {list.length ? (
                list.slice(0, 4).map((s) => (
                  <View
                    key={s.id}
                    style={[
                      styles.dot,
                      s.status === 'done'
                        ? { backgroundColor: sportInfo(s.sport).color }
                        : { borderWidth: 1.5, borderColor: sportInfo(s.sport).color },
                    ]}
                  />
                ))
              ) : missed ? (
                <View style={[styles.dot, { backgroundColor: COLORS.faint }]} />
              ) : (
                <Text style={styles.rest}>repos</Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  day: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
  selected: { borderColor: COLORS.muted, backgroundColor: COLORS.card },
  letter: { fontSize: 11, color: COLORS.muted, fontWeight: '700' },
  num: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  numText: { color: COLORS.text, fontWeight: '800', fontSize: 16 },
  dots: { flexDirection: 'row', gap: 3, height: 12, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  rest: { color: COLORS.faint, fontSize: 10 },
});
