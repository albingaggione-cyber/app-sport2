import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Acts, durText, kmText, sessionKm, sessionMin } from '../../lib/calendarStats';
import { daysBetween, todayISO } from '../../lib/dates';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { COLORS, Icon } from '../ui';

// Petits éléments communs aux vues du calendrier.

/** Séance guidée encore à faire : on peut la lancer directement depuis le calendrier */
export const launchable = (s: Session) => !!s.renfo && s.status === 'planned';

/** Séance passée, ni faite ni manquée : à valider */
export const toValidate = (s: Session, today = todayISO()) => s.status === 'planned' && s.date < today;

/** Badge « Clé », incliné comme les titres des affiches du club */
export function KeyBadge() {
  return (
    <View style={styles.key} accessibilityLabel="Séance clé">
      <Text style={styles.keyText}>Clé</Text>
    </View>
  );
}

export function ClubChip() {
  return (
    <View style={styles.club}>
      <Text style={{ color: COLORS.textSoft, fontSize: 11, fontWeight: '700' }}>Club</Text>
    </View>
  );
}

/** Séance vélo déjà partie vers le home trainer (dans les 7 jours qui viennent) */
export function onMyWhoosh(s: Session, data: Pick<AppData, 'sync' | 'profile'>): boolean {
  return !!trainerName(data.profile) && s.sport === 'bike' && s.status === 'planned' && data.sync.pushed.includes(s.id) && daysBetween(todayISO(), s.date) <= 7;
}

export function MyWhooshBadge({ name }: { name: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Icon name="check" size={12} color={COLORS.success} stroke={3} />
      <Text style={{ color: COLORS.success, fontSize: 11, fontWeight: '700' }}>{name}</Text>
    </View>
  );
}

export function LaunchButton({ id, small }: { id: string; small?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Lancer la séance guidée"
      hitSlop={6}
      onPress={() => router.push(`/renfo/${id}`)}
      style={({ pressed }) => [styles.launch, small && { paddingVertical: 7, paddingHorizontal: 12 }, pressed && { opacity: 0.8 }]}
    >
      <Icon name="play" size={12} color={COLORS.onAccent} />
      <Text style={{ color: COLORS.onAccent, fontWeight: '800', fontSize: small ? 13 : 14 }}>Lancer</Text>
    </Pressable>
  );
}

/** « 18:00 · Vélo · 1 h · 30 km » */
export function metaLine(s: Session, acts: Acts): string {
  const km = sessionKm(s, acts);
  const min = sessionMin(s, acts);
  return [s.startTime, sportInfo(s.sport).label, min ? durText(min) : '', km ? kmText(km) : ''].filter(Boolean).join(' · ');
}

export const openSession = (s: Session) => router.push({ pathname: '/session/[id]', params: { id: s.id } });

const styles = StyleSheet.create({
  key: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 3,
    transform: [{ skewX: '-12deg' }],
  },
  keyText: { color: COLORS.onAccent, fontWeight: '800', fontSize: 11, fontStyle: 'italic' },
  club: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  launch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
});
