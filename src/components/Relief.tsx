import React, { useId, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { Seg } from '../lib/relief';
import { Appear, Grow } from './motion';
import { COLORS } from './ui';

// Sur le web, le texte d'un dessin n'hérite pas de la police de l'app
export const SVG_FONT = Platform.OS === 'web' ? 'system-ui, sans-serif' : undefined;

const n = (x: number) => x.toFixed(1);

function profile(segs: Seg[], w: number, h: number) {
  const total = segs.reduce((t, s) => t + s.min, 0) || 1;
  const boxes: { x: number; x2: number; y: number; seg: Seg }[] = [];
  let at = 0;
  for (const seg of segs) {
    const x = (at / total) * w;
    at += seg.min;
    boxes.push({ x, x2: (at / total) * w, y: h - seg.level * h, seg });
  }
  let line = `M0 ${n(boxes[0].y)}`;
  boxes.forEach((b, i) => {
    const next = boxes[i + 1];
    if (!next) return void (line += `L${n(w)} ${n(b.y)}`);
    // Montées et descentes arrondies, sans jamais déborder d'une étape courte
    const r = Math.min(7, (b.x2 - b.x) / 2, (next.x2 - next.x) / 2);
    line += `L${n(b.x2 - r)} ${n(b.y)}C${n(b.x2)} ${n(b.y)} ${n(b.x2)} ${n(next.y)} ${n(b.x2 + r)} ${n(next.y)}`;
  });
  return { boxes, line, area: `${line}L${n(w)} ${n(h)}L0 ${n(h)}Z` };
}

/** Le relief de la séance : le terrain en marine, les efforts durs en orange. `grow` : il se lève à l'ouverture, les minutes arrivent ensuite */
export function Relief({ segs, height, labels = true, grow = false }: { segs: Seg[]; height: number; labels?: boolean; grow?: boolean }) {
  const id = useId().replace(/\W/g, '');
  const [w, setW] = useState(0);
  const total = Math.round(segs.reduce((t, s) => t + s.min, 0));
  const { boxes, line, area } = profile(segs, w || 1, height - 3);
  const hard = boxes.filter((b) => b.seg.hard);
  return (
    <View
      style={{ height }}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Ton effort en ${total} min${hard.length ? `, ${hard.length} fois dur` : ''}`}
    >
      {w ? (
        <>
        <Grow height={height} play={grow}>
        <Svg width={w} height={height} viewBox={`0 -3 ${w} ${height}`}>
          <Defs>
            <LinearGradient id={`e${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#4B60AE" />
              <Stop offset="1" stopColor={COLORS.bg} />
            </LinearGradient>
            <LinearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={COLORS.accent} />
              <Stop offset="1" stopColor={COLORS.bg} />
            </LinearGradient>
            <ClipPath id={`c${id}`}>
              {hard.map((b, i) => (
                <Rect key={i} x={b.x - 7} y={-3} width={b.x2 - b.x + 14} height={height} />
              ))}
            </ClipPath>
          </Defs>
          <Path d={area} fill={`url(#e${id})`} />
          <Path d={line} fill="none" stroke="#9DB0F2" strokeWidth={2} />
          {hard.length ? (
            <G clipPath={`url(#c${id})`}>
              <Path d={area} fill={`url(#h${id})`} />
              <Path d={line} fill="none" stroke="#FFC29C" strokeWidth={3} />
            </G>
          ) : null}
        </Svg>
        </Grow>
        {labels ? (
          <Appear delay={260} from={0} play={grow} style={StyleSheet.absoluteFill}>
            <Svg width={w} height={height} viewBox={`0 -3 ${w} ${height}`}>
              {boxes
                .filter((b) => b.x2 - b.x >= 34 && b.seg.min >= 1)
                .map((b, i) => (
                  <SvgText key={i} x={(b.x + b.x2) / 2} y={b.y + 21} textAnchor="middle" fontSize={14} fontWeight="700" fontFamily={SVG_FONT} fill={b.seg.hard ? COLORS.onAccent : COLORS.text}>
                    {`${Math.round(b.seg.min)}${b.x2 - b.x >= 52 ? ' min' : "'"}`}
                  </SvgText>
                ))}
            </Svg>
          </Appear>
        ) : null}
        </>
      ) : null}
    </View>
  );
}
