import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, COLORS, H1, Icon, Muted, Title } from '../../components/ui';
import { addDays, formatShort, shortDayName, todayISO } from '../../lib/dates';
import { activityLine, autoValidated, cleanWellness, computeForme, nights, regularity, weeklyLoads } from '../../lib/forme';
import { pendingCheck } from '../../lib/points';
import { sportInfo } from '../../lib/sports';
import { sortSessions, useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';

const TONE = { ok: COLORS.success, warn: COLORS.warning, danger: COLORS.danger, accent: COLORS.accent };

function since(iso?: string): string {
  if (!iso) return 'jamais';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
}

export default function FormeScreen() {
  const { data, updateSession, update } = useStore();
  const [showNights, setShowNights] = React.useState(false);
  const sync = useSync();
  const today = todayISO();
  const forme = computeForme(cleanWellness(data), today);
  const lastNights = nights(data).filter((n) => n.hrv !== undefined || n.restingHr !== undefined || n.sleepH !== undefined).slice(-7).reverse();
  const toggleNight = (date: string) =>
    update((d) => ({
      ...d,
      ignoredNights: d.ignoredNights.includes(date) ? d.ignoredNights.filter((x) => x !== date) : [...d.ignoredNights, date],
    }));
  const weeks = weeklyLoads(data.activities, today);
  const maxLoad = Math.max(1, ...weeks.map((w) => w.load));
  const validated = autoValidated(data, today);
  // Séances passées (7 derniers jours) sans activité trouvée
  const pending = sortSessions(pendingCheck(data.sessions, today).filter((s) => s.date >= addDays(today, -7))).reverse();
  const reg = regularity(data.sessions, today);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={
          sync.connected ? (
            <RefreshControl refreshing={sync.syncing} onRefresh={() => void sync.syncNow()} tintColor={COLORS.accent} colors={[COLORS.accent]} />
          ) : undefined
        }
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <H1>Forme</H1>
            <Muted style={{ fontSize: 12 }}>
              {sync.connected
                ? `Montre via Intervals.icu · synchro ${since(data.sync.lastSync)}`
                : 'Connecte ta montre pour calculer ta forme'}
            </Muted>
          </View>
          {sync.connected ? (
            <Pressable onPress={sync.syncNow} disabled={sync.syncing} style={styles.roundBtn} accessibilityLabel="Synchroniser">
              {sync.syncing ? (
                <ActivityIndicator color={COLORS.accent} size="small" />
              ) : (
                <Icon name="refresh" color={COLORS.textSoft} size={20} />
              )}
            </Pressable>
          ) : null}
        </View>

        {sync.error ? (
          <View style={[styles.banner, { backgroundColor: '#3A1C1E' }]}>
            <Text style={{ color: '#FFB4B6', fontSize: 13 }}>{sync.error}</Text>
          </View>
        ) : sync.summary && sync.summary !== 'À jour' ? (
          <View style={[styles.banner, { backgroundColor: '#1D2A12' }]}>
            <Text style={{ color: COLORS.accent, fontSize: 13, fontWeight: '600' }}>Montre : {sync.summary}</Text>
          </View>
        ) : null}

        {!sync.connected ? (
          <Card>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 6 }}>
              <Icon name="watch" color={COLORS.accent} />
              <Title style={{ marginBottom: 0 }}>Connecte ta Garmin</Title>
            </View>
            <Muted style={{ lineHeight: 19 }}>
              Avec Intervals.icu (gratuit), tes séances se valident toutes seules, ta forme et ta fatigue sont calculées, et tes séances
              prévues partent sur ta montre et MyWhoosh.
            </Muted>
            <Button label="Connecter dans Profil" style={{ marginTop: 12 }} onPress={() => router.push('/profil')} />
          </Card>
        ) : null}

        {forme ? (
          <>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <Tile
                label="Condition"
                value={String(forme.ctl)}
                sub={forme.ctlDelta28 !== undefined ? `${forme.ctlDelta28 >= 0 ? '+' : ''}${forme.ctlDelta28} en 4 sem.` : 'forme de fond'}
                subColor={forme.ctlDelta28 !== undefined && forme.ctlDelta28 < 0 ? COLORS.warning : COLORS.success}
              />
              <Tile label="Fatigue" value={String(forme.atl)} sub={forme.fatigueLabel} subColor={TONE[forme.fatigueColor]} />
              <Tile
                label="Fraîcheur"
                value={`${forme.tsb > 0 ? '+' : forme.tsb < 0 ? '−' : ''}${Math.abs(forme.tsb)}`}
                sub={forme.freshLabel}
                subColor={TONE[forme.freshColor]}
                highlight
              />
            </View>

            {forme.alerts.length ? (
              <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
                <Title>À surveiller</Title>
                {forme.alerts.map((a) => (
                  <Text key={a} style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 19, marginBottom: 4 }}>
                    • {a}
                  </Text>
                ))}
              </Card>
            ) : null}

            {lastNights.length ? (
              <Card>
                <Title>Récupération</Title>
                <View style={{ flexDirection: 'row' }}>
                  <Small label="VFC" value={forme.lastHrv?.hrv ? `${forme.lastHrv.hrv} ms` : '–'} trend={forme.hrvTrend} goodUp />
                  <Small label="FC repos" value={forme.lastHrv?.restingHr ? `${forme.lastHrv.restingHr}` : '–'} trend={forme.restingHrTrend} />
                  {data.sync.useWatchSleep ? (
                    <Small label="Sommeil" value={forme.latest.sleepH ? `${String(forme.latest.sleepH).replace('.', ',')} h` : '–'} />
                  ) : null}
                </View>
                <Muted style={{ fontSize: 11, marginTop: 6 }}>
                  Tendance : 7 derniers jours comparés aux 4 semaines d'avant. Les nuits douteuses ou contestées ne comptent pas.
                </Muted>
                <Pressable onPress={() => setShowNights((v) => !v)} hitSlop={8} style={{ marginTop: 10 }}>
                  <Text style={{ color: COLORS.accent, fontWeight: '700', fontSize: 13 }}>
                    {showNights ? 'Masquer les nuits' : 'Voir les 7 dernières nuits (contester une valeur)'}
                  </Text>
                </Pressable>
                {showNights
                  ? lastNights.map((n) => (
                      <View key={n.date} style={[styles.night, n.ignored && { opacity: 0.5 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 13 }}>
                            {cap(shortDayName(n.date))} {formatShort(n.date)}
                          </Text>
                          <Muted style={{ fontSize: 12 }}>
                            {[
                              n.hrv ? `VFC ${n.hrv} ms` : '',
                              n.restingHr ? `FC repos ${n.restingHr}` : '',
                              n.sleepH !== undefined ? `sommeil montre ${String(n.sleepH).replace('.', ',')} h` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Muted>
                          {n.doubtful && !n.ignored ? (
                            <Text style={{ color: COLORS.warning, fontSize: 11.5 }}>Sommeil trop court détecté : VFC douteuse, pas prise en compte</Text>
                          ) : null}
                        </View>
                        <Pressable onPress={() => toggleNight(n.date)} style={n.ignored ? styles.yes : styles.no}>
                          <Text style={{ color: n.ignored ? COLORS.onAccent : COLORS.text, fontWeight: '700', fontSize: 12 }}>
                            {n.ignored ? 'Rétablir' : 'Valeur fausse'}
                          </Text>
                        </Pressable>
                      </View>
                    ))
                  : null}
              </Card>
            ) : null}
          </>
        ) : sync.connected ? (
          <Card>
            <Muted>Pas encore de données de forme. Elles arrivent après la première synchro de tes activités Garmin.</Muted>
          </Card>
        ) : null}

        {data.activities.length ? (
          <Card>
            <Title>Charge par semaine</Title>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 100 }}>
              {weeks.map((w) => (
                <View key={w.start} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <Text style={{ fontSize: 10, color: COLORS.muted }}>{w.load || ''}</Text>
                  <View
                    style={{
                      width: '100%',
                      height: Math.max(4, (w.load / maxLoad) * 64),
                      borderRadius: 6,
                      backgroundColor: w.current ? COLORS.accent : '#3A4350',
                    }}
                  />
                  <Text style={{ fontSize: 10.5, fontWeight: '600', color: w.current ? COLORS.accent : COLORS.muted }}>{w.label}</Text>
                </View>
              ))}
            </View>
            <Muted style={{ fontSize: 11.5, marginTop: 8 }}>
              Cette semaine : {String(weeks[weeks.length - 1].hours).replace('.', ',')} h. Le coach s'en sert pour régler tes cycles de
              charge et de récup.
            </Muted>
          </Card>
        ) : null}

        {sync.connected ? (
          <>
            <Text style={styles.h2}>Validé tout seul cette semaine</Text>
            <Card>
              {validated.length ? (
                validated.map(({ s, a }, i) => (
                  <Pressable
                    key={s.id}
                    onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.id } })}
                    style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10 }]}
                  >
                    <View style={[styles.check, { backgroundColor: sportInfo(s.sport).color }]}>
                      <Icon name="check" color={COLORS.onAccent} size={16} stroke={3} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 13 }}>
                        {cap(shortDayName(s.date))} · {s.title || sportInfo(s.sport).label}
                      </Text>
                      {a ? <Muted style={{ fontSize: 12, lineHeight: 17 }}>Montre : {activityLine(a)}</Muted> : null}
                    </View>
                  </Pressable>
                ))
              ) : (
                <Muted>Rien encore cette semaine.</Muted>
              )}
            </Card>
          </>
        ) : null}

        {pending.length ? (
          <>
            <Text style={styles.h2}>{sync.connected ? 'Aucune activité trouvée' : 'À valider'}</Text>
            <Card>
              {pending.map((s, i) => (
                <View
                  key={s.id}
                  style={[
                    styles.row,
                    { alignItems: 'center' },
                    i > 0 && { borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10 },
                  ]}
                >
                  <Text style={{ flex: 1, color: COLORS.textSoft, fontSize: 13 }}>
                    {cap(shortDayName(s.date))} {formatShort(s.date)} · {s.title || sportInfo(s.sport).label}
                    {sync.connected ? ' : faite sans montre ?' : ''}
                  </Text>
                  <Pressable onPress={() => updateSession(s.id, { status: 'done' })} style={[styles.yes]}>
                    <Text style={{ color: COLORS.onAccent, fontWeight: '700', fontSize: 12 }}>Oui</Text>
                  </Pressable>
                  <Pressable onPress={() => updateSession(s.id, { status: 'missed' })} style={styles.no}>
                    <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 12 }}>Non</Text>
                  </Pressable>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        {reg.total ? (
          <Muted style={{ marginTop: 4 }}>
            Régularité :{' '}
            <Text style={{ color: COLORS.text, fontWeight: '700' }}>
              {reg.done} / {reg.total} séances
            </Text>{' '}
            sur 2 semaines
          </Muted>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Tile({
  label,
  value,
  sub,
  subColor,
  highlight,
}: {
  label: string;
  value: string;
  sub: string;
  subColor: string;
  highlight?: boolean;
}) {
  return (
    <View style={[styles.tile, highlight && { borderWidth: 1, borderColor: COLORS.accent }]}>
      <Text style={{ fontSize: 11, color: COLORS.muted }}>{label}</Text>
      <Text style={{ fontSize: 26, fontWeight: '800', color: highlight ? COLORS.accent : COLORS.text, marginTop: 2 }}>{value}</Text>
      <Text style={{ fontSize: 11, color: subColor }} numberOfLines={1}>
        {sub}
      </Text>
    </View>
  );
}

function Small({ label, value, trend, goodUp }: { label: string; value: string; trend?: number; goodUp?: boolean }) {
  const good = trend === undefined ? true : goodUp ? trend >= 0 : trend <= 0;
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 11, color: COLORS.muted }}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: '800', color: COLORS.text }}>{value}</Text>
      {trend !== undefined && trend !== 0 ? (
        <Text style={{ fontSize: 11, color: good ? COLORS.success : COLORS.warning }}>
          {trend > 0 ? '+' : '−'}
          {Math.abs(trend)} %
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, backgroundColor: COLORS.card, borderRadius: 14, padding: 12 },
  h2: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginTop: 6, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 10 },
  check: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  yes: { backgroundColor: COLORS.accent, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  no: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  banner: { borderRadius: 12, padding: 10, marginBottom: 12 },
  night: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10, marginTop: 10 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
});
