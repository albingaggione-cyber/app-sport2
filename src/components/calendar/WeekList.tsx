import React, { useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { Acts, durText, kmText, Volume, VOLUME_SPORTS } from '../../lib/calendarStats';
import { sportInfo } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { COLORS } from '../ui';
import { Bande, BandeDuJour, BandeRepos } from './Bande';
import { heroOf } from './bits';

// La semaine en bandes, du lundi au dimanche, aujourd'hui en grand.
export function WeekList({
  days,
  today,
  byDate,
  acts,
  data,
  volume,
  alert,
  foot,
  empty,
  highlight,
  onOpenDay,
}: {
  days: string[];
  today: string;
  byDate: Map<string, Session[]>;
  acts: Acts;
  data: Pick<AppData, 'sync' | 'profile'>;
  volume: Volume;
  /** Ce qui attend une réponse, sous la semaine */
  alert?: React.ReactNode;
  /** L'objectif et le plan de saison, en bas */
  foot?: React.ReactNode;
  /** À la place des 7 jours quand le calendrier n'a encore aucune séance */
  empty?: React.ReactNode;
  highlight?: Set<string>;
  onOpenDay: (day: string) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  if (empty)
    return (
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
        {empty}
        {foot}
      </ScrollView>
    );

  // En fin de semaine, les jours passés pousseraient aujourd'hui hors de l'écran : on ouvre juste au-dessus
  const place = (y: number) => {
    if (placed.current) return;
    placed.current = true;
    if (y > 260) requestAnimationFrame(() => scroll.current?.scrollTo({ y: y - 76, animated: false }));
  };
  return (
    <ScrollView ref={scroll as never} contentContainerStyle={{ paddingTop: 10, paddingBottom: 40 }}>
      {days.map((d) => {
        const list = byDate.get(d) ?? [];
        const hero = d === today ? heroOf(list) : undefined;
        const open = () => onOpenDay(d);
        const rest = list.filter((s) => s !== hero);
        return (
          <View key={d} onLayout={d === today ? (e) => place(e.nativeEvent.layout.y) : undefined}>
            {hero ? <BandeDuJour s={hero} acts={acts} data={data} today={today} /> : null}
            {rest.map((s, i) => (
              <Bande key={s.id} s={s} day={i || hero ? undefined : d} onDay={open} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} />
            ))}
            {list.length ? null : <BandeRepos day={d} today={today} onDay={open} />}
          </View>
        );
      })}
      <View style={{ paddingHorizontal: 20, paddingTop: 14 }}>
        {alert}
        <Summary volume={volume} />
        {foot}
      </View>
    </ScrollView>
  );
}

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
