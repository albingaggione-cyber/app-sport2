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

/** La séance du jour en grand, posée sur la photo de son sport (dessinée derrière la liste) */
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
      <Pressable onPress={() => openSession(s)} accessibilityRole="button" accessibilityLabel={`Ouvrir ${title}`} style={{ height: Math.round((segs ? 424 : 340) * k) }}>
        <View style={{ width: room, marginTop: 12 }}>
          <Text style={styles.when}>{when}</Text>
          <Big size={size} numberOfLines={4} style={{ marginTop: 4 }}>
            {title}
          </Big>
          <View style={styles.badges}>
            {done ? <Icon name="check" size={24} color={COLORS.success} stroke={3} /> : null}
            {s.key ? <KeyBadge /> : null}
            {s.source === 'club' ? <ClubChip /> : null}
            {onMyWhoosh(s, data) ? <MyWhooshBadge name={trainerName(data.profile) ?? ''} /> : null}
          </View>
          <Text style={styles.facts}>{[min ? durText(min) : '', km ? kmText(km) : ''].filter(Boolean).join(' · ')}</Text>
          {pending ? (
            <Text style={[styles.facts, { color: COLORS.accentText }]}>À valider</Text>
          ) : s.intensity && !done ? (
            <Text style={[styles.facts, s.intensity === 'hard' && { color: COLORS.accentText }]}>{EFFORT[s.intensity]}</Text>
          ) : null}
        </View>
        {segs ? (
          <View style={styles.relief}>
            <Relief segs={segs} height={Math.round(138 * k)} />
          </View>
        ) : null}
      </Pressable>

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

/** Rien à faire ce jour-là : c'est voulu, et on montre la suite */
export function RestHero({ when, text, next }: { when: string; text: string; next?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ marginTop: 12, marginBottom: 26 }}>
      <Text style={styles.when}>{when}</Text>
      <Big size={78} style={{ marginTop: 4 }}>
        {text}
      </Big>
      {next ? (
        <Pressable onPress={next.onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
            {next.label}
          </Text>
          <Icon name="chevronRight" size={18} color={COLORS.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  when: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, marginBottom: 8, marginLeft: 3 },
  facts: { color: COLORS.text, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  // Le relief va d'un bord à l'autre de l'écran
  relief: { position: 'absolute', left: -20, right: -20, bottom: 0 },
  text: { color: COLORS.textSoft, fontSize: 16, lineHeight: 23, marginTop: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 },
});
