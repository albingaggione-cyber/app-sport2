import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Acts, durText, kmText, sessionKm, sessionMin } from '../../lib/calendarStats';
import { daysBetween, todayISO } from '../../lib/dates';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { COLORS, FONT_TITLE, Icon } from '../ui';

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
    <View style={[styles.key, { backgroundColor: COLORS.action }]}>
      <Text style={[styles.keyText, { color: COLORS.onAction }]}>Club</Text>
    </View>
  );
}

/** « à valider », « faite »… : un mot, sans cadre */
export function StateWord({ s, today }: { s: Session; today: string }) {
  if (s.status === 'done') return <Icon name="check" size={22} color={COLORS.success} stroke={3} />;
  if (toValidate(s, today)) return <Text style={{ color: COLORS.accentText, fontSize: 14, fontWeight: '700' }}>à valider</Text>;
  return null;
}

/** La séance mise en grand : la prochaine à faire du jour (la clé d'abord), sinon la dernière faite */
export const heroOf = (list: Session[]): Session | undefined => {
  const todo = list.filter((s) => s.status === 'planned');
  return todo.find((s) => s.key) ?? todo[0] ?? list.filter((s) => s.status === 'done').at(-1);
};

/** Séance vélo déjà partie vers le home trainer (dans les 7 jours qui viennent) */
export function onMyWhoosh(s: Session, data: Pick<AppData, 'sync' | 'profile'>): boolean {
  return !!trainerName(data.profile) && s.sport === 'bike' && s.status === 'planned' && data.sync.pushed.includes(s.id) && daysBetween(todayISO(), s.date) <= 7;
}

export function MyWhooshBadge({ name }: { name: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Icon name="check" size={12} color={COLORS.success} stroke={3} />
      <Text style={{ color: COLORS.success, fontSize: 14, fontWeight: '700' }}>{name}</Text>
    </View>
  );
}

/** Lancer la séance guidée, depuis une ligne du calendrier */
export function LaunchButton({ id }: { id: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Lancer la séance guidée"
      hitSlop={6}
      onPress={() => router.push(`/renfo/${id}`)}
      style={({ pressed }) => [styles.launch, pressed && { opacity: 0.8 }]}
    >
      <Icon name="play" size={18} />
    </Pressable>
  );
}

/** « 18:00 · Vélo · 1 h · 30 km » */
export function metaLine(s: Session, acts: Acts, withTime = true): string {
  const km = sessionKm(s, acts);
  const min = sessionMin(s, acts);
  return [withTime ? s.startTime : '', sportInfo(s.sport).label, min ? durText(min) : '', km ? kmText(km) : ''].filter(Boolean).join(' · ');
}

export const EFFORT = { easy: 'Facile', moderate: 'Effort moyen', hard: 'Effort dur' } as const;

export const openSession = (s: Session) => router.push({ pathname: '/session/[id]', params: { id: s.id } });

const styles = StyleSheet.create({
  key: { alignSelf: 'center', backgroundColor: COLORS.accent, paddingHorizontal: 9, paddingVertical: 1, transform: [{ skewX: '-12deg' }] },
  keyText: { color: COLORS.onAccent, fontSize: 17, lineHeight: 20, paddingRight: 2, ...FONT_TITLE },
  launch: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.cardAlt, alignItems: 'center', justifyContent: 'center' },
});
