import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, COLORS, Icon, Muted, Title } from '../components/ui';
import { daysBetween, formatShort, todayISO } from '../lib/dates';
import {
  blocksToReview,
  CALIBRATION_DAYS,
  calibrationDay,
  currentBlock,
  isEasyWeek,
  mondayOf,
  PHASES,
  statusLabel,
  weekOfBlock,
  weeksIn,
} from '../lib/season';
import { useStore } from '../lib/store';
import { Goal, SeasonBlock } from '../lib/types';

function askCoach(text: string) {
  router.push({ pathname: '/coach', params: { prefill: text, t: String(Date.now()) } });
}

/** Vue « Saison » : les blocs jusqu'aux échéances, où on en est, ce qu'on accentue. */
export default function SeasonScreen() {
  const { data } = useStore();
  const plan = data.season;
  const today = todayISO();
  const goals = [...data.goals].filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date));

  if (!plan) {
    return (
      <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16 }}>
        <Card>
          <Title>Pas encore de plan de saison</Title>
          <Muted style={{ lineHeight: 19 }}>
            Le coach découpe ta saison en blocs jusqu'à tes échéances ({goals.map((g) => g.name).join(', ') || 'à ajouter dans Profil'}) : ce
            qu'on accentue, le volume visé et les semaines de décharge. Il ne détaille les séances que sur 1 à 2 semaines, en suivant le bloc en cours.
          </Muted>
          <Button
            label="Demander mon plan de saison au coach"
            style={{ marginTop: 14 }}
            onPress={() => askCoach('Construis mon plan de saison jusqu’à mes échéances.')}
          />
        </Card>
      </ScrollView>
    );
  }

  const now = currentBlock(plan, today);
  const cal = calibrationDay(plan, today);
  const toReview = blocksToReview(plan, today);
  const first = plan.blocks[0]?.start ?? today;
  const last = plan.blocks[plan.blocks.length - 1]?.end ?? today;
  // Échéances placées entre les blocs, à leur date
  const placedGoals = new Set<string>();
  const goalsBefore = (b: SeasonBlock): Goal[] =>
    goals.filter((g) => !placedGoals.has(g.id) && g.date < b.start && (placedGoals.add(g.id), true));
  const goalsIn = (b: SeasonBlock): Goal[] =>
    goals.filter((g) => !placedGoals.has(g.id) && g.date >= b.start && g.date <= b.end && (placedGoals.add(g.id), true));

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: plan.status === 'calibre' ? '#16351F' : '#2A2112',
            }}
          >
            <Text style={{ color: plan.status === 'calibre' ? COLORS.success : COLORS.warning, fontWeight: '700', fontSize: 12 }}>
              {statusLabel(plan)}
            </Text>
          </View>
          <Muted style={{ fontSize: 12 }}>
            {formatShort(first)} → {formatShort(last)}
          </Muted>
        </View>
        {cal !== undefined ? <Progress value={cal} max={CALIBRATION_DAYS} color={COLORS.warning} /> : null}
        <Text style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 22, marginTop: 6 }}>{plan.summary}</Text>
        <Muted style={{ fontSize: 12, marginTop: 8 }}>Mis à jour le {formatShort(plan.updatedAt.slice(0, 10))} · le coach le révise à la fin de chaque bloc</Muted>
      </Card>

      {toReview.length ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
          <Title>Bilan à faire</Title>
          <Muted style={{ lineHeight: 19 }}>
            Le bloc « {toReview[0].title} » est terminé. Le coach compare le prévu et le réalisé, puis ajuste la suite.
          </Muted>
          <Button
            label="Faire le bilan avec le coach"
            variant="secondary"
            style={{ marginTop: 10 }}
            onPress={() => askCoach(`Fais le bilan du bloc « ${toReview[0].title} » et ajuste la suite du plan si besoin.`)}
          />
        </Card>
      ) : null}

      {plan.blocks.map((b) => (
        <View key={b.id}>
          {goalsBefore(b).map((g) => (
            <GoalRow key={g.id} goal={g} />
          ))}
          <BlockCard block={b} current={b === now} today={today} />
          {goalsIn(b).map((g) => (
            <GoalRow key={g.id} goal={g} />
          ))}
        </View>
      ))}
      {goals
        .filter((g) => !placedGoals.has(g.id))
        .map((g) => (
          <GoalRow key={g.id} goal={g} />
        ))}

      <Button
        label="Discuter du plan avec le coach"
        variant="ghost"
        style={{ marginTop: 4 }}
        onPress={() => askCoach('J’aimerais revoir mon plan de saison : ')}
      />
    </ScrollView>
  );
}

function Progress({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: COLORS.border, overflow: 'hidden', marginVertical: 4 }}>
      <View style={{ width: `${Math.min(100, (value / max) * 100)}%`, height: 6, backgroundColor: color }} />
    </View>
  );
}

function GoalRow({ goal }: { goal: Goal }) {
  const j = daysBetween(todayISO(), goal.date);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 4, marginBottom: 12 }}>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: COLORS.onAccent, fontWeight: '800', fontSize: 13 }}>{goal.priority}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 15 }} numberOfLines={2}>
          {goal.name}
        </Text>
        <Muted style={{ fontSize: 12 }}>
          {formatShort(goal.date)} · J-{j}
          {goal.targets ? ` · ${goal.targets}` : ''}
        </Muted>
      </View>
    </View>
  );
}

function BlockCard({ block: b, current, today }: { block: SeasonBlock; current: boolean; today: string }) {
  const [open, setOpen] = useState(current);
  const phase = PHASES[b.phase];
  const weeks = weeksIn(b);
  const past = b.end < today;
  const week = current ? weekOfBlock(b, today) : 0;
  return (
    <Pressable onPress={() => setOpen((o) => !o)}>
      <Card
        style={{
          borderLeftWidth: 4,
          borderLeftColor: phase.color,
          opacity: past && !current ? 0.6 : 1,
          ...(current ? { borderWidth: 1, borderColor: COLORS.accent, borderLeftWidth: 4 } : {}),
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: phase.color, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>{phase.label}</Text>
          <Muted style={{ fontSize: 12, flex: 1 }}>
            {formatShort(b.start)} → {formatShort(b.end)} · {weeks} sem.
            {b.hours ? ` · ${b.hours} h/sem.` : ''}
          </Muted>
          {current ? (
            <View style={{ backgroundColor: COLORS.accent, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text style={{ color: COLORS.onAccent, fontWeight: '800', fontSize: 11 }}>En cours</Text>
            </View>
          ) : null}
          {past && b.review ? <Icon name="check" size={16} color={COLORS.success} stroke={3} /> : null}
        </View>
        <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16, marginTop: 6 }}>{b.title}</Text>
        {current ? (
          <>
            <Progress value={week} max={weeks} color={COLORS.accent} />
            <Muted style={{ fontSize: 12 }}>
              Semaine {week} sur {weeks}
              {isEasyWeek(b, today) ? ' · semaine de décharge' : ''}
            </Muted>
          </>
        ) : null}
        {open ? (
          <View style={{ marginTop: 8, gap: 6 }}>
            <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 21 }}>{b.focus}</Text>
            {b.easyWeeks?.length ? (
              <Muted style={{ fontSize: 12 }}>
                Décharge : semaine du {b.easyWeeks.map((w) => formatShort(mondayOf(w))).join(', du ')}
              </Muted>
            ) : null}
            {b.review ? (
              <View style={{ backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 10, marginTop: 2 }}>
                <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 13, marginBottom: 2 }}>Bilan du coach</Text>
                <Text style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 19 }}>{b.review}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Muted style={{ fontSize: 12, marginTop: 4 }} numberOfLines={1}>
            {b.focus}
          </Muted>
        )}
      </Card>
    </Pressable>
  );
}
