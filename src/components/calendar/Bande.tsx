import { router } from 'expo-router';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Acts, durText, sessionMin } from '../../lib/calendarStats';
import { dayOfMonth, shortDayName } from '../../lib/dates';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { SPORT_PHOTOS } from '../Decor';
import { Big, Button, COLORS, fitTitle, glue, Icon } from '../ui';
import { ClubChip, EFFORT, KeyBadge, launchable, LaunchButton, metaLine, MyWhooshBadge, onMyWhoosh, openSession, StateWord, toValidate } from './bits';

// La semaine en bandes photo penchées, une par séance. La bande tourne, son contenu reste droit.

type Data = Pick<AppData, 'sync' | 'profile'>;
const TILT = 2;

function Slanted({ photo, faded, children }: { photo?: number; faded?: boolean; children: React.ReactNode }) {
  return (
    <View style={styles.bande}>
      <View pointerEvents="none" style={styles.tilt}>
        {photo ? (
          <View style={[styles.photo, faded && { opacity: 0.4 }]}>
            <Image source={photo} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
          </View>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function DayTag({ day, today, onPress }: { day?: string; today: string; onPress: () => void }) {
  if (!day) return <View style={styles.day} />;
  const ink = day === today ? COLORS.accentText : COLORS.text;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Ouvrir ${shortDayName(day)} ${dayOfMonth(day)}`} style={styles.day}>
      <Text maxFontSizeMultiplier={1.2} style={{ color: day === today ? ink : COLORS.muted, fontSize: 13, lineHeight: 15, fontWeight: '700', textTransform: 'capitalize' }}>
        {shortDayName(day)}
      </Text>
      <Big size={27} style={{ color: ink }}>
        {dayOfMonth(day)}
      </Big>
    </Pressable>
  );
}

/** Une séance de la semaine. `day` : seulement sur la première séance du jour */
export function Bande({ s, day, acts, data, today, focused, onDay }: { s: Session; day?: string; acts: Acts; data: Data; today: string; focused?: boolean; onDay: () => void }) {
  const missed = s.status === 'missed';
  const past = s.status !== 'planned' || toValidate(s, today);
  return (
    <Slanted photo={SPORT_PHOTOS[s.sport].petite} faded={past}>
      <View style={[styles.line, { minHeight: past ? 60 : 84 }]}>
        <DayTag day={day} today={today} onPress={onDay} />
        <Pressable onPress={() => openSession(s)} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minHeight: 48, justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
          <Big size={past ? 22 : 27} numberOfLines={2} style={[missed && { textDecorationLine: 'line-through', color: COLORS.faint }, focused && { color: COLORS.accentText }]}>
            {glue(s.title || sportInfo(s.sport).label)}
          </Big>
          {past ? null : (
            <Text style={styles.meta} numberOfLines={1}>
              {metaLine(s, acts)}
            </Text>
          )}
        </Pressable>
        <View style={{ alignItems: 'flex-end', gap: 5 }}>
          {s.key && !past ? <KeyBadge /> : null}
          {s.source === 'club' && !past ? <ClubChip /> : null}
          {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
          {missed ? null : <StateWord s={s} today={today} />}
        </View>
        {launchable(s) && !past ? <LaunchButton id={s.id} /> : null}
      </View>
    </Slanted>
  );
}

/** Jour sans séance */
export function BandeRepos({ day, today, onDay }: { day: string; today: string; onDay: () => void }) {
  return (
    <Slanted>
      <View style={[styles.line, { minHeight: day === today ? 120 : 52 }]}>
        <DayTag day={day} today={today} onPress={onDay} />
        <Big size={day === today ? 52 : 22} style={{ color: day === today ? COLORS.text : COLORS.muted }}>
          Repos
        </Big>
      </View>
    </Slanted>
  );
}

/** La séance d'aujourd'hui, en grand */
export function BandeDuJour({ s, acts, data, today }: { s: Session; acts: Acts; data: Data; today: string }) {
  const { width } = useWindowDimensions();
  const title = glue(s.title || sportInfo(s.sport).label);
  const min = sessionMin(s, acts);
  const go = launchable(s);
  const facts = [min ? durText(min) : '', s.intensity && s.status === 'planned' ? EFFORT[s.intensity] : ''].filter(Boolean).join(' · ');
  return (
    <Slanted photo={SPORT_PHOTOS[s.sport].grande}>
      <View style={styles.today}>
        <Pressable onPress={() => openSession(s)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${title}`} style={{ flexGrow: 1 }}>
          <Text style={styles.when}>{["Aujourd'hui", s.startTime].filter(Boolean).join(' · ')}</Text>
          <Big size={fitTitle(title, (width - 40) * 0.8, 54, 3)} numberOfLines={4} style={{ width: '82%', marginTop: 4 }}>
            {title}
          </Big>
          <View style={styles.facts}>
            {s.status === 'done' ? <Icon name="check" size={24} color={COLORS.success} stroke={3} /> : null}
            {facts ? <Text style={styles.factsText}>{facts}</Text> : null}
            {s.key ? <KeyBadge /> : null}
            {s.source === 'club' ? <ClubChip /> : null}
            {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
          </View>
        </Pressable>
        <Button label={go ? 'Lancer la séance' : 'Voir la séance'} onPress={() => (go ? router.push(`/renfo/${s.id}`) : openSession(s))} style={{ alignSelf: 'flex-start', paddingHorizontal: 34 }} />
      </View>
    </Slanted>
  );
}

const styles = StyleSheet.create({
  bande: { marginBottom: 5, paddingHorizontal: 20 },
  // Plus large que l'écran : les coins de la bande penchée restent dehors
  tilt: { position: 'absolute', top: 0, bottom: 0, left: -14, right: -14, backgroundColor: '#131E4C', overflow: 'hidden', transform: [{ rotate: `-${TILT}deg` }] },
  // Redressée, et un peu plus grande pour couvrir les coins
  photo: { position: 'absolute', top: -9, bottom: -9, left: -6, right: -6, transform: [{ rotate: `${TILT}deg` }] },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  day: { width: 40, minHeight: 48, justifyContent: 'center' },
  meta: { color: COLORS.text, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  today: { minHeight: 250, paddingTop: 22, paddingBottom: 20, gap: 14 },
  when: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 },
  factsText: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
});
