import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Acts, durText, kmText, sessionKm, sessionMin, Volume, VOLUME_SPORTS } from '../../lib/calendarStats';
import { dayName, dayOfMonth } from '../../lib/dates';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { COLORS, FONT_TITLE, Icon } from '../ui';
import { ClubChip, KeyBadge, launchable, LaunchButton, metaLine, MyWhooshBadge, onMyWhoosh, openSession, toValidate } from './bits';

export interface WeekListHandle {
  scrollToDay: (day: string) => void;
}

// Semaine en liste : les 7 jours l'un sous l'autre. Jours passés en une ligne, aujourd'hui et la suite en cartes.
export const WeekList = forwardRef<
  WeekListHandle,
  {
    days: string[];
    today: string;
    byDate: Map<string, Session[]>;
    acts: Acts;
    data: Pick<AppData, 'sync' | 'profile'>;
    volume: Volume;
    top?: React.ReactNode;
    highlight?: Set<string>;
    onOpenDay: (day: string) => void;
  }
>(function WeekList({ days, today, byDate, acts, data, volume, top, highlight, onOpenDay }, ref) {
  const scroll = useRef<ScrollViewInstance>(null);
  const ys = useRef<Record<string, number>>({});
  useImperativeHandle(ref, () => ({
    scrollToDay: (d) => scroll.current?.scrollTo({ y: Math.max((ys.current[d] ?? 0) - 6, 0), animated: true }),
  }));

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 110 }}>
      {top}
      <Summary volume={volume} />
      {days.map((d) => {
        const list = byDate.get(d) ?? [];
        const past = d < today;
        const isToday = d === today;
        return (
          <View key={d} onLayout={(e) => (ys.current[d] = e.nativeEvent.layout.y)}>
            <Pressable onPress={() => onOpenDay(d)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${dayName(d)} ${dayOfMonth(d)}`}>
              <Text style={[styles.dayTitle, isToday && { color: COLORS.accentText }]}>
                {isToday ? "Aujourd'hui · " : ''}
                {dayName(d)} {dayOfMonth(d)}
              </Text>
            </Pressable>
            {!list.length ? (
              past ? (
                <Text style={styles.restPast}>Repos</Text>
              ) : (
                <View style={styles.rest}>
                  <Text style={{ color: COLORS.muted, fontSize: 14 }}>Repos</Text>
                </View>
              )
            ) : past ? (
              list.map((s) => <PastRow key={s.id} s={s} acts={acts} />)
            ) : (
              list.map((s) => <SessionCard key={s.id} s={s} acts={acts} data={data} focused={highlight?.has(s.id)} />)
            )}
          </View>
        );
      })}
    </ScrollView>
  );
});

/** Haut de la semaine : km par sport, temps fait sur le temps total */
export function Summary({ volume, inline }: { volume: Volume; inline?: boolean }) {
  const sports = VOLUME_SPORTS.filter((s) => volume.km[s]);
  const pct = volume.totalMin ? Math.min(volume.doneMin / volume.totalMin, 1) : 0;
  const kms = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2, flex: inline ? 1 : undefined }}>
      {sports.map((s) => (
        <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: sportInfo(s).color }} />
          <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: inline ? 12 : 14 }}>
            {kmText(volume.km[s] ?? 0)}
            {inline ? null : <Text style={{ color: COLORS.muted, fontWeight: '400' }}> {sportInfo(s).label.toLowerCase()}</Text>}
          </Text>
        </View>
      ))}
    </View>
  );
  const time = volume.totalMin ? `${durText(volume.doneMin) || '0 h'} faites sur ${durText(volume.totalMin)}` : 'Rien de prévu';
  if (inline) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 }}>
        {kms}
        <Text style={{ color: COLORS.muted, fontSize: 11 }}>{time}</Text>
      </View>
    );
  }
  return (
    <View style={styles.summary}>
      {sports.length ? kms : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: sports.length ? 8 : 0 }}>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%` }]} />
        </View>
        <Text style={{ color: COLORS.muted, fontSize: 12 }}>{time}</Text>
      </View>
    </View>
  );
}

/** Jour passé : une ligne par séance, ✓ faite, ◯ à valider, × manquée */
function PastRow({ s, acts }: { s: Session; acts: Acts }) {
  const km = sessionKm(s, acts);
  const pending = toValidate(s);
  return (
    <Pressable onPress={() => openSession(s)} accessibilityRole="button" style={({ pressed }) => [styles.pastRow, pressed && { opacity: 0.75 }]}>
      {s.status === 'done' ? (
        <Icon name="check" size={18} color={COLORS.success} stroke={2.6} />
      ) : pending ? (
        <View style={styles.ring} />
      ) : (
        <Icon name="x" size={16} color={COLORS.faint} stroke={2.4} />
      )}
      <Text
        numberOfLines={1}
        style={{ flex: 1, color: s.status === 'missed' ? COLORS.faint : COLORS.textSoft, fontSize: 14, textDecorationLine: s.status === 'missed' ? 'line-through' : 'none' }}
      >
        {sportInfo(s.sport).label} · {s.title || sportInfo(s.sport).label}
      </Text>
      {pending ? (
        <View style={styles.validate}>
          <Text style={{ color: COLORS.warning, fontSize: 11, fontWeight: '700' }}>À valider</Text>
        </View>
      ) : (
        <Text style={{ color: COLORS.muted, fontSize: 12 }}>{km ? kmText(km) : durText(sessionMin(s, acts))}</Text>
      )}
    </Pressable>
  );
}

/** Aujourd'hui et la suite : carte avec le liseré du sport */
function SessionCard({ s, acts, data, focused }: { s: Session; acts: Acts; data: Pick<AppData, 'sync' | 'profile'>; focused?: boolean }) {
  const color = sportInfo(s.sport).color;
  return (
    <Pressable
      onPress={() => openSession(s)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, focused && styles.focused, pressed && { opacity: 0.85 }]}
    >
      <View style={[styles.liseret, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.muted, fontSize: 12 }} numberOfLines={1}>
          {metaLine(s, acts)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          {s.status === 'done' ? <Icon name="check" size={16} color={COLORS.success} stroke={2.8} /> : null}
          <Text style={[styles.cardTitle, s.status === 'missed' && { textDecorationLine: 'line-through', color: COLORS.faint }]} numberOfLines={1}>
            {s.title || sportInfo(s.sport).label}
          </Text>
        </View>
      </View>
      {launchable(s) ? (
        <LaunchButton id={s.id} small />
      ) : (
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          {s.key ? <KeyBadge /> : null}
          {s.source === 'club' ? <ClubChip /> : null}
          {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dayTitle: { color: COLORS.text, fontSize: 21, lineHeight: 24, marginTop: 14, marginBottom: 8, marginLeft: 2, textTransform: 'uppercase', ...FONT_TITLE },
  summary: { backgroundColor: COLORS.card, borderRadius: 14, padding: 12 },
  bar: { flex: 1, height: 5, borderRadius: 3, backgroundColor: COLORS.line, overflow: 'hidden' },
  barFill: { height: 5, borderRadius: 3, backgroundColor: COLORS.accent },
  pastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 46,
    marginBottom: 6,
  },
  ring: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: COLORS.warning },
  validate: { backgroundColor: '#3B2C40', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  restPast: { color: COLORS.faint, fontSize: 13, marginLeft: 4, marginBottom: 4 },
  rest: { borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 14, marginBottom: 6 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 14,
    marginBottom: 8,
    overflow: 'hidden',
  },
  liseret: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 4, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  focused: { borderWidth: 2, borderColor: COLORS.accent },
});
