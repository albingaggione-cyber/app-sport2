import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatShort, addDays } from '../lib/dates';
import { KM_SPORTS, VOLUME_SPORTS, VolumeSport, WeekVolume } from '../lib/formeState';
import { sportInfo } from '../lib/sports';
import { Big, Chip, COLORS, Muted, Segmented } from './ui';

// Volume par sport et par semaine (style Strava) : kilomètres d'un seul sport (par défaut), ou heures empilées par sport
// (1 km de nage n'a rien à voir avec 1 km de vélo, on ne les additionne pas).

const H = 110;
const fr = (n: number) => String(n).replace('.', ',');
// Du haut vers le bas de la barre : renfo, course, vélo, natation
const STACK: VolumeSport[] = ['strength', 'run', 'bike', 'swim'];

/** Barres penchées, une par semaine : la semaine en cours en orange, les autres en bleu */
export function Bars({
  items,
  height,
  selected,
  onPress,
}: {
  items: { key: string; label: string; value: number; text: string; current?: boolean; planned?: number; parts?: { color: string; value: number }[] }[];
  height: number;
  selected?: string | null;
  onPress?: (key: string) => void;
}) {
  const max = Math.max(1, ...items.map((x) => Math.max(x.value, x.planned ?? 0)));
  const h = (v: number) => (v / max) * height;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 6 }}>
      {items.map((x) => {
        const isSel = x.key === selected;
        const Box = onPress ? Pressable : View;
        return (
          <Box
            key={x.key}
            {...(onPress ? { onPress: () => onPress(x.key), accessibilityRole: 'button' as const, accessibilityState: { selected: isSel } } : { accessible: true })}
            accessibilityLabel={`Semaine ${x.label} : ${x.text || 0}`}
            style={{ flex: 1, alignItems: 'center', gap: 4 }}
          >
            <View style={{ width: '100%', height: height + 24, justifyContent: 'flex-end' }}>
              {x.planned ? <View style={[styles.planned, { height: Math.max(4, h(x.planned)) }]} /> : null}
              <Big size={18} style={{ textAlign: 'center' }} numberOfLines={1}>
                {x.text}
              </Big>
              <View style={[styles.bar, isSel && { borderWidth: 2, borderColor: COLORS.text }]}>
                {x.parts
                  ? x.parts.map((p, i) => <View key={i} style={{ height: h(p.value), backgroundColor: p.color }} />)
                  : <View style={{ height: x.value ? Math.max(3, h(x.value)) : 3, backgroundColor: x.current ? COLORS.accent : COLORS.bar }} />}
              </View>
            </View>
            <Text style={{ fontSize: 13, color: x.current ? COLORS.accentText : COLORS.muted, fontWeight: x.current ? '700' : '400' }} numberOfLines={1} maxFontSizeMultiplier={1.1}>
              {x.label}
            </Text>
          </Box>
        );
      })}
    </View>
  );
}

export function VolumeChart({ weeks }: { weeks: WeekVolume[] }) {
  const [mode, setMode] = useState<'h' | 'km'>('km');
  const [sport, setSport] = useState<VolumeSport>('run');
  const [sel, setSel] = useState<string | null>(null);
  const selected = weeks.find((w) => w.start === sel);
  return (
    <View>
      <View style={{ marginBottom: 10, flexDirection: 'row' }}>
        <Segmented
          stretch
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
            <Chip key={k} label={sportInfo(k).label} selected={sport === k} onPress={() => setSport(k)} />
          ))}
        </View>
      ) : null}
      <Bars
        height={H}
        selected={sel}
        onPress={(key) => setSel(sel === key ? null : key)}
        items={weeks.map((w) => {
          const v = mode === 'h' ? w.totalH : w.km[sport];
          return {
            key: w.start,
            label: w.label,
            value: v,
            text: v ? fr(mode === 'h' ? v : Math.round(v)) : '',
            current: w.current,
            planned: mode === 'h' ? w.plannedH : undefined,
            parts: mode === 'h' ? STACK.filter((k) => w.hours[k]).map((k) => ({ color: sportInfo(k).color, value: w.hours[k] })) : undefined,
          };
        })}
      />
      {mode === 'h' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
          {VOLUME_SPORTS.map((k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: sportInfo(k).color }} />
              <Muted>{sportInfo(k).label}</Muted>
            </View>
          ))}
          {weeks.some((w) => w.plannedH) ? <Muted>pointillé = prévu cette semaine</Muted> : null}
        </View>
      ) : null}
      {selected ? (
        <View style={styles.detail}>
          <Text style={{ color: COLORS.text, fontWeight: '700', fontSize: 15, marginBottom: 4 }}>
            {selected.label} · du {formatShort(selected.start)} au {formatShort(addDays(selected.start, 6))} · {fr(selected.totalH)} h
            {selected.plannedH ? ` (${fr(selected.plannedH)} h prévues)` : ''}
          </Text>
          {VOLUME_SPORTS.filter((k) => selected.hours[k] || selected.km[k]).map((k) => (
            <Text key={k} style={{ color: COLORS.textSoft, fontSize: 15, lineHeight: 22 }}>
              <Text style={{ color: sportInfo(k).color, fontWeight: '700' }}>{sportInfo(k).label}</Text> : {fr(selected.hours[k])} h
              {k !== 'strength' && selected.km[k] ? ` · ${fr(selected.km[k])} km` : ''}
            </Text>
          ))}
          {!selected.totalH ? <Muted>Aucune activité cette semaine.</Muted> : null}
        </View>
      ) : (
        <Muted style={{ marginTop: 8 }}>Touche une semaine pour voir le détail.</Muted>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: '100%', overflow: 'hidden', justifyContent: 'flex-end', minHeight: 3, transform: [{ skewX: '-8deg' }] },
  planned: { position: 'absolute', bottom: 0, left: 0, right: 0, borderWidth: 1.5, borderStyle: 'dashed', borderColor: COLORS.muted, transform: [{ skewX: '-8deg' }] },
  detail: { marginTop: 10, backgroundColor: COLORS.cardAlt, borderRadius: 14, padding: 14 },
});
