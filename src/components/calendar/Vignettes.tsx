import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { dayOfMonth, shortDayName } from '../../lib/dates';
import { sportInfo } from '../../lib/sports';
import { Session } from '../../lib/types';
import { SPORT_PHOTOS } from '../Decor';
import { Tap } from '../motion';
import { Big, COLORS, Icon } from '../ui';
import { heroOf, toValidate } from './bits';

/** Les 7 jours en vignettes penchées, en bas de la vue Jour */
export function Vignettes({ days, today, byDate, selected, onPress }: { days: string[]; today: string; byDate: Map<string, Session[]>; selected: string; onPress: (day: string) => void }) {
  return (
    <View style={styles.row}>
      {days.map((d) => {
        const list = (byDate.get(d) ?? []).filter((s) => s.status !== 'missed');
        const main = heroOf(list);
        const on = d === selected;
        const done = !!list.length && list.every((s) => s.status === 'done');
        const pending = list.some((s) => toValidate(s, today));
        return (
          <Tap
            key={d}
            onPress={() => onPress(d)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${d === today ? "Aujourd'hui, " : ''}${shortDayName(d)} ${dayOfMonth(d)}, ${list.length ? `${list.length} séance${list.length > 1 ? 's' : ''}${done ? ', fait' : pending ? ', à valider' : ''}` : 'repos'}`}
            style={[styles.tile, on && styles.selected]}
          >
            {main ? <Image source={SPORT_PHOTOS[main.sport].vignette} style={[styles.photo, done && !on && { opacity: 0.45 }]} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
            <View style={styles.inside}>
              <View style={styles.state}>
                {done ? (
                  <Icon name="check" size={20} color={COLORS.success} stroke={3.4} />
                ) : (
                  list.slice(0, 3).map((s) => <View key={s.id} style={[styles.dot, { backgroundColor: toValidate(s, today) ? COLORS.accent : sportInfo(s.sport).color }]} />)
                )}
              </View>
              {list.length ? null : (
                <Text maxFontSizeMultiplier={1.1} style={styles.rest}>
                  repos
                </Text>
              )}
              <Text maxFontSizeMultiplier={1.1} style={styles.name}>
                {shortDayName(d)}
              </Text>
              <Big size={24} style={{ paddingRight: 0, color: d === today ? COLORS.accentText : COLORS.text }}>
                {dayOfMonth(d)}
              </Big>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  tile: { flex: 1, height: 84, overflow: 'hidden', backgroundColor: COLORS.card, transform: [{ skewX: '-8deg' }] },
  selected: { flex: 1.3, height: 98, borderWidth: 2.5, borderColor: COLORS.text },
  // Redressée, et plus large pour couvrir les coins
  photo: { position: 'absolute', top: 0, left: '-15%', width: '130%', height: '100%', transform: [{ skewX: '8deg' }] },
  inside: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 5, transform: [{ skewX: '8deg' }] },
  state: { position: 'absolute', top: 7, left: 0, right: 0, minHeight: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: COLORS.bg },
  rest: { color: COLORS.muted, fontSize: 12, marginBottom: 6 },
  name: { color: COLORS.text, fontSize: 13, lineHeight: 15, fontWeight: '700', textTransform: 'capitalize' },
});
