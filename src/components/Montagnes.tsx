import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { daysBetween } from '../lib/dates';
import { PHASES } from '../lib/season';
import { Goal, SeasonBlock } from '../lib/types';
import { jMoins } from './Affiche';
import { SVG_FONT } from './Relief';
import { Appear, Grow } from './motion';
import { COLORS } from './ui';

const TOP = 58;
const BASE = 236;

/** La saison en montagnes : une par bloc, large comme sa durée, haute comme ses heures par semaine */
export function Montagnes({ blocks, goals, current, today }: { blocks: SeasonBlock[]; goals: Goal[]; current?: SeasonBlock; today: string }) {
  const { width: W } = useWindowDimensions();
  const start = blocks[0].start;
  const total = Math.max(1, daysBetween(start, blocks[blocks.length - 1].end) + 1);
  const at = (day: string) => (daysBetween(start, day) / total) * W;
  const maxH = Math.max(1, ...blocks.map((b) => b.hours ?? 0));
  const shapes = blocks.map((b) => {
    const x0 = at(b.start);
    const x1 = at(b.end) + W / total;
    const pad = Math.min(26, (x1 - x0) * 0.22);
    // Heures inconnues : une hauteur moyenne, sans chiffre
    const h = (BASE - TOP) * (b.hours ? 0.35 + 0.65 * (b.hours / maxH) : 0.6);
    return { b, l: x0 - pad, r: x1 + pad, x0, x1, h };
  });
  type Shape = (typeof shapes)[number];
  const y = (s: Shape, x: number) => BASE - s.h * (0.5 - 0.5 * Math.cos((2 * Math.PI * (x - s.l)) / (s.r - s.l)));
  const path = (s: Shape) => `M${s.l.toFixed(1)} ${BASE}${Array.from({ length: 33 }, (_, i) => s.l + ((s.r - s.l) * i) / 32).map((x) => `L${x.toFixed(1)} ${y(s, x).toFixed(1)}`).join('')}Z`;
  const now = shapes.find((s) => s.b === current);
  const others = shapes.filter((s) => s !== now);
  const here = now ? Math.max(12, at(today)) : 0;
  const goal = goals[0];
  const flag = goal ? Math.min(W - 14, Math.max(66, at(goal.date))) : 0;
  const mid = (s: Shape) => Math.min(W - 26, Math.max(26, (s.x0 + s.x1) / 2));
  const label = `Heures par semaine, bloc par bloc : ${blocks.map((b) => `${PHASES[b.phase].label}${b.hours ? ` ${b.hours} h` : ''}`).join(', ')}`;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ marginHorizontal: -20 }}>
      <Grow height={BASE + 32} pivot={BASE}>
      <Svg width={W} height={BASE + 32}>
        <Defs>
          <LinearGradient id="mont" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={COLORS.accent} />
            <Stop offset="1" stopColor="#5A2A34" />
          </LinearGradient>
        </Defs>
        {others.map((s) => (
          <Path key={s.b.id} d={path(s)} fill={s.b.end < today ? '#2A3976' : '#3E52A3'} />
        ))}
        {now ? <Path d={path(now)} fill="url(#mont)" /> : null}
      </Svg>
      </Grow>
      {/* Les montagnes d'abord, puis ce qu'on lit dessus */}
      <Appear delay={300} from={-14} style={StyleSheet.absoluteFill}>
      <Svg width={W} height={BASE + 32}>
        {shapes.map((s) =>
          s.b.hours && s.x1 - s.x0 > 30 ? (
            <SvgText key={s.b.id} x={mid(s)} y={BASE - s.h - 10} fontSize={15} fontWeight="700" fontFamily={SVG_FONT} textAnchor="middle" fill={COLORS.text}>
              {`${String(s.b.hours).replace('.', ',')} h`}
            </SvgText>
          ) : null,
        )}
        {shapes.map((s) =>
          // Un bloc trop court n'a pas la place pour son nom : il est dans la liste dessous
          s.x1 - s.x0 > PHASES[s.b.phase].label.length * 7.2 ? (
            <SvgText key={s.b.id} x={mid(s)} y={BASE + 22} fontSize={14} fontWeight={s === now ? '800' : '600'} fontFamily={SVG_FONT} textAnchor="middle" fill={s === now ? COLORS.accentText : COLORS.text}>
              {PHASES[s.b.phase].label}
            </SvgText>
          ) : null,
        )}
        {goal ? (
          <>
            <Path d={`M${flag} ${BASE}V${BASE - 78}`} stroke={COLORS.text} strokeWidth={3} />
            <Path d={`M${flag + 1} ${BASE - 78}h-54l8 12-8 12h54z`} fill={COLORS.text} />
            <SvgText x={flag - 22} y={BASE - 61} fontSize={13} fontWeight="800" fontFamily={SVG_FONT} textAnchor="middle" fill={COLORS.onAction}>
              {jMoins(goal, today)}
            </SvgText>
          </>
        ) : null}
        {now ? (
          <>
            <Circle cx={here} cy={y(now, here)} r={7} fill={COLORS.text} />
            <SvgText x={here < 70 ? here + 12 : here - 12} y={y(now, here) - 10} fontSize={14} fontWeight="700" fontFamily={SVG_FONT} textAnchor={here < 70 ? 'start' : 'end'} fill={COLORS.text}>
              tu es ici
            </SvgText>
          </>
        ) : null}
      </Svg>
      </Appear>
    </View>
  );
}
