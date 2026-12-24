import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Acts, durText, kmText, sessionKm, sessionMin } from '../../lib/calendarStats';
import { effort, partLine } from '../../lib/relief';
import { PLACE_LABEL, planExercises } from '../../lib/renfo/plan';
import { sportInfo, trainerName } from '../../lib/sports';
import { AppData, Session } from '../../lib/types';
import { useLive } from '../../lib/useLive';
import { Relief } from '../Relief';
import { Big, Button, COLORS, fitTitle, glue, Icon } from '../ui';
import { ClubChip, EFFORT, KeyBadge, launchable, MyWhooshBadge, onMyWhoosh, openSession, toValidate } from './bits';

/** La séance du jour, en bas de sa photo (dessinée derrière la page) */
export function Hero({ s, acts, data, today }: { s: Session; acts: Acts; data: Pick<AppData, 'sync' | 'profile'>; today: string }) {
  const { width, height } = useWindowDimensions();
  // Petit écran : le bouton passe avant le relief, qui reste sur la page de la séance
  const small = height < 700;
  const segs = small ? null : effort(s);
  const title = glue(s.title || sportInfo(s.sport).label);
  const km = sessionKm(s, acts);
  const min = sessionMin(s, acts);
  const pending = toValidate(s, today);
  const done = s.status === 'done';
  const move = s.status === 'planned' && s.date >= today && s.source !== 'club';
  return (
    <View style={{ marginBottom: 12 }}>
      <Pressable onPress={() => openSession(s)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${title}`}>
        <View style={styles.badges}>
          {done ? <Icon name="check" size={24} color={COLORS.success} stroke={3} /> : null}
          {s.startTime ? <Text style={styles.when}>{s.startTime}</Text> : null}
          {s.key ? <KeyBadge /> : null}
          {s.source === 'club' ? <ClubChip /> : null}
          {s.source === 'club' ? <Text style={styles.when}>fait par les coachs</Text> : null}
          {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
        </View>
        <Big size={fitTitle(title, width - 40, small ? 50 : 66, 2, small ? 34 : 40)} numberOfLines={4} style={s.status === 'missed' && { color: COLORS.muted, textDecorationLine: 'line-through' }}>
          {title}
        </Big>
        <View style={styles.facts}>
          {min ? <Big size={34}>{glue(durText(min))}</Big> : null}
          {km ? <Big size={34}>{glue(kmText(km))}</Big> : null}
          {pending ? (
            <Text style={[styles.factText, { color: COLORS.accentText }]}>À valider</Text>
          ) : s.intensity && s.status === 'planned' ? (
            <Text style={[styles.factText, s.intensity === 'hard' && { color: COLORS.accentText }]}>{EFFORT[s.intensity]}</Text>
          ) : null}
        </View>
        {segs ? (
          <View style={styles.relief}>
            <Relief segs={segs} height={102} />
          </View>
        ) : null}
      </Pressable>

      <View style={styles.actions}>
        {launchable(s) ? (
          <Button label="Lancer la séance" onPress={() => router.push(`/renfo/${s.id}`)} style={{ flexGrow: 1 }} />
        ) : (
          <Button label={pending ? 'Valider' : 'Voir la séance'} onPress={() => openSession(s)} style={{ flexGrow: 1 }} />
        )}
        {launchable(s) ? <Button label="Détails" variant="secondary" onPress={() => openSession(s)} /> : null}
        {move ? <Button label="Déplacer" variant="secondary" onPress={() => router.push({ pathname: '/session/edit', params: { id: s.id } })} /> : null}
      </View>
    </View>
  );
}

/** Le contenu de la séance, sous l'affiche */
export function HeroText({ s }: { s: Session }) {
  const live = useLive();
  const exos = s.renfo ? planExercises(s.renfo).length : 0;
  if (exos)
    return (
      <Text style={styles.text}>
        {exos} exercice{exos > 1 ? 's' : ''} · {PLACE_LABEL[s.renfo!.place]}
      </Text>
    );
  if (!s.description) return null;
  return (
    <Text style={styles.text}>
      {live(s.description)
        .split('\n')
        .map((l, i) => {
          const { head } = partLine(l);
          const from = head ? l.toLowerCase().indexOf(head.toLowerCase()) + head.length : 0;
          return (
            <React.Fragment key={i}>
              {i ? '\n' : ''}
              {head ? <Text style={{ fontWeight: '800', color: COLORS.text }}>{l.slice(0, from)}</Text> : null}
              {l.slice(from)}
            </React.Fragment>
          );
        })}
    </Text>
  );
}

/** Rien à faire ce jour-là : c'est voulu */
export function RestHero({ text }: { text: string }) {
  return (
    <Big size={96} style={{ marginBottom: 20 }}>
      {text}
    </Big>
  );
}

const styles = StyleSheet.create({
  when: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 14, marginTop: 8 },
  factText: { color: COLORS.text, fontSize: 17, fontWeight: '700' },
  // Le relief va d'un bord à l'autre de l'écran
  relief: { marginHorizontal: -20, marginTop: 8 },
  text: { color: COLORS.textSoft, fontSize: 16, lineHeight: 23, marginTop: 8, marginBottom: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 },
});
