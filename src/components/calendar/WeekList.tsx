import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Acts, durText, kmText, Volume, VOLUME_SPORTS } from '../../lib/calendarStats';
import { dayOfMonth, shortDayName } from '../../lib/dates';
import { sportInfo } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { COLORS, GroupLabel } from '../ui';
import { heroOf, openSession } from './bits';
import { Hero, RestHero } from './Hero';
import { RestRow, SessionRow } from './SessionRow';

export interface WeekListHandle {
  scrollToDay: (day: string) => void;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const label = (d: string) => `${cap(shortDayName(d))} ${dayOfMonth(d)}`;

// Semaine en liste : aujourd'hui en grand, puis la suite, puis ce qui est passé.
export const WeekList = forwardRef<
  WeekListHandle,
  {
    days: string[];
    today: string;
    byDate: Map<string, Session[]>;
    acts: Acts;
    data: Pick<AppData, 'sync' | 'profile'>;
    volume: Volume;
    /** Ce qui attend une réponse, juste sous aujourd'hui */
    alert?: React.ReactNode;
    /** L'objectif et le plan de saison, en bas */
    foot?: React.ReactNode;
    /** À la place des 7 jours quand le calendrier n'a encore aucune séance */
    empty?: React.ReactNode;
    highlight?: Set<string>;
    onOpenDay: (day: string) => void;
    onScroll: React.ComponentProps<typeof Animated.ScrollView>['onScroll'];
  }
>(function WeekList({ days, today, byDate, acts, data, volume, alert, foot, empty, highlight, onOpenDay, onScroll }, ref) {
  const scroll = useRef<ScrollViewInstance>(null);
  const ys = useRef<Record<string, number>>({});
  useImperativeHandle(ref, () => ({
    scrollToDay: (d) => scroll.current?.scrollTo({ y: Math.max((ys.current[d] ?? 0) - 6, 0), animated: true }),
  }));
  if (empty)
    return (
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
        {empty}
        {foot}
      </Animated.ScrollView>
    );

  const now = days.includes(today);
  const todays = now ? (byDate.get(today) ?? []) : [];
  const hero = heroOf(todays);
  const past = days.filter((d) => now && d < today);
  const next = days.flatMap((d) => (now && d > today ? (byDate.get(d) ?? []).filter((s) => s.status === 'planned').map((s) => ({ d, s })) : []))[0];
  const day = (d: string) => {
    const list = byDate.get(d) ?? [];
    return (
      <View key={d} onLayout={(e) => (ys.current[d] = e.nativeEvent.layout.y)}>
        {list.length ? (
          list.map((s, i) => <SessionRow key={s.id} s={s} label={i ? undefined : label(d)} onLabel={() => onOpenDay(d)} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} />)
        ) : (
          <RestRow label={label(d)} onLabel={() => onOpenDay(d)} text="Repos" />
        )}
      </View>
    );
  };

  return (
    <Animated.ScrollView ref={scroll as never} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
      {now ? (
        <View onLayout={(e) => (ys.current[today] = e.nativeEvent.layout.y)}>
          {hero ? (
            <Hero s={hero} when={["Aujourd'hui", hero.startTime].filter(Boolean).join(' · ')} acts={acts} data={data} today={today} lines={5} />
          ) : (
            <RestHero
              when="Aujourd'hui"
              text="Repos"
              next={next && { label: `${label(next.d)} · ${next.s.title || sportInfo(next.s.sport).label}`, onPress: () => openSession(next.s) }}
            />
          )}
          {todays
            .filter((s) => s !== hero)
            .map((s) => (
              <SessionRow key={s.id} s={s} label={s.startTime || '–'} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} />
            ))}
        </View>
      ) : (
        <View style={{ height: 6 }} />
      )}
      {alert}
      {days.filter((d) => (now ? d > today : true)).map(day)}
      {past.length ? <GroupLabel>Plus tôt cette semaine</GroupLabel> : null}
      {past.map(day)}
      <Summary volume={volume} />
      {foot}
    </Animated.ScrollView>
  );
});

/** Le total de la semaine : km par sport, temps fait sur le temps prévu */
export function Summary({ volume, inline }: { volume: Volume; inline?: boolean }) {
  const sports = VOLUME_SPORTS.filter((s) => volume.km[s]);
  const pct = volume.totalMin ? Math.min(volume.doneMin / volume.totalMin, 1) : 0;
  const kms = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2, flex: inline ? 1 : undefined }}>
      {sports.map((s) => (
        <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: sportInfo(s).color }} />
          <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: inline ? 13 : 15 }}>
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 6 }}>
        {kms}
        <Text style={{ color: COLORS.muted, fontSize: 13 }}>{time}</Text>
      </View>
    );
  }
  return (
    <View style={styles.summary}>
      {sports.length ? kms : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%` }]} />
        </View>
        <Text style={{ color: COLORS.muted, fontSize: 14 }}>{time}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 16, paddingBottom: 16, gap: 10 },
  bar: { flex: 1, height: 8, backgroundColor: COLORS.cardAlt, transform: [{ skewX: '-12deg' }], overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: COLORS.text },
});
