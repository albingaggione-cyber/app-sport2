import { router } from 'expo-router';
import React from 'react';
import { Animated, View } from 'react-native';
import { Acts } from '../../lib/calendarStats';
import { dayName, dayOfMonth } from '../../lib/dates';
import { AppData, Session } from '../../lib/types';
import { Button } from '../ui';
import { heroOf } from './bits';
import { Hero, RestHero } from './Hero';
import { SessionRow } from './SessionRow';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Vue Jour : la séance qui compte en grand avec tout son contenu, les autres en lignes.
export function DayView({
  day,
  today,
  list,
  acts,
  data,
  highlight,
  onScroll,
}: {
  day: string;
  today: string;
  list: Session[];
  acts: Acts;
  data: Pick<AppData, 'sync' | 'profile'>;
  highlight?: Set<string>;
  onScroll: React.ComponentProps<typeof Animated.ScrollView>['onScroll'];
}) {
  const hero = list.find((s) => highlight?.has(s.id)) ?? heroOf(list);
  const when = day === today ? "Aujourd'hui" : cap(`${dayName(day)} ${dayOfMonth(day)}`);
  return (
    <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
      {hero ? (
        <Hero s={hero} when={[when, hero.startTime].filter(Boolean).join(' · ')} acts={acts} data={data} today={today} lines={12} />
      ) : (
        <RestHero when={when} text={day < today ? 'Rien ce jour-là' : 'Repos'} />
      )}
      <View>
        {list
          .filter((s) => s !== hero)
          .map((s) => (
            <SessionRow key={s.id} s={s} label={s.startTime} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} />
          ))}
      </View>
      <Button label="Ajouter une séance" variant="secondary" style={{ marginTop: 14 }} onPress={() => router.push({ pathname: '/session/edit', params: { date: day } })} />
    </Animated.ScrollView>
  );
}
