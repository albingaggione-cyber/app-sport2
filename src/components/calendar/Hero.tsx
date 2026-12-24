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

/** La séance du jour en grand, posée sur la photo de son sport (dessinée derrière la page) */
export function Hero({ s, when, acts, data, today, lines }: { s: Session; when: string; acts: Acts; data: Pick<AppData, 'sync' | 'profile'>; today: string; lines: number }) {
  const live = useLive();
  const { width } = useWindowDimensions();
  const k = Math.min(width / 390, 1.25);
  const segs = effort(s);
  const title = glue(s.title || sportInfo(s.sport).label);
  // Le coureur occupe la droite : le titre reste dans la moitié gauche
  const room = (width - 40) * (s.sport === 'run' ? 0.56 : s.sport === 'bike' ? 0.6 : 0.95);
  const size = fitTitle(title, room, Math.round(52 * k), 3);
  const km = sessionKm(s, acts);
  const min = sessionMin(s, acts);
  const pending = toValidate(s, today);
  const done = s.status === 'done';
  const exos = s.renfo ? planExercises(s.renfo).length : 0;
  const move = s.status === 'planned' && s.date >= today && s.source !== 'club';
  return (
    <View style={{ marginBottom: 16 }}>
      <Pressable onPress={() => openSession(s)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${title}`} style={{ height: Math.round((segs ? 400 : 370) * k) }}>
        <View style={{ width: room, marginTop: 12 }}>
          <Text style={styles.when}>{when}</Text>
          <Big size={size} numberOfLines={4} style={{ marginTop: 4 }}>
            {title}
          </Big>
          <View style={styles.badges}>
            {done ? <Icon name="check" size={24} color={COLORS.success} stroke={3} /> : null}
            {s.key ? <KeyBadge /> : null}
            {s.source === 'club' ? <ClubChip /> : null}
            {s.source === 'club' ? <Text style={styles.when}>fait par les coachs</Text> : null}
            {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
          </View>
        </View>
        {segs ? (
          <View style={styles.relief}>
            <Relief segs={segs} height={Math.round(138 * k)} />
          </View>
        ) : null}
      </Pressable>

      <View style={styles.facts}>
        {min ? <Big size={36}>{glue(durText(min))}</Big> : null}
        {km ? <Big size={36}>{glue(kmText(km))}</Big> : null}
        {pending ? (
          <Text style={[styles.factText, { color: COLORS.accentText }]}>À valider</Text>
        ) : s.intensity && !done ? (
          <Text style={[styles.factText, s.intensity === 'hard' && { color: COLORS.accentText }]}>{EFFORT[s.intensity]}</Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        {launchable(s) ? (
          <Button label="Lancer la séance" onPress={() => router.push(`/renfo/${s.id}`)} style={{ flexGrow: 1 }} />
        ) : (
          <Button label={pending ? 'Valider' : 'Voir la séance'} onPress={() => openSession(s)} style={{ flexGrow: 1 }} />
        )}
        {launchable(s) ? <Button label="Détails" variant="secondary" onPress={() => openSession(s)} /> : null}
        {move ? <Button label="Déplacer" variant="secondary" onPress={() => router.push({ pathname: '/session/edit', params: { id: s.id } })} /> : null}
      </View>

      {exos ? (
        <Text style={styles.text}>
          {exos} exercice{exos > 1 ? 's' : ''} · {PLACE_LABEL[s.renfo!.place]}
        </Text>
      ) : s.description ? (
        <Text style={styles.text} numberOfLines={lines}>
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
      ) : null}
    </View>
  );
}

/** Rien à faire ce jour-là : c'est voulu */
export function RestHero({ when, text }: { when: string; text: string }) {
  return (
    <View style={{ marginTop: 12, marginBottom: 26 }}>
      <Text style={styles.when}>{when}</Text>
      <Big size={78} style={{ marginTop: 4 }}>
        {text}
      </Big>
    </View>
  );
}

const styles = StyleSheet.create({
  when: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, marginBottom: 8, marginLeft: 3 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 14, marginTop: 14 },
  factText: { color: COLORS.text, fontSize: 17, fontWeight: '700' },
  // Le relief va d'un bord à l'autre de l'écran
  relief: { position: 'absolute', left: -20, right: -20, bottom: 0 },
  text: { color: COLORS.textSoft, fontSize: 16, lineHeight: 23, marginTop: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 },
});
