import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, COLORS, Muted, Title } from '../../components/ui';
import { hrZones, restingHr } from '../../lib/hrZones';
import { useStore } from '../../lib/store';

function pace(kmh: number): string {
  const sec = Math.round(3600 / kmh);
  return `${Math.floor(sec / 60)}'${String(sec % 60).padStart(2, '0')}`;
}

const BIKE = [
  ['Z1 Récup', 0, 0.55],
  ['Z2 Endurance', 0.56, 0.75],
  ['Z3 Tempo', 0.76, 0.9],
  ['Z4 Seuil', 0.91, 1.05],
  ['Z5 PMA', 1.06, 1.2],
] as const;
const RUN = [
  ['Endurance', 0.65, 0.75, COLORS.info],
  ['Seuil', 0.85, 0.9, '#FACC15'],
  ['VMA', 0.95, 1, COLORS.danger],
] as const;
// Du plus facile au plus dur, mêmes couleurs que le profil de puissance des séances
const ZONE_COLORS = [COLORS.faint, COLORS.info, COLORS.success, '#FACC15', '#FB923C'];

/** Une zone : repère de couleur, nom, valeurs alignées à droite */
function Zone({ label, value, unit, color, sub, first }: { label: string; value: string; unit: string; color: string; sub?: string; first: boolean }) {
  const [, tag, name] = label.match(/^(Z\d) (.*)$/) ?? [];
  return (
    <View style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: COLORS.line }]} accessible accessibilityLabel={`${label} : ${value} ${unit}`}>
      <View style={[styles.tag, { backgroundColor: color + '26' }]}>
        {tag ? <Text style={{ color, fontWeight: '800', fontSize: 13 }}>{tag}</Text> : <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.textSoft, fontSize: 15, fontWeight: '600' }}>{name ?? label}</Text>
        {sub ? <Muted style={{ fontSize: 12 }}>{sub}</Muted> : null}
      </View>
      <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
        {value}
        <Text style={{ color: COLORS.muted, fontSize: 12, fontWeight: '400' }}> {unit}</Text>
      </Text>
    </View>
  );
}

// Mes zones, calculées depuis la FTP et la VMA de Mes infos.
export default function MesZones() {
  const { data } = useStore();
  const { ftpW: ftp, vmaKmh: vma } = data.profile;
  const rest = restingHr(data);
  const hr = hrZones(data.profile, rest);
  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Card>
        <Title>Vélo{ftp ? ` · FTP ${ftp} W` : ''}</Title>
        {!ftp ? <Muted>FTP inconnue : ajoute-la dans Mes infos, ou demande un test au coach.</Muted> : null}
        {!ftp ? null : BIKE.map(([label, lo, hi], i) => (
          <Zone key={label} first={!i} label={label} color={ZONE_COLORS[i]} value={lo ? `${Math.round(ftp * lo)}–${Math.round(ftp * hi)}` : `< ${Math.round(ftp * hi)}`} unit="W" />
        ))}
      </Card>
      <Card>
        <Title>Course{vma ? ` · VMA ${String(vma).replace('.', ',')} km/h` : ''}</Title>
        {!vma ? <Muted>VMA inconnue : ajoute-la dans Mes infos, ou demande un test au coach.</Muted> : null}
        {!vma ? null : RUN.map(([label, lo, hi, color], i) => (
          <Zone key={label} first={!i} label={label} color={color} sub={`${Math.round(lo * 100)}-${Math.round(hi * 100)} % de la VMA`} value={`${pace(vma * lo)} – ${pace(vma * hi)}`} unit="/km" />
        ))}
      </Card>
      <Card>
        <Title>Cardio{data.profile.hrMax ? ` · FC max ${data.profile.hrMax}` : ''}</Title>
        {hr.length ? (
          <>
            {hr.map((z, i) => (
              <Zone key={z.key} first={!i} label={z.label} color={ZONE_COLORS[i]} value={`${z.from}–${z.to}`} unit="bpm" />
            ))}
            <Muted style={{ marginTop: 8, fontSize: 12 }}>
              {rest ? `Calculées avec ta FC de repos (${rest} bpm${data.profile.hrRest ? '' : ', montre'}).` : '% de la FC max. Ajoute ta FC de repos pour des zones plus justes.'}
            </Muted>
          </>
        ) : (
          <Muted>Ajoute ta FC max dans Mes infos pour avoir tes zones.</Muted>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 7 },
  tag: { width: 36, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
