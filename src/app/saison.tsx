import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, COLORS, Icon, Muted, Title } from '../components/ui';
import { dateFr, daysBetween, formatShort, todayISO } from '../lib/dates';
import {
  blocksToReview,
  CALIBRATION_DAYS,
  calibrationDay,
  currentBlock,
  isEasyWeek,
  mondayOf,
  PHASES,
  seasonDrift,
  splitLabel,
  statusLabel,
  weekOfBlock,
  weeksIn,
} from '../lib/season';
import { sportInfo } from '../lib/sports';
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
            {c.debut > today ? `Du ${dateFr(c.debut)} au ${dateFr(c.fin)}` : `Jusqu'au ${dateFr(c.fin)}`} · {c.auteur}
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

  if (!plan) {
    return (
      <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16 }}>
        <Card>
          <Title>Pas encore de plan de saison</Title>
          <Muted style={{ lineHeight: 19 }}>
            Le coach découpe ta saison en blocs jusqu'à tes échéances ({goals.map((g) => g.name).join(', ') || 'à ajouter dans Moi'}) : ce
            qu'on accentue, le volume visé et les semaines de décharge. Il ne détaille les séances que sur 1 à 2 semaines, en suivant le bloc en cours.
          </Muted>
          <Button
            label="Demander mon plan de saison au coach"
            style={{ marginTop: 14 }}
            onPress={() => askCoach('Construis mon plan de saison jusqu’à mes échéances.')}
          />
        </Card>
        <CapClub caps={data.capClub} />
      </ScrollView>
    );
  }

  const now = currentBlock(plan, today);
  const cal = calibrationDay(plan, today);
  const toReview = blocksToReview(plan, today);
  const drift = seasonDrift(data);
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
              backgroundColor: plan.status === 'calibre' ? '#16351F' : '#3B2C40',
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
        <Text style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 22, marginTop: 6 }}>{live(plan.summary)}</Text>
        {plan.why ? <Fold label="Pourquoi ce plan" text={live(plan.why)} /> : null}
        <History plan={plan} />
      </Card>

      <CapClub caps={data.capClub} />

      {drift.length ? (
        <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
          <Title>Plan à mettre à jour</Title>
          {drift.map((d) => (
            <Muted key={d} style={{ lineHeight: 19 }}>
              • {d}
            </Muted>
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
  const live = useLive();
  const [open, setOpen] = useState(current);
  const phase = PHASES[b.phase];
  const weeks = weeksIn(b);
  const past = b.end < today;
  const week = current ? weekOfBlock(b, today) : 0;
  return (
    <Pressable
      onPress={() => setOpen((o) => !o)}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityHint={open ? 'Replie le bloc' : 'Affiche le détail et le pourquoi du bloc'}
    >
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
        <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16, marginTop: 6 }}>{live(b.title)}</Text>
        {b.split?.some((x) => x.club + x.coach > 0) ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
            {b.split
              .filter((x) => x.club + x.coach > 0)
              .map((x) => (
                <View key={x.sport} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: sportInfo(x.sport).color }} />
                  <Text style={{ color: COLORS.muted, fontSize: 12.5 }}>{splitLabel(x)}</Text>
                </View>
              ))}
          </View>
        ) : null}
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
            <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 21 }}>{live(b.focus)}</Text>
            {b.why ? (
              <View style={{ borderLeftWidth: 2, borderLeftColor: COLORS.border, paddingLeft: 10, marginTop: 2 }}>
                <Text style={{ color: COLORS.muted, fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 }}>Pourquoi</Text>
                <Text style={{ color: COLORS.textSoft, fontSize: 13.5, lineHeight: 20, marginTop: 2 }}>{live(b.why)}</Text>
              </View>
            ) : null}
            {b.easyWeeks?.length ? (
              <Muted style={{ fontSize: 12 }}>
                Décharge : semaine du {b.easyWeeks.map((w) => formatShort(mondayOf(w))).join(', du ')}
              </Muted>
            ) : null}
            {b.review ? (
              <View style={{ backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 10, marginTop: 2 }}>
                <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 13, marginBottom: 2 }}>Bilan du coach</Text>
                <Text style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 19 }}>{live(b.review)}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Muted style={{ fontSize: 12, marginTop: 4 }} numberOfLines={1}>
            {live(b.focus)}
          </Muted>
        )}
      </Card>
    </Pressable>
  );
}

/** Texte replié derrière un lien : le détail reste là pour qui le veut, sans charger l'écran */
function Fold({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: 8 }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}
      >
        <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 13.5 }}>{label}</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} color={COLORS.accentText} stroke={2.5} />
      </Pressable>
      {open ? <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 21 }}>{text}</Text> : null}
    </View>
  );
}

/** Dernière révision du plan, et les précédentes à la demande */
function History({ plan }: { plan: SeasonPlan }) {
  const live = useLive();
  const [open, setOpen] = useState(false);
  const changes = [...(plan.changes ?? [])].reverse();
  const updated = formatShort(plan.updatedAt.slice(0, 10));
  if (!changes.length) return <Muted style={{ fontSize: 12, marginTop: 8 }}>Écrit le {updated} · revu à la fin de chaque bloc</Muted>;
  const shown = open ? changes : changes.slice(0, 1);
  return (
    <View style={{ marginTop: 10, gap: 6 }}>
      {shown.map((c, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={{ color: COLORS.muted, fontSize: 12, fontWeight: '700', width: 46 }}>{formatShort(c.date)}</Text>
          <Text style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 18, flex: 1 }}>{live(c.text)}</Text>
        </View>
      ))}
      {changes.length > 1 ? (
        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 28, justifyContent: 'center' }}>
          <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 13 }}>
            {open ? 'Moins' : `Toutes les modifications (${changes.length})`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
