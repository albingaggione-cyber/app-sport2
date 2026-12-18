import React from 'react';
import { ScrollView, Text } from 'react-native';
import { Card, COLORS, Muted, Title } from '../../components/ui';
import { hrZones, restingHr } from '../../lib/hrZones';
import { useStore } from '../../lib/store';

function paceFromKmh(kmh: number): string {
  if (!kmh) return '-';
  const secPerKm = 3600 / kmh;
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}'${String(s).padStart(2, '0')}/km`;
}

const BIKE = [
  ['Z1 Récup', 0, 0.55],
  ['Z2 Endurance', 0.56, 0.75],
  ['Z3 Tempo', 0.76, 0.9],
  ['Z4 Seuil', 0.91, 1.05],
  ['Z5 PMA', 1.06, 1.2],
] as const;
const RUN = [
  ['Endurance (65-75 % VMA)', 0.65, 0.75],
  ['Seuil (85-90 % VMA)', 0.85, 0.9],
  ['VMA (95-100 %)', 0.95, 1],
] as const;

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
        {!ftp ? null : BIKE.map(([label, lo, hi]) => (
          <Text key={label} style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 22 }}>
            {label} : {Math.round(ftp * lo)}–{Math.round(ftp * hi)} W
          </Text>
        ))}
      </Card>
      <Card>
        <Title>Course{vma ? ` · VMA ${String(vma).replace('.', ',')} km/h` : ''}</Title>
        {!vma ? <Muted>VMA inconnue : ajoute-la dans Mes infos, ou demande un test au coach.</Muted> : null}
        {!vma ? null : RUN.map(([label, lo, hi]) => (
          <Text key={label} style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 22 }}>
            {label} : {paceFromKmh(vma * lo)} → {paceFromKmh(vma * hi)}
          </Text>
        ))}
      </Card>
      <Card>
        <Title>Cardio{data.profile.hrMax ? ` · FC max ${data.profile.hrMax}` : ''}</Title>
        {hr.length ? (
          <>
            {hr.map((z) => (
              <Text key={z.key} style={{ color: COLORS.textSoft, fontSize: 14, lineHeight: 22 }}>
                {z.label} : {z.from}–{z.to} bpm
              </Text>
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
