import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDuration } from '../lib/dates';
import { SOURCE_LABEL, sportInfo } from '../lib/sports';
import { Session } from '../lib/types';
import { useLive } from '../lib/useLive';
import { COLORS, Icon } from './ui';

export function SessionCard({ session, showDescription = false, disabled = false }: { session: Session; showDescription?: boolean; disabled?: boolean }) {
  const live = useLive();
  const sport = sportInfo(session.sport);
  return (
    <Pressable accessibilityRole="button"
      disabled={disabled}
      onPress={() => router.push({ pathname: '/session/[id]', params: { id: session.id } })}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[styles.bar, { backgroundColor: sport.color }]} />
      <View style={{ flex: 1 }}>
        <View style={styles.row}>
          <Text style={[styles.title, session.status === 'missed' && styles.missed]} numberOfLines={1}>
            {session.title || sport.label}
          </Text>
          {session.status === 'done' ? <Icon name="check" size={16} color={COLORS.success} stroke={3} /> : null}
          {session.status === 'missed' ? <Icon name="x" size={16} color={COLORS.danger} stroke={3} /> : null}
        </View>
        <View style={[styles.row, { marginTop: 3 }]}>
          {session.source === 'club' ? <Icon name="lock" size={12} color={COLORS.muted} stroke={2.5} /> : null}
          {session.source === 'ai' ? <Icon name="spark" size={12} color={COLORS.accent} stroke={2.5} /> : null}
          <Text style={styles.meta}>
            {[sport.label, session.startTime, formatDuration(session.durationMin), SOURCE_LABEL[session.source], session.renfo ? 'guidée' : '']
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        {showDescription && session.description ? (
          <Text style={styles.desc} numberOfLines={5}>
            {live(session.description)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  bar: { width: 4, borderRadius: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.text, flexShrink: 1 },
  missed: { textDecorationLine: 'line-through', color: COLORS.muted },
  meta: { fontSize: 12.5, color: COLORS.muted },
  desc: { fontSize: 13.5, color: COLORS.textSoft, marginTop: 8, lineHeight: 19 },
});
