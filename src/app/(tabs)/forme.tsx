import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { InfoSheet } from '../../components/InfoSheet';
import { Button, Card, COLORS, H1, Icon, Muted, Title, FONT_TITLE } from '../../components/ui';
import { VolumeChart } from '../../components/VolumeChart';
import { addDays, formatShort, shortDayName, todayISO } from '../../lib/dates';
import { activityLine, autoValidated, cleanWellness, computeForme, manualActivities, nights, regularity, weeklyLoads } from '../../lib/forme';
import { formeVerdict, InfoKey, infoFor } from '../../lib/formeInfo';
import {
  colorOf,
  conditionScore,
  fatigueScore,
  freshScore,
  historyInfo,
  rampScore,
  recoveryScore,
  regularityScore,
  SCORE_NEUTRAL,
  weeklyVolume,
} from '../../lib/formeState';
import { pendingCheck } from '../../lib/points';
import { sportInfo } from '../../lib/sports';
import { sortSessions, useStore } from '../../lib/store';
import { useSync } from '../../lib/sync';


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
  // Montre + séances validées à la main (charge estimée)
  const manual = manualActivities(data);
  const acts = [...data.activities, ...manual];
  const forme = computeForme(cleanWellness(data), today, manual);
  const lastNights = nights(data).filter((n) => n.hrv !== undefined || n.restingHr !== undefined || n.sleepH !== undefined).slice(-7).reverse();
  const toggleNight = (date: string) =>
    update((d) => ({
      ...d,
      ignoredNights: d.ignoredNights.includes(date) ? d.ignoredNights.filter((x) => x !== date) : [...d.ignoredNights, date],
    }));
  const weeks = weeklyLoads(acts, today);
  const maxLoad = Math.max(1, ...weeks.map((w) => w.load));
  const validated = autoValidated(data, today);
  // Séances passées (7 derniers jours) sans activité trouvée
  const pending = sortSessions(pendingCheck(data.sessions, today).filter((s) => s.date >= addDays(today, -7))).reverse();
  const reg = regularity(data.sessions, today);
  const history = historyInfo(data, today);
  const volume = weeklyVolume(acts, data.sessions, today);
  // Couleur de chaque encadré selon l'état (vert = bon, rouge = mauvais)
  const color = {
    condition: colorOf(forme ? conditionScore(forme.ctlDelta28) : undefined),
    fatigue: colorOf(forme ? fatigueScore(forme.atl, forme.ctl) : undefined),
    fraicheur: colorOf(forme ? freshScore(forme.tsb) : undefined),
    recup: colorOf(forme ? recoveryScore(forme.hrvTrend, forme.restingHrTrend) : undefined),
    charge: colorOf(rampScore(forme?.rampRate)),
    regularite: colorOf(regularityScore(reg.done, reg.total)),
  };
  const [sheet, setSheetRaw] = React.useState<InfoKey | null>(null);
  // L'aide « touche un encadré » disparaît dès qu'une fiche a été ouverte une fois
  const tilesHint = !data.hintsSeen?.includes('forme-fiches');
  const setSheet = (k: InfoKey | null) => {
    setSheetRaw(k);
    if (k && tilesHint) update((d) => ({ ...d, hintsSeen: [...(d.hintsSeen ?? []), 'forme-fiches'] }));
  };
  const lastWeek = weeks[weeks.length - 1];
  const sheetContent = sheet ? infoFor(sheet, { forme, history, weekLoad: lastWeek, regularity: reg }) : null;
  const sheetColor = sheet && sheet in color ? color[sheet as keyof typeof color] : undefined;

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
            <Pressable accessibilityRole="button" onPress={sync.syncNow} disabled={sync.syncing} style={styles.roundBtn} accessibilityLabel="Synchroniser">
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
          <View style={[styles.banner, { backgroundColor: '#183A35' }]}>
            <Text style={{ color: COLORS.accentText, fontSize: 13, fontWeight: '600' }}>Montre : {sync.summary}</Text>
          </View>
        ) : null}

        {!sync.connected ? (
          <Card>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 6 }}>
              <Icon name="watch" color={COLORS.accent} />
              <Title style={{ marginBottom: 0 }}>Connecte ta Garmin</Title>
            </View>
            <Muted style={{ lineHeight: 19 }}>
              Séances validées toutes seules, forme calculée, séances envoyées sur ta montre et ton home trainer.
            </Muted>
            <Button label="Connecter ma montre" style={{ marginTop: 12 }} onPress={() => router.push('/reglages/montre')} />
          </Card>
        ) : null}

        {forme ? (
          <>
            {!history.reliable ? (
              <View style={[styles.banner, { backgroundColor: '#3B2C40' }]}>
                <Text style={{ color: COLORS.warning, fontSize: 13, fontWeight: '700' }}>
                  Historique court{history.weeks ? ` (${history.weeks} sem.)` : ''} : chiffres peu fiables
                </Text>
                {history.reliableFrom ? (
                  <Text style={{ color: COLORS.textSoft, fontSize: 12.5, lineHeight: 18, marginTop: 2 }}>
                    Fiables vers le {formatShort(history.reliableFrom)}, après 6 semaines de données.
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Text style={{ color: COLORS.text, fontSize: 18, lineHeight: 25, fontWeight: '700', marginBottom: 12 }}>{formeVerdict(forme, history.reliable)}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Tile
                label="Condition"
                value={String(forme.ctl)}
                sub={forme.ctlDelta28 !== undefined ? `${forme.ctlDelta28 >= 0 ? '+' : ''}${forme.ctlDelta28} en 4 sem.` : 'recul < 4 sem.'}
                color={color.condition}
                onPress={() => setSheet('condition')}
              />
              <Tile label="Fatigue" value={String(forme.atl)} sub={forme.fatigueLabel} color={color.fatigue} onPress={() => setSheet('fatigue')} />
              <Tile
                label="Fraîcheur"
                value={`${forme.tsb > 0 ? '+' : forme.tsb < 0 ? '−' : ''}${Math.abs(forme.tsb)}`}
                sub={forme.freshLabel}
                color={color.fraicheur}
                onPress={() => setSheet('fraicheur')}
              />
            </View>
            {tilesHint ? (
              <Muted style={{ fontSize: 11.5, textAlign: 'center', marginTop: 6 }}>Touche un encadré pour l'explication.</Muted>
            ) : null}
            <View style={{ height: 12 }} />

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
              <Card style={{ borderWidth: 1.5, borderColor: color.recup }}>
                <CardHead title="Récupération" onInfo={() => setSheet('recup')} />
                <View style={{ flexDirection: 'row' }}>
                  <Small label="VFC" value={forme.lastHrv?.hrv ? `${forme.lastHrv.hrv} ms` : '–'} trend={forme.hrvTrend} goodUp />
                  <Small label="FC repos" value={forme.lastHrv?.restingHr ? `${forme.lastHrv.restingHr}` : '–'} trend={forme.restingHrTrend} />
                  {data.sync.useWatchSleep ? (
                    <Small label="Sommeil" value={forme.latest.sleepH ? `${String(forme.latest.sleepH).replace('.', ',')} h` : '–'} />
                  ) : null}
                </View>
                <Pressable accessibilityRole="button" onPress={() => setShowNights((v) => !v)} hitSlop={8} style={{ marginTop: 10 }}>
                  <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 13 }}>
                    {showNights ? 'Masquer les nuits' : 'Voir les 7 dernières nuits'}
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
                        <Pressable accessibilityRole="button" onPress={() => toggleNight(n.date)} style={n.ignored ? styles.yes : styles.no}>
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

        {acts.length ? (
          <Card>
            <CardHead title="Volume par semaine" onInfo={() => setSheet('volume')} />
            <VolumeChart weeks={volume} />
          </Card>
        ) : null}

        {acts.length ? (
          <Card style={{ borderWidth: 1.5, borderColor: color.charge }}>
            <CardHead title="Charge par semaine" onInfo={() => setSheet('charge')} />
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 100 }}>
              {weeks.map((w) => (
                <View key={w.start} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <Text style={{ fontSize: 10, color: COLORS.muted }}>{w.load || ''}</Text>
                  <View
                    style={{
                      width: '100%',
                      height: Math.max(4, (w.load / maxLoad) * 64),
                      borderRadius: 6,
                      backgroundColor: w.current ? COLORS.accent : '#3E4A7E',
                    }}
                  />
                  <Text style={{ fontSize: 10.5, fontWeight: '600', color: w.current ? COLORS.accentText : COLORS.muted }}>{w.label}</Text>
                </View>
              ))}
            </View>
            <Muted style={{ fontSize: 11.5, marginTop: 8 }}>
              Cette semaine : {String(weeks[weeks.length - 1].hours).replace('.', ',')} h
              {manual.some((a) => a.date >= lastWeek.start) ? ' · charge estimée pour les séances sans montre' : ''}
            </Muted>
          </Card>
        ) : null}

        {sync.connected ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => setSheet('valide')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} hitSlop={6}>
              <Text style={styles.h2}>Validé tout seul cette semaine</Text>
              <Icon name="info" color={COLORS.muted} size={16} />
            </Pressable>
            <Card>
              {validated.length ? (
                validated.map(({ s, a }, i) => (
                  <Pressable accessibilityRole="button"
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
                  <Pressable accessibilityRole="button" onPress={() => updateSession(s.id, { status: 'done' })} style={[styles.yes]}>
                    <Text style={{ color: COLORS.onAccent, fontWeight: '700', fontSize: 12 }}>Oui</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => updateSession(s.id, { status: 'missed' })} style={styles.no}>
                    <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 12 }}>Non</Text>
                  </Pressable>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        {reg.total ? (
          <Pressable accessibilityRole="button" onPress={() => setSheet('regularite')}>
            <Card style={{ borderWidth: 1.5, borderColor: color.regularite, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: COLORS.muted }}>Régularité sur 2 semaines</Text>
                <Text style={{ color: COLORS.text, fontWeight: '800', fontSize: 18 }}>
                  {reg.done} / {reg.total} séances
                </Text>
              </View>
              <Icon name="info" color={COLORS.muted} size={18} />
            </Card>
          </Pressable>
        ) : null}
      </ScrollView>
      <InfoSheet content={sheetContent} color={sheetColor} onClose={() => setSheet(null)} />
    </SafeAreaView>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Encadré chiffré : le liseré et le texte sous le chiffre prennent la couleur de l'état */
function Tile({ label, value, sub, color, onPress }: { label: string; value: string; sub: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label} : ${value}, ${sub}. Explication`} style={[styles.tile, { borderColor: color }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: 11, color: COLORS.muted, flex: 1 }}>{label}</Text>
        <Icon name="info" color={COLORS.faint} size={13} />
      </View>
      <Text style={{ fontSize: 32, lineHeight: 34, color: COLORS.text, marginTop: 2, ...FONT_TITLE }}>{value}</Text>
      <Text style={{ fontSize: 11, color: color === SCORE_NEUTRAL ? COLORS.muted : color }} numberOfLines={1}>
        {sub}
      </Text>
    </Pressable>
  );
}

/** Titre d'un encadré avec le bouton d'explication */
function CardHead({ title, onInfo }: { title: string; onInfo: () => void }) {
  return (
    <Pressable onPress={onInfo} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${title}, explication`} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
      <Title style={{ marginBottom: 0, flex: 1 }}>{title}</Title>
      <Icon name="info" color={COLORS.muted} size={18} />
    </Pressable>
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
  tile: { flex: 1, backgroundColor: COLORS.card, borderRadius: 14, padding: 12, borderWidth: 1.5 },
  h2: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginTop: 6, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 10 },
  check: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  yes: { backgroundColor: COLORS.accent, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  no: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  banner: { borderRadius: 12, padding: 10, marginBottom: 12 },
  night: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10, marginTop: 10 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
});
