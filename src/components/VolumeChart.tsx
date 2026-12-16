import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatShort, addDays } from '../lib/dates';
import { KM_SPORTS, VOLUME_SPORTS, VolumeSport, WeekVolume } from '../lib/formeState';
import { sportInfo } from '../lib/sports';
import { Chip, COLORS, Muted, Segmented } from './ui';

// Volume par sport et par semaine (style Strava) : kilomètres d'un seul sport (par défaut), ou heures empilées par sport
// (1 km de nage n'a rien à voir avec 1 km de vélo, on ne les additionne pas).

const H = 110;
const fr = (n: number) => String(n).replace('.', ',');
// Du haut vers le bas de la barre : renfo, course, vélo, natation
const STACK: VolumeSport[] = ['strength', 'run', 'bike', 'swim'];

export function VolumeChart({ weeks }: { weeks: WeekVolume[] }) {
  const [mode, setMode] = useState<'h' | 'km'>('km');
  const [sport, setSport] = useState<VolumeSport>('run');
  const [sel, setSel] = useState<string | null>(null);
  const value = (w: WeekVolume) => (mode === 'h' ? w.totalH : w.km[sport]);
  const max = Math.max(1, ...weeks.map((w) => (mode === 'h' ? Math.max(w.totalH, w.plannedH ?? 0) : w.km[sport])));
  const selected = weeks.find((w) => w.start === sel);
  return (
    <View>
      <View style={{ marginBottom: 8 }}>
        <Segmented
          options={[
            { key: 'km', label: 'Kilomètres' },
            { key: 'h', label: 'Heures' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>
      {mode === 'km' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {KM_SPORTS.map((k) => (
            <Chip key={k} label={sportInfo(k).label} selected={sport === k} onPress={() => setSport(k)} color={sportInfo(k).color} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 4 }}>
        {weeks.map((w) => {
          const v = value(w);
          const isSel = w.start === sel;
          return (
            <Pressable accessibilityRole="button"
              key={w.start}
              onPress={() => setSel(isSel ? null : w.start)}
              style={{ flex: 1, alignItems: 'center', gap: 4 }}
              accessibilityLabel={`Semaine ${w.label}`}
            >
              <Text style={{ fontSize: 10, color: COLORS.muted }}>{v ? fr(mode === 'h' ? v : Math.round(v)) : ''}</Text>
              <View style={{ width: '100%', height: H, justifyContent: 'flex-end' }}>
                {mode === 'h' && w.plannedH ? (
                  <View style={[styles.planned, { height: Math.max(4, (w.plannedH / max) * H) }]} />
                ) : null}
                <View style={[styles.bar, isSel && { borderWidth: 2, borderColor: COLORS.text }]}>
                  {mode === 'h' ? (
                    STACK.map((k) =>
                      w.hours[k] ? (
                        <View key={k} style={{ height: (w.hours[k] / max) * H, backgroundColor: sportInfo(k).color }} />
                      ) : null,
                    )
                  ) : v ? (
                    <View style={{ height: Math.max(3, (v / max) * H), backgroundColor: sportInfo(sport).color }} />
                  ) : null}
                </View>
              </View>
              <Text style={{ fontSize: 10.5, fontWeight: '600', color: w.current ? COLORS.accentText : COLORS.muted }}>{w.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {mode === 'h' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
          {VOLUME_SPORTS.map((k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: sportInfo(k).color }} />
              <Muted style={{ fontSize: 11.5 }}>{sportInfo(k).label}</Muted>
            </View>
          ))}
          {weeks.some((w) => w.plannedH) ? <Muted style={{ fontSize: 11.5 }}>pointillé = prévu cette semaine</Muted> : null}
        </View>
      ) : null}
      {selected ? (
        <View style={styles.detail}>
          <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 13, marginBottom: 4 }}>
            {selected.label} · du {formatShort(selected.start)} au {formatShort(addDays(selected.start, 6))} · {fr(selected.totalH)} h
            {selected.plannedH ? ` (${fr(selected.plannedH)} h prévues)` : ''}
          </Text>
          {VOLUME_SPORTS.filter((k) => selected.hours[k] || selected.km[k]).map((k) => (
            <Text key={k} style={{ color: COLORS.textSoft, fontSize: 13, lineHeight: 19 }}>
              <Text style={{ color: sportInfo(k).color, fontWeight: '700' }}>{sportInfo(k).label}</Text> : {fr(selected.hours[k])} h
              {k !== 'strength' && selected.km[k] ? ` · ${fr(selected.km[k])} km` : ''}
            </Text>
          ))}
          {!selected.totalH ? <Muted>Aucune activité cette semaine.</Muted> : null}
        </View>
      ) : (
        <Muted style={{ fontSize: 11.5, marginTop: 8 }}>Touche une semaine pour voir le détail.</Muted>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: '100%', borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end', minHeight: 3, backgroundColor: '#2C3A6B' },
  planned: { position: 'absolute', bottom: 0, left: 0, right: 0, borderWidth: 1.5, borderStyle: 'dashed', borderColor: COLORS.muted, borderRadius: 6 },
  detail: { marginTop: 10, backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 10 },
});
