import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDuration } from '../lib/dates';
import { SOURCE_LABEL, sportInfo } from '../lib/sports';
import { Session } from '../lib/types';
import { COLORS } from './ui';

export function SessionCard({ session, showDescription = false }: { session: Session; showDescription?: boolean }) {
  const sport = sportInfo(session.sport);
  const statusIcon = session.status === 'done' ? '✅' : session.status === 'missed' ? '❌' : '';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/session/[id]', params: { id: session.id } })}
      style={({ pressed }) => [styles.card, { borderLeftColor: sport.color, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={styles.row}>
        <Text style={styles.emoji}>{sport.emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {session.title || sport.label} {statusIcon}
          </Text>
          <Text style={styles.meta}>
            {[session.startTime, formatDuration(session.durationMin), SOURCE_LABEL[session.source]].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
      {showDescription && session.description ? (
        <Text style={styles.desc} numberOfLines={4}>
          {session.description}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderLeftWidth: 5,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  emoji: { fontSize: 24, marginRight: 10 },
  title: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  meta: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  desc: { fontSize: 14, color: COLORS.text, marginTop: 8, lineHeight: 20 },
});
