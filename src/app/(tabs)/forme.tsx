import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { Halo } from '../../components/Decor';
import { InfoSheet } from '../../components/InfoSheet';
import { Big, Button, Card, COLORS, fitTitle, Icon, Muted, SportBadge, Stats, Title } from '../../components/ui';
import { Bars, VolumeChart } from '../../components/VolumeChart';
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

  const { width } = useWindowDimensions();
  const [headline, advice] = forme ? formeVerdict(forme, history.reliable).split(' : ') : ['Ta forme'];
  // Quatre semaines de recul sous chaque chiffre, jusqu'à la valeur affichée
  const past = data.wellness.filter((w) => w.date <= today && w.ctl !== undefined && w.atl !== undefined).slice(-28, -1);
  const curve = (pick: (ctl: number, atl: number) => number) => (forme ? [...past.map((w) => pick(w.ctl!, w.atl!)), pick(forme.ctl, forme.atl)] : []);
  const nightBars = data.sync.useWatchSleep ? [...lastNights].reverse().filter((n) => n.sleepH !== undefined) : [];
  const recupWord = { 1: 'comme d’habitude', 2: 'à surveiller', 3: 'en baisse' };
  const recupScore = forme ? recoveryScore(forme.hrvTrend, forme.restingHrTrend) : undefined;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        refreshControl={
          sync.connected ? (
            <RefreshControl refreshing={sync.syncing} onRefresh={() => void sync.syncNow()} tintColor={COLORS.accent} colors={[COLORS.accent]} />
          ) : undefined
        }
      >
        <Halo height={330} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 20 }}>
          <View style={{ flex: 1 }}>
            <Big size={fitTitle(headline, width - 92, 60, 2)}>{headline}</Big>
            {advice ? <Text style={{ color: COLORS.text, fontSize: 16, lineHeight: 23, marginTop: 8 }}>{cap(advice)}</Text> : null}
          </View>
          {sync.connected ? (
            <Pressable accessibilityRole="button" onPress={sync.syncNow} disabled={sync.syncing} style={styles.roundBtn} accessibilityLabel="Synchroniser">
              {sync.syncing ? <ActivityIndicator color={COLORS.text} size="small" /> : <Icon name="refresh" color={COLORS.text} size={20} />}
            </Pressable>
          ) : null}
        </View>
        <View style={{ height: 22 }} />

        {sync.error ? (
          <View style={[styles.banner, { backgroundColor: '#3A1C1E' }]}>
            <Text style={{ color: '#FFB4B6', fontSize: 15, lineHeight: 21 }}>{sync.error}</Text>
          </View>
        ) : sync.summary && sync.summary !== 'À jour' ? (
          <View style={[styles.banner, { backgroundColor: '#183A35' }]}>
            <Text style={{ color: COLORS.success, fontSize: 15, fontWeight: '600' }}>Montre : {sync.summary}</Text>
          </View>
        ) : null}

        {!sync.connected ? (
          <Card>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 6 }}>
              <Icon name="watch" color={COLORS.accent} />
              <Title style={{ marginBottom: 0 }}>Connecte ta Garmin</Title>
            </View>
            <Muted style={{ lineHeight: 19 }}>
              Tes séances se valident toutes seules et ta forme se calcule.
            </Muted>
            <Button label="Connecter ma montre" style={{ marginTop: 12 }} onPress={() => router.push('/reglages/montre')} />
          </Card>
        ) : null}

        {forme ? (
          <>
            {!history.reliable ? (
              <View style={[styles.banner, { backgroundColor: '#3A2A45' }]}>
                <Text style={{ color: COLORS.warning, fontSize: 15, fontWeight: '700' }}>
                  Historique court{history.weeks ? ` (${history.weeks} sem.)` : ''} : chiffres peu fiables
                </Text>
                {history.reliableFrom ? (
                  <Text style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 20, marginTop: 2 }}>
                    Fiables vers le {formatShort(history.reliableFrom)}, après 6 semaines de données.
                  </Text>
                ) : null}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Tile
                label="Condition"
                value={String(forme.ctl)}
                sub={forme.ctlDelta28 !== undefined ? `${forme.ctlDelta28 >= 0 ? '+' : ''}${forme.ctlDelta28} en 4 sem.` : 'recul < 4 sem.'}
                color={color.condition}
                points={curve((c) => c)}
                onPress={() => setSheet('condition')}
              />
              <Tile label="Fatigue" value={String(forme.atl)} sub={forme.fatigueLabel} color={color.fatigue} points={curve((_, a) => a)} onPress={() => setSheet('fatigue')} />
              <Tile
                label="Fraîcheur"
                value={`${forme.tsb > 0 ? '+' : forme.tsb < 0 ? '−' : ''}${Math.abs(forme.tsb)}`}
                sub={forme.freshLabel}
                color={color.fraicheur}
                points={curve((c, a) => c - a)}
                onPress={() => setSheet('fraicheur')}
              />
            </View>
            <Muted style={{ marginTop: 10, marginBottom: 14 }}>
              {sync.connected ? `Montre · ${since(data.sync.lastSync)}` : 'Sans montre'}
              {tilesHint ? ' · touche un chiffre pour comprendre' : ''}
            </Muted>

            {forme.alerts.length ? (
              <Card style={{ borderWidth: 1, borderColor: COLORS.warning }}>
                <Title>À surveiller</Title>
                {forme.alerts.map((a) => (
                  <Text key={a} style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 22, marginBottom: 4 }}>
                    • {a}
                  </Text>
                ))}
              </Card>
            ) : null}

            {lastNights.length ? (
              <View style={styles.section}>
                <CardHead title="Récupération" onInfo={() => setSheet('recup')} state={recupScore === undefined ? undefined : recupWord[recupScore >= 0.6 ? 1 : recupScore >= 0.3 ? 2 : 3]} color={color.recup} />
                <Stats
                  items={[
                    { value: forme.lastHrv?.hrv ? `${forme.lastHrv.hrv} ms` : '–', label: 'VFC', ...trendNote(forme.hrvTrend, true) },
                    { value: forme.lastHrv?.restingHr ? String(forme.lastHrv.restingHr) : '–', label: 'cœur au repos', ...trendNote(forme.restingHrTrend) },
                    ...(data.sync.useWatchSleep ? [{ value: forme.latest.sleepH ? hoursText(forme.latest.sleepH) : '–', label: 'sommeil' }] : []),
                  ]}
                />
                {nightBars.length > 1 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: 18 }}>
                    {nightBars.map((n, i) => (
                      <View key={n.date} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`${shortDayName(n.date)}, ${hoursText(n.sleepH!)} de sommeil`}>
                        <Text style={{ color: COLORS.text, fontSize: 13 }} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                          {hoursText(n.sleepH!, true)}
                        </Text>
                        <View
                          style={{
                            width: '100%',
                            height: Math.min(84, Math.max(8, (n.sleepH! - 3.5) * 17)),
                            borderRadius: 8,
                            backgroundColor: n.ignored ? 'transparent' : i === nightBars.length - 1 ? COLORS.action : COLORS.cardAlt,
                            borderWidth: n.ignored ? 1 : 0,
                            borderColor: COLORS.border,
                          }}
                        />
                        <Text style={{ color: COLORS.muted, fontSize: 14 }}>{shortDayName(n.date).charAt(0).toUpperCase()}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Pressable accessibilityRole="button" onPress={() => setShowNights((v) => !v)} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text style={{ color: COLORS.accentText, fontWeight: '700', fontSize: 15 }}>
                    {showNights ? 'Masquer les nuits' : 'Détail des nuits'}
                  </Text>
                </Pressable>
                {showNights
                  ? lastNights.map((n) => (
                      <View key={n.date} style={[styles.night, n.ignored && { opacity: 0.5 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 15 }}>
                            {cap(shortDayName(n.date))} {formatShort(n.date)}
                          </Text>
                          <Muted>
                            {[
                              n.hrv ? `VFC ${n.hrv} ms` : '',
                              n.restingHr ? `FC repos ${n.restingHr}` : '',
                              n.sleepH !== undefined ? `sommeil montre ${String(n.sleepH).replace('.', ',')} h` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Muted>
                          {n.doubtful && !n.ignored ? (
                            <Text style={{ color: COLORS.warning, fontSize: 14 }}>Nuit trop courte : VFC pas prise en compte</Text>
                          ) : null}
                        </View>
                        <Pressable accessibilityRole="button" onPress={() => toggleNight(n.date)} style={n.ignored ? styles.yes : styles.no}>
                          <Text style={{ color: n.ignored ? COLORS.onAction : COLORS.text, fontWeight: '700', fontSize: 14 }}>
                            {n.ignored ? 'Rétablir' : 'Valeur fausse'}
                          </Text>
                        </Pressable>
                      </View>
                    ))
                  : null}
              </View>
            ) : null}
          </>
        ) : sync.connected ? (
          <Card>
            <Muted>Pas encore de données de forme. Elles arrivent après la première synchro de tes activités Garmin.</Muted>
          </Card>
        ) : null}

        {acts.length ? (
          <View style={styles.section}>
            <CardHead title="Volume par semaine" onInfo={() => setSheet('volume')} />
            <VolumeChart weeks={volume} />
          </View>
        ) : null}

        {acts.length ? (
          <View style={styles.section}>
            <CardHead title="Charge par semaine" onInfo={() => setSheet('charge')} />
            <Bars items={weeks.map((w) => ({ key: w.start, label: w.label, value: w.load, text: String(w.load || ''), current: w.current }))} height={90} />
            <Muted style={{ marginTop: 8 }}>
              Cette semaine : {String(lastWeek.hours).replace('.', ',')} h
              {manual.some((a) => a.date >= lastWeek.start) ? ' · estimée sans montre' : ''}
            </Muted>
          </View>
        ) : null}

        {reg.total ? (
          <Pressable accessibilityRole="button" onPress={() => setSheet('regularite')} style={styles.section}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Title style={{ marginBottom: 0 }}>Régularité</Title>
              <Icon name="info" color={COLORS.muted} size={18} />
              <Muted style={{ marginLeft: 'auto' }}>2 semaines</Muted>
            </View>
            <View style={{ flexDirection: 'row', gap: 5, marginTop: 14, marginBottom: 8, paddingHorizontal: 3 }} importantForAccessibility="no-hide-descendants">
              {Array.from({ length: 14 }, (_, i) => {
                const day = addDays(today, i - 13);
                const list = data.sessions.filter((s) => s.date === day);
                const some = list.some((s) => s.status === 'done');
                // Pas faite : un contour, jamais du rouge
                const open = !some && list.length > 0 && day < today;
                return (
                  <View
                    key={day}
                    style={{ flex: 1, height: 26, transform: [{ skewX: '-10deg' }], backgroundColor: some ? COLORS.success : open ? 'transparent' : day === today ? COLORS.accent : COLORS.cardAlt, borderWidth: open ? 2 : 0, borderColor: COLORS.border }}
                  />
                );
              })}
            </View>
            <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16 }}>
              {reg.done} séance{reg.done > 1 ? 's' : ''} sur {reg.total}
            </Text>
          </Pressable>
        ) : null}

        {pending.length ? (
          <>
            <Title style={{ marginBottom: 6, marginTop: 30 }}>À valider</Title>
            <View>
              {pending.map((s) => (
                <View
                  key={s.id}
                  style={styles.row}
                >
                  <SportBadge sport={s.sport} size={44} />
                  <Text style={{ flex: 1, color: COLORS.textSoft, fontSize: 15, lineHeight: 21 }}>
                    {cap(shortDayName(s.date))} {formatShort(s.date)} · {s.title || sportInfo(s.sport).label}
                    {sync.connected ? ' · faite sans montre ?' : ''}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={() => updateSession(s.id, { status: 'done' })} style={[styles.yes]}>
                    <Text style={{ color: COLORS.onAction, fontWeight: '700', fontSize: 15 }}>Oui</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => updateSession(s.id, { status: 'missed' })} style={styles.no}>
                    <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 15 }}>Non</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {sync.connected ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => setSheet('valide')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6, marginTop: 30 }} hitSlop={6}>
              <Title style={{ marginBottom: 0 }}>Validé tout seul</Title>
              <Icon name="info" color={COLORS.muted} size={18} />
            </Pressable>
            <View>
              {validated.length ? (
                validated.map(({ s, a }) => (
                  <Pressable accessibilityRole="button"
                    key={s.id}
                    onPress={() => router.push({ pathname: '/session/[id]', params: { id: s.id } })}
                    style={styles.row}
                  >
                    <SportBadge sport={s.sport} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 16 }}>
                        {cap(shortDayName(s.date))} · {s.title || sportInfo(s.sport).label}
                      </Text>
                      {a ? <Muted>{activityLine(a)}</Muted> : null}
                    </View>
                    <Icon name="check" size={22} color={COLORS.success} stroke={3} />
                  </Pressable>
                ))
              ) : (
                <Muted>Rien encore cette semaine.</Muted>
              )}
            </View>
          </>
        ) : null}

      </ScrollView>
      <InfoSheet content={sheetContent} color={sheetColor} onClose={() => setSheet(null)} />
    </SafeAreaView>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** 7,25 → « 7 h 15 », ou « 7h15 » quand la place manque */
function hoursText(h: number, tight = false): string {
  const min = Math.round(h * 60);
  const m = String(min % 60).padStart(2, '0');
  return tight ? `${Math.floor(min / 60)}h${m}` : `${Math.floor(min / 60)} h ${m}`;
}

function trendNote(trend?: number, goodUp?: boolean): { note?: string; noteColor?: string } {
  if (!trend) return {};
  return { note: `${trend > 0 ? '+' : '−'}${Math.abs(trend)} %`, noteColor: (goodUp ? trend > 0 : trend < 0) ? COLORS.success : COLORS.warning };
}

/** Un chiffre, son état en couleur, et ses quatre dernières semaines */
function Tile({ label, value, sub, color, points, onPress }: { label: string; value: string; sub: string; color: string; points: number[]; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label} : ${value}, ${sub}. Explication`} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.8 }]}>
      <View style={{ paddingHorizontal: 10 }}>
        <Text style={{ fontSize: 14, color: COLORS.muted }} numberOfLines={1}>
          {label}
        </Text>
        <Big size={42} style={{ marginTop: 4 }} numberOfLines={1}>
          {value}
        </Big>
        <Text style={{ fontSize: 13, fontWeight: '700', color }} numberOfLines={1} adjustsFontSizeToFit>
          {sub}
        </Text>
      </View>
      <Spark points={points} color={color} />
    </Pressable>
  );
}

function Spark({ points, color, height = 40 }: { points: number[]; color: string; height?: number }) {
  const [w, setW] = React.useState(0);
  const min = Math.min(...points);
  const span = Math.max(...points) - min || 1;
  const xy = points.map((v, i) => [(i / Math.max(1, points.length - 1)) * (w - 8), height - 8 - ((v - min) / span) * (height - 18)]);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  return (
    <View style={{ height, marginTop: 8 }} onLayout={(e) => setW(e.nativeEvent.layout.width)} importantForAccessibility="no-hide-descendants">
      {w && points.length > 1 ? (
        <Svg width={w} height={height}>
          <Path d={`${line}L${w - 8} ${height}L0 ${height}Z`} fill={color} opacity={0.22} />
          <Path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
          <Circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r={5} fill={COLORS.text} />
        </Svg>
      ) : null}
    </View>
  );
}

/** Titre de section avec le bouton d'explication */
function CardHead({ title, onInfo, state, color }: { title: string; onInfo: () => void; state?: string; color?: string }) {
  return (
    <Pressable onPress={onInfo} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${title}${state ? `, ${state}` : ''}, explication`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <Title style={{ marginBottom: 0 }}>{title}</Title>
      <Icon name="info" color={COLORS.muted} size={18} />
      {state ? <Text style={{ marginLeft: 'auto', color, fontSize: 14, fontWeight: '700' }}>{state}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, backgroundColor: COLORS.card, borderRadius: 16, paddingTop: 12, overflow: 'hidden' },
  section: { marginTop: 20, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 64, paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.line },
  yes: { backgroundColor: COLORS.action, borderRadius: 22, minHeight: 44, minWidth: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  no: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 22, minHeight: 44, minWidth: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  banner: { borderRadius: 14, padding: 14, marginBottom: 14 },
  night: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 10, marginTop: 10 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center' },
});
