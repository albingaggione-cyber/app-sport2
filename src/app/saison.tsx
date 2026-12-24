import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { jMoins, jourDe } from '../components/Affiche';
import { Halo, TopBar } from '../components/Decor';
import { Montagnes } from '../components/Montagnes';
import { Appear } from '../components/motion';
import { Big, Button, Card, COLORS, fitTitle, glue, Icon, Muted, SportBadge, Title } from '../components/ui';
import { addDays, formatShort, toDateFr, todayISO } from '../lib/dates';
import {
  blocksToReview,
  CALIBRATION_DAYS,
  calibrationDay,
  currentBlock,
  isEasyWeek,
  mondayOf,
  seasonDrift,
  splitLabel,
  statusLabel,
  weekOfBlock,
  weeksIn,
} from '../lib/season';
import { useStore } from '../lib/store';
import { Cap, Goal, SeasonBlock, SeasonPlan } from '../lib/types';
import { useLive } from '../lib/useLive';

function askCoach(text: string) {
  router.push({ pathname: '/coach', params: { prefill: text, t: String(Date.now()) } });
}

/** Ce que les coachs du club veulent travailler en ce moment : l'athlète voit d'où vient l'orientation de son plan */
function CapClub({ caps }: { caps?: Cap[] }) {
  const today = todayISO();
  const actifs = (caps ?? []).filter((c) => c.fin >= today);
  if (!actifs.length) return null;
  return (
    <Card>
      <Title>Cap du club</Title>
      {actifs.map((c, i) => (
        <View key={c.id} style={i ? { borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10, marginTop: 10 } : undefined}>
          <Text style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 22 }}>{c.texte}</Text>
          <Muted style={{ marginTop: 4 }}>
            {c.debut > today ? `Du ${toDateFr(c.debut)} au ${toDateFr(c.fin)}` : `Jusqu'au ${toDateFr(c.fin)}`} · {c.auteur}
          </Muted>
        </View>
      ))}
    </Card>
  );
}

/** Vue « Saison » : les blocs jusqu'aux échéances, où on en est, ce qu'on accentue. */
export default function SeasonScreen() {
  const { data } = useStore();
  const live = useLive();
  const plan = data.season;
  const today = todayISO();
  const goals = [...data.goals].filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date));

  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const page = { paddingHorizontal: 20, paddingTop: insets.top + 70, paddingBottom: insets.bottom + 40 };

  if (!plan?.blocks.length) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
        <ScrollView contentContainerStyle={page}>
          <Halo />
          <Big size={60}>Ta saison, bloc par bloc</Big>
          <Muted style={{ fontSize: 16, lineHeight: 23, marginTop: 12, marginBottom: 20 }}>
            Le coach la construit jusqu'à {goals.length ? goals.map((g) => g.name).join(', ') : 'ta prochaine course'}, et t'explique pourquoi.
          </Muted>
          {goals.length ? null : <Button label="Ajouter ma course" variant="secondary" onPress={() => router.navigate('/moi')} />}
          <Button label="Demander mon plan" onPress={() => askCoach('Construis mon plan de saison jusqu’à mes échéances.')} />
          <View style={{ height: 20 }} />
          <CapClub caps={data.capClub} />
        </ScrollView>
        <TopBar />
      </View>
    );
  }

  const now = currentBlock(plan, today);
  const cal = calibrationDay(plan, today);
  const toReview = blocksToReview(plan, today);
  const drift = seasonDrift(data);
  const first = plan.blocks[0]?.start ?? today;
  const last = plan.blocks[plan.blocks.length - 1]?.end ?? today;
  const races = goals.filter((g) => g.date <= addDays(last, 14));
  const headline = `${plan.blocks.length > 1 ? `${count(plan.blocks.length)} blocs` : 'Un bloc'}${races.length ? `, ${races.length > 1 ? `${count(races.length).toLowerCase()} courses` : 'une course'}` : ''}`;
  // Les autres blocs et les échéances, dans l'ordre des dates
  const rest = [
    ...plan.blocks.filter((b) => b !== now).map((b) => ({ day: b.start, el: <BlockRow key={b.id} block={b} today={today} /> })),
    ...goals.map((g) => ({ day: g.date, el: <GoalRow key={g.id} goal={g} /> })),
  ].sort((x, y) => x.day.localeCompare(y.day));

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView contentContainerStyle={page}>
        <Big size={fitTitle(headline, width - 40, 64, 3)}>{headline}</Big>
        <Muted style={{ fontSize: 16, marginTop: 10 }}>
          {formatShort(first)} → {formatShort(last)}
          {plan.status === 'calibre' ? '' : ` · ${statusLabel(plan).toLowerCase()}`}
        </Muted>
        {cal !== undefined ? <Progress value={cal} max={CALIBRATION_DAYS} color={COLORS.accent} /> : null}
        <Montagnes blocks={plan.blocks} goals={goals} current={now} today={today} />
        <Muted style={{ marginBottom: 18 }}>Heures par semaine</Muted>

        {drift.length ? (
          <Card>
            <Title>Plan à mettre à jour</Title>
            {drift.map((d) => (
              <Text key={d} style={styles.text}>
                • {d}
              </Text>
            ))}
            <Button
              label="Mettre le plan à jour"
              variant="secondary"
              style={{ marginTop: 10 }}
              onPress={() =>
                askCoach(`Des choses ont changé depuis mon plan de saison : ${drift.join(' ; ')}. Mets le plan à jour et corrige les séances prévues qui en dépendent.`)
              }
            />
          </Card>
        ) : null}

        {now ? <CurrentBlock block={now} today={today} /> : null}

        <View style={{ marginTop: 14, borderBottomWidth: 1, borderBottomColor: COLORS.line }}>{rest.map((x) => x.el)}</View>

        <View style={{ height: 18 }} />
        <CapClub caps={data.capClub} />

        <Title>Pourquoi ce plan</Title>
        <Text style={styles.text}>{live(plan.summary)}</Text>
        {plan.why ? <Text style={[styles.text, { marginTop: 10 }]}>{live(plan.why)}</Text> : null}
        <History plan={plan} />

        {toReview.length ? (
          <Button
            label={`Bilan du bloc ${glue(live(toReview[0].title))}`}
            style={{ marginTop: 18 }}
            onPress={() => askCoach(`Fais le bilan du bloc « ${toReview[0].title} » et ajuste la suite du plan si besoin.`)}
          />
        ) : null}
        <Button label="Discuter du plan avec le coach" variant="secondary" style={{ marginTop: toReview.length ? 6 : 18 }} onPress={() => askCoach('J’aimerais revoir mon plan de saison : ')} />
      </ScrollView>
      <TopBar />
    </View>
  );
}

const count = (n: number) => ['', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix'][n] ?? String(n);

function Progress({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <View style={{ height: 8, transform: [{ skewX: '-12deg' }], backgroundColor: COLORS.cardAlt, overflow: 'hidden', marginTop: 12 }}>
      <View style={{ width: `${Math.min(100, (value / max) * 100)}%`, height: 8, backgroundColor: color }} />
    </View>
  );
}

function GoalRow({ goal }: { goal: Goal }) {
  return (
    <Pressable onPress={() => router.push(`/objectif/${goal.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Big size={26} style={{ color: COLORS.accentText, width: 74 }} numberOfLines={1}>
        {jMoins(goal)}
      </Big>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{goal.name}</Text>
        <Muted>
          {jourDe(goal)}
          {goal.targets ? ` · ${goal.targets}` : ''}
        </Muted>
      </View>
      <Icon name="chevronRight" size={18} color={COLORS.muted} />
    </Pressable>
  );
}

/** Séances par sport et par semaine : l'icône, le nombre, la part du club */
function Splits({ block: b }: { block: SeasonBlock }) {
  const list = (b.split ?? []).filter((x) => x.club + x.coach > 0);
  if (!list.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
      {list.map((x) => (
        <View key={x.sport} accessible accessibilityLabel={`${splitLabel(x)} par semaine`} style={styles.split}>
          <SportBadge sport={x.sport} size={28} />
          <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: '700' }}>
            {x.club + x.coach} / sem.
            {x.club ? <Text style={{ color: COLORS.muted, fontWeight: '400' }}>{x.coach ? ` · ${x.club} club` : ' · club'}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Details({ block: b, focus = true }: { block: SeasonBlock; focus?: boolean }) {
  const live = useLive();
  return (
    <View style={{ gap: 8 }}>
      {focus ? <Text style={styles.text}>{live(b.focus)}</Text> : null}
      {b.why ? (
        <Text style={styles.text}>
          <Text style={{ color: COLORS.text, fontWeight: '800' }}>Pourquoi : </Text>
          {live(b.why)}
        </Text>
      ) : null}
      <Splits block={b} />
      {b.easyWeeks?.length ? (
        <Muted>
          Semaine plus légère : {b.easyWeeks.map((w) => formatShort(mondayOf(w))).join(', ')}
        </Muted>
      ) : null}
      {b.review ? (
        <View style={{ backgroundColor: COLORS.card, borderRadius: 14, padding: 14 }}>
          <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15, marginBottom: 2 }}>Bilan du coach</Text>
          <Text style={styles.text}>{live(b.review)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function CurrentBlock({ block: b, today }: { block: SeasonBlock; today: string }) {
  const live = useLive();
  return (
    <View style={{ borderLeftWidth: 5, borderLeftColor: COLORS.accent, paddingLeft: 15 }}>
      <Big size={36}>{live(b.title)}</Big>
      <Muted style={{ fontSize: 15, marginTop: 4, marginBottom: 10 }}>
        {formatShort(b.start)} → {formatShort(b.end)} · sem. {weekOfBlock(b, today)} sur {weeksIn(b)}
        {isEasyWeek(b, today) ? ', plus légère' : ''}
      </Muted>
      <Details block={b} />
    </View>
  );
}

/** Un bloc passé ou à venir, sur une ligne ; le toucher ouvre son contenu et son pourquoi */
function BlockRow({ block: b, today }: { block: SeasonBlock; today: string }) {
  const live = useLive();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? 'Replie le bloc' : 'Affiche le contenu et le pourquoi du bloc'}
        style={styles.row}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>{live(b.title)}</Text>
          <Muted>
            {formatShort(b.start)} → {formatShort(b.end)} · {weeksIn(b)} sem.
            {b.hours ? ` · ${b.hours} h` : ''}
          </Muted>
        </View>
        {b.end < today ? <Text style={{ color: COLORS.success, fontSize: 14, fontWeight: '700' }}>terminé</Text> : null}
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={COLORS.muted} />
      </Pressable>
      {open ? (
        <Appear from={-8} style={{ paddingBottom: 16 }}>
          <Details block={b} />
        </Appear>
      ) : null}
    </View>
  );
}

/** Dernière révision du plan, et les précédentes à la demande */
function History({ plan }: { plan: SeasonPlan }) {
  const live = useLive();
  const [open, setOpen] = useState(false);
  const changes = [...(plan.changes ?? [])].reverse();
  const updated = formatShort(plan.updatedAt.slice(0, 10));
  if (!changes.length) return <Muted style={{ marginTop: 10 }}>Écrit le {updated} · revu à la fin de chaque bloc</Muted>;
  const shown = open ? changes : changes.slice(0, 1);
  return (
    <View style={{ marginTop: 10, gap: 6 }}>
      {shown.map((c, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={{ color: COLORS.muted, fontSize: 14, fontWeight: '700', width: 58 }}>{formatShort(c.date)}</Text>
          <Text style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 21, flex: 1 }}>{live(c.text)}</Text>
        </View>
      ))}
      {changes.length > 1 ? (
        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 15 }}>
            {open ? 'Moins' : `Toutes les modifications (${changes.length})`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: COLORS.textSoft, fontSize: 16, lineHeight: 23 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 70, paddingVertical: 10, borderTopWidth: 1, borderTopColor: COLORS.line },
  rowTitle: { color: COLORS.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  split: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.card, borderRadius: 14, paddingVertical: 6, paddingLeft: 6, paddingRight: 12 },
});
