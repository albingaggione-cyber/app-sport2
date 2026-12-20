import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Acts, durText, kmText, sessionKm, sessionMin } from '../../lib/calendarStats';
import { formatLong } from '../../lib/dates';
import { PLACE_LABEL, planExercises } from '../../lib/renfo/plan';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { useLive } from '../../lib/useLive';
import { PowerChart } from '../BikeWorkout';
import { COLORS, FONT_TITLE, Icon } from '../ui';
import { ClubChip, KeyBadge, launchable, LaunchButton, metaLine, MyWhooshBadge, onMyWhoosh, openSession, toValidate } from './bits';

// Vue Jour : le contenu de chaque séance, sans avoir à l'ouvrir.
export function DayView({
  day,
  today,
  list,
  acts,
  data,
  highlight,
  onStep,
}: {
  day: string;
  today: string;
  list: Session[];
  acts: Acts;
  data: Pick<AppData, 'sync' | 'profile'>;
  highlight?: Set<string>;
  onStep: (dir: number) => void;
}) {
  const live = list.filter((s) => s.status !== 'missed');
  const min = live.reduce((t, s) => t + sessionMin(s, acts), 0);
  const km = live.reduce((t, s) => t + sessionKm(s, acts), 0);
  const stats = live.length
    ? [`${live.length} séance${live.length > 1 ? 's' : ''}`, durText(min), km ? kmText(km) : ''].filter(Boolean).join(' · ')
    : day < today
      ? 'Rien de fait'
      : 'Repos';

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 40 }}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" onPress={() => onStep(-1)} hitSlop={8} accessibilityLabel="Jour précédent" style={styles.chev}>
          <Icon name="chevronLeft" color={COLORS.textSoft} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.title}>{formatLong(day).replace(/ \d{4}$/, '')}</Text>
          <Text style={{ color: COLORS.muted, fontSize: 12 }}>{stats}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => onStep(1)} hitSlop={8} accessibilityLabel="Jour suivant" style={styles.chev}>
          <Icon name="chevronRight" color={COLORS.textSoft} />
        </Pressable>
      </View>

      {list.map((s) => (
        <DayCard key={s.id} s={s} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} />
      ))}

      <Pressable
        onPress={() => router.push({ pathname: '/session/edit', params: { date: day } })}
        accessibilityRole="button"
        style={({ pressed }) => [styles.add, pressed && { opacity: 0.7 }]}
      >
        <Icon name="plus" size={18} color={COLORS.textSoft} />
        <Text style={{ color: COLORS.textSoft, fontWeight: '600', fontSize: 15 }}>Ajouter une séance ce jour</Text>
      </Pressable>
    </ScrollView>
  );
}

function DayCard({ s, acts, data, today, focused }: { s: Session; acts: Acts; data: Pick<AppData, 'sync' | 'profile'>; today: string; focused?: boolean }) {
  const live = useLive();
  const color = sportInfo(s.sport).color;
  const pending = toValidate(s, today);
  const exos = s.renfo ? planExercises(s.renfo) : [];
  return (
    <View style={[styles.card, focused && styles.focused, s.status === 'missed' && { opacity: 0.6 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <Text style={{ color: COLORS.muted, fontSize: 13, flex: 1 }} numberOfLines={1}>
          {metaLine(s, acts)}
        </Text>
        {s.key ? <KeyBadge /> : null}
        {s.source === 'club' ? <ClubChip /> : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
        {s.status === 'done' ? <Icon name="check" size={20} color={COLORS.success} stroke={2.8} /> : null}
        <Text style={[styles.cardTitle, s.status === 'missed' && { textDecorationLine: 'line-through' }]} numberOfLines={2}>
          {s.title || sportInfo(s.sport).label}
        </Text>
        {launchable(s) ? <LaunchButton id={s.id} /> : null}
      </View>

      {s.renfo ? (
        <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 2 }}>
          {exos.length} exercice{exos.length > 1 ? 's' : ''} · {PLACE_LABEL[s.renfo.place]}
        </Text>
      ) : null}
      {s.steps?.length ? <PowerChart steps={s.steps} height={56} /> : null}
      {s.description && !s.renfo ? (
        <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 20, marginTop: 6 }} numberOfLines={8}>
          {live(s.description)}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
        {pending ? (
          <View style={styles.validate}>
            <Text style={{ color: COLORS.warning, fontSize: 12, fontWeight: '700' }}>À valider</Text>
          </View>
        ) : null}
        {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
        <View style={{ flex: 1 }} />
        {s.status === 'planned' && s.date >= today && s.source !== 'club' ? (
          <SmallButton label="Déplacer" onPress={() => router.push({ pathname: '/session/edit', params: { id: s.id } })} />
        ) : null}
        <SmallButton label={pending ? 'Valider' : 'Détails'} onPress={() => openSession(s)} />
      </View>
    </View>
  );
}

function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.small, pressed && { opacity: 0.7 }]}>
      <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  chev: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: COLORS.text, fontSize: 24, lineHeight: 27, textTransform: 'uppercase', ...FONT_TITLE },
  card: { backgroundColor: COLORS.card, borderRadius: 16, padding: 14, marginBottom: 10 },
  cardTitle: { flex: 1, color: COLORS.text, fontSize: 26, lineHeight: 28, textTransform: 'uppercase', ...FONT_TITLE },
  focused: { borderWidth: 2, borderColor: COLORS.accent },
  validate: { backgroundColor: '#3B2C40', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  small: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 16,
    marginTop: 4,
  },
});
