import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Chip, COLORS, H1, Muted, Title } from '../../components/ui';
import { addDays, formatLong, formatShort, startOfWeek, todayISO } from '../../lib/dates';
import { computePoints, pendingCheck, POINTS_DONE, POINTS_FEEDBACK, POINTS_PERFECT_WEEK, weekStats } from '../../lib/points';
import { sportInfo } from '../../lib/sports';
import { sortSessions, useStore } from '../../lib/store';

export default function SuiviScreen() {
  const { data, updateSession } = useStore();
  const today = todayISO();
  const stats = computePoints(data.sessions, today);
  const pending = sortSessions(pendingCheck(data.sessions, today)).reverse();
  const weeks = Array.from({ length: 6 }, (_, i) => weekStats(data.sessions, addDays(startOfWeek(today), -7 * i), today));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <View style={{ marginBottom: 12 }}>
        <H1>Suivi</H1>
        <Muted>Régularité et points</Muted>
      </View>
      <Card style={{ alignItems: 'center' }}>
        <Text style={{ fontSize: 44, fontWeight: '800', color: COLORS.accent }}>{stats.total}</Text>
        <Muted>points · niveau « {stats.level.name} »</Muted>
        {stats.level.next ? (
          <Muted style={{ fontSize: 12, marginTop: 4 }}>
            Encore {stats.level.next.missing} pts pour « {stats.level.next.name} »
          </Muted>
        ) : null}
        <View style={{ flexDirection: 'row', marginTop: 14 }}>
          <Stat value={`${stats.attendance}%`} label="présence" />
          <Stat value={String(stats.doneCount)} label="séances faites" />
          <Stat value={String(stats.streak)} label="semaines parfaites d'affilée" />
        </View>
      </Card>

      {pending.length ? (
        <Card>
          <Title>À valider</Title>
          <Muted style={{ marginBottom: 8 }}>Ces séances sont passées : tu les as faites ?</Muted>
          {pending.map((s) => (
            <View key={s.id} style={{ marginBottom: 10 }}>
              <Text style={{ fontWeight: '600', color: COLORS.text }}>
                {s.title || sportInfo(s.sport).label}
              </Text>
              <Muted style={{ fontSize: 12, marginBottom: 4 }}>{formatLong(s.date)}</Muted>
              <View style={{ flexDirection: 'row' }}>
                <Chip label="Faite" selected={false} color={COLORS.success} onPress={() => updateSession(s.id, { status: 'done' })} />
                <Chip label="Manquée" selected={false} color={COLORS.danger} onPress={() => updateSession(s.id, { status: 'missed' })} />
              </View>
            </View>
          ))}
          <Muted style={{ fontSize: 12 }}>Astuce : ouvre la séance depuis le calendrier pour noter ton ressenti (+{POINTS_FEEDBACK} pts).</Muted>
        </Card>
      ) : null}

      <Card>
        <Title>Dernières semaines</Title>
        {weeks.map((w) => {
          const past = w.done + w.missed;
          const pct = past ? Math.round((w.done / past) * 100) : 0;
          return (
            <View key={w.weekStart} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: COLORS.text, fontWeight: '600' }}>
                  Sem. du {formatShort(w.weekStart)}{w.perfect ? ' · parfaite' : ''}
                </Text>
                <Muted>
                  {w.done}/{w.planned} faites
                </Muted>
              </View>
              <View style={{ height: 8, backgroundColor: COLORS.cardAlt, borderRadius: 4, marginTop: 4 }}>
                <View style={{ height: 8, width: `${pct}%`, backgroundColor: COLORS.success, borderRadius: 4 }} />
              </View>
            </View>
          );
        })}
      </Card>

      <Card>
        <Title>Comment gagner des points</Title>
        <Muted style={{ lineHeight: 20 }}>• Séance faite : +{POINTS_DONE} pts</Muted>
        <Muted style={{ lineHeight: 20 }}>• Ressenti noté après la séance : +{POINTS_FEEDBACK} pts</Muted>
        <Muted style={{ lineHeight: 20 }}>• Semaine parfaite (toutes les séances faites, au moins 3) : +{POINTS_PERFECT_WEEK} pts</Muted>
      </Card>
    </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: COLORS.text }}>{value}</Text>
      <Muted style={{ fontSize: 11, textAlign: 'center' }}>{label}</Muted>
    </View>
  );
}
