import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Acts } from '../../lib/calendarStats';
import { effort } from '../../lib/relief';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { Relief } from '../Relief';
import { Big, COLORS, SportBadge } from '../ui';
import { ClubChip, KeyBadge, launchable, LaunchButton, metaLine, MyWhooshBadge, onMyWhoosh, openSession, StateWord, toValidate } from './bits';

/** Une séance sur une ligne : le jour ou l'heure à gauche, un trait fin au-dessus */
export function SessionRow({ s, label, onLabel, acts, data, today, focused }: { s: Session; label?: string; onLabel?: () => void; acts: Acts; data: Pick<AppData, 'sync' | 'profile'>; today: string; focused?: boolean }) {
  const missed = s.status === 'missed';
  const planned = s.status === 'planned' && !toValidate(s, today);
  const segs = planned ? effort(s) : null;
  return (
    <View style={[styles.row, focused && styles.focused]}>
      <RowLabel label={label} onPress={onLabel} />
      <Pressable onPress={() => openSession(s)} accessibilityRole="button" style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}>
        <SportBadge sport={s.sport} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: COLORS.muted, fontSize: 14 }} numberOfLines={1}>
            {metaLine(s, acts, !!onLabel)}
          </Text>
          <Text style={[styles.title, missed && { textDecorationLine: 'line-through', color: COLORS.faint }]} numberOfLines={2}>
            {s.title || sportInfo(s.sport).label}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {s.key && planned ? <KeyBadge /> : null}
          {s.source === 'club' && planned ? <ClubChip /> : null}
          {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
          {segs && !s.key ? (
            <View style={{ width: 58 }}>
              <Relief segs={segs} height={24} labels={false} />
            </View>
          ) : null}
          {missed ? null : <StateWord s={s} today={today} />}
        </View>
      </Pressable>
      {launchable(s) ? <LaunchButton id={s.id} /> : null}
    </View>
  );
}

/** Jour sans séance */
export function RestRow({ label, onLabel, text }: { label: string; onLabel: () => void; text: string }) {
  return (
    <View style={styles.row}>
      <RowLabel label={label} onPress={onLabel} />
      <Text style={{ color: COLORS.muted, fontSize: 16 }}>{text}</Text>
    </View>
  );
}

function RowLabel({ label, onPress }: { label?: string; onPress?: () => void }) {
  const text = <Big size={22} numberOfLines={1}>{label ?? ''}</Big>;
  if (!label || !onPress) return <View style={styles.label}>{text}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Ouvrir ${label}`} style={[styles.label, { minHeight: 44 }]}>
      {text}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 66, borderTopWidth: 1, borderTopColor: COLORS.line, paddingVertical: 8 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { width: 66, justifyContent: 'center' },
  title: { color: COLORS.text, fontSize: 16, lineHeight: 20, fontWeight: '700' },
  focused: { borderTopColor: COLORS.accent, borderBottomWidth: 1, borderBottomColor: COLORS.accent },
});
