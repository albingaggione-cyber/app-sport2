import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Acts, durText, kmText, sessionKm, sessionMin, Volume, VOLUME_SPORTS } from '../../lib/calendarStats';
import { dayName, dayOfMonth } from '../../lib/dates';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { COLORS, FONT_TITLE, Icon, SportBadge } from '../ui';
import { DayCard } from './DayView';
import { ClubChip, KeyBadge, launchable, LaunchButton, metaLine, MyWhooshBadge, onMyWhoosh, openSession, toValidate } from './bits';

export interface WeekListHandle {
  scrollToDay: (day: string) => void;
}

// Semaine en liste : les 7 jours l'un sous l'autre. Jours passés en une ligne, aujourd'hui en grand avec son contenu, la suite en cartes.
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
    /** À la place des 7 jours quand le calendrier n'a encore aucune séance */
    empty?: React.ReactNode;
    highlight?: Set<string>;
    onOpenDay: (day: string) => void;
  }
>(function WeekList({ days, today, byDate, acts, data, volume, top, empty, highlight, onOpenDay }, ref) {
  const scroll = useRef<ScrollViewInstance>(null);
  const ys = useRef<Record<string, number>>({});
  const opened = useRef(false);
  useImperativeHandle(ref, () => ({
    scrollToDay: (d) => scroll.current?.scrollTo({ y: Math.max((ys.current[d] ?? 0) - 6, 0), animated: true }),
  }));

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 110 }}>
      {top}
      {empty ?? <Summary volume={volume} />}
      {(empty ? [] : days).map((d) => {
        const list = byDate.get(d) ?? [];
        const past = d < today;
        const isToday = d === today;
        return (
          <View key={d} onLayout={(e) => {
              const y = (ys.current[d] = e.nativeEvent.layout.y);
              // À l'ouverture, en fin de semaine : aujourd'hui d'abord, les jours passés au-dessus
              if (isToday && !opened.current) {
                opened.current = true;
                if (y > 340) scroll.current?.scrollTo({ y: y - 6, animated: false });
              }
            }}>
            <Pressable onPress={() => onOpenDay(d)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${dayName(d)} ${dayOfMonth(d)}`} style={styles.dayHead}>
              <Text style={[styles.dayTitle, isToday && { color: COLORS.accentText, fontSize: 25, lineHeight: 28 }]}>
                {isToday ? "Aujourd'hui · " : ''}
                {dayName(d)} {dayOfMonth(d)}
              </Text>
              {!list.length ? <Text style={{ color: COLORS.faint, fontSize: 14 }}>Repos</Text> : null}
            </Pressable>
            {list.map((s) =>
              past ? (
                <PastRow key={s.id} s={s} acts={acts} />
              ) : isToday && s.status !== 'missed' ? (
                <DayCard key={s.id} s={s} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} lines={4} />
              ) : (
                <SessionCard key={s.id} s={s} acts={acts} data={data} focused={highlight?.has(s.id)} />
              ),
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

/** Jours à venir : carte avec le pictogramme du sport */
function SessionCard({ s, acts, data, focused }: { s: Session; acts: Acts; data: Pick<AppData, 'sync' | 'profile'>; focused?: boolean }) {
  return (
    <Pressable
      onPress={() => openSession(s)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, focused && styles.focused, pressed && { opacity: 0.85 }]}
    >
      <SportBadge sport={s.sport} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Text style={{ color: COLORS.muted, fontSize: 12.5, flexShrink: 1 }} numberOfLines={1}>
            {metaLine(s, acts)}
          </Text>
          {s.key ? <KeyBadge /> : null}
          {s.source === 'club' ? <ClubChip /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          {s.status === 'done' ? <Icon name="check" size={16} color={COLORS.success} stroke={2.8} /> : null}
          <Text style={[styles.cardTitle, s.status === 'missed' && { textDecorationLine: 'line-through', color: COLORS.faint }]} numberOfLines={1}>
            {s.title || sportInfo(s.sport).label}
          </Text>
        </View>
      </View>
      {launchable(s) ? <LaunchButton id={s.id} small /> : onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dayHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 14, marginBottom: 8, marginHorizontal: 2 },
  dayTitle: { color: COLORS.text, fontSize: 21, lineHeight: 24, textTransform: 'uppercase', ...FONT_TITLE },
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  focused: { borderWidth: 2, borderColor: COLORS.accent },
});
