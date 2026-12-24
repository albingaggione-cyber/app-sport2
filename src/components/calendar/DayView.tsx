import { router } from 'expo-router';
import React, { useState } from 'react';
import { Animated, View } from 'react-native';
import { Acts } from '../../lib/calendarStats';
import { AppData, Session } from '../../lib/types';
import { Button } from '../ui';
import { Hero, HeroText, RestHero } from './Hero';
import { SessionRow } from './SessionRow';

// D'un jour à l'autre, la page a la même hauteur : la reprendre évite que le titre saute à l'arrivée
let lastHeight = 0;

// Vue Jour : une affiche. La séance qui compte en bas de la photo, les autres dessous, le détail en descendant.
export function DayView({
  day,
  today,
  hero,
  list,
  acts,
  data,
  highlight,
  onScroll,
  foot,
}: {
  day: string;
  today: string;
  hero?: Session;
  list: Session[];
  acts: Acts;
  data: Pick<AppData, 'sync' | 'profile'>;
  highlight?: Set<string>;
  onScroll: React.ComponentProps<typeof Animated.ScrollView>['onScroll'];
  foot?: React.ReactNode;
}) {
  const [height, setHeight] = useState(lastHeight);
  return (
    <Animated.ScrollView onLayout={(e) => setHeight((lastHeight = e.nativeEvent.layout.height))} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}>
      <View style={{ minHeight: height, justifyContent: 'flex-end', paddingTop: 90, paddingBottom: 8 }}>
        {hero ? <Hero s={hero} acts={acts} data={data} today={today} /> : <RestHero text={day < today ? 'Rien ce jour-là' : 'Repos'} />}
        {list
          .filter((s) => s !== hero)
          .map((s) => (
            <SessionRow key={s.id} s={s} label={s.startTime} acts={acts} data={data} today={today} focused={highlight?.has(s.id)} />
          ))}
      </View>
      {hero ? <HeroText s={hero} /> : null}
      {foot}
      <Button label="Ajouter une séance" variant="secondary" style={{ marginTop: 14 }} onPress={() => router.push({ pathname: '/session/edit', params: { date: day } })} />
    </Animated.ScrollView>
  );
}
