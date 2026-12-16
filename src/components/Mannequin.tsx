import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { FIGURES } from '../lib/renfo/figures';
import { blend, drawFigure, FigureColors, phaseAt } from '../lib/renfo/mannequin';
import { COLORS } from './ui';

/** Couleurs du mannequin, prises dans le thème de l'app */
export function figureColors(bg: string = COLORS.card): FigureColors {
  return { body: COLORS.figure, far: COLORS.figureFar, hot: COLORS.muscle, hotFar: blend(COLORS.muscle, bg, 0.55), prop: COLORS.prop, band: COLORS.band };
}

/**
 * Le mannequin d'un exercice : position de départ, d'arrivée, ou animé au rythme de l'exo.
 * L'animation tourne à environ 30 images par seconde, seulement quand mode = 'anim'.
 */
export function Mannequin({
  id,
  width,
  height,
  mode = 'anim',
  bg,
}: {
  id: string;
  width: number;
  height: number;
  mode?: 'anim' | 'depart' | 'arrivee';
  bg?: string;
}) {
  const fig = FIGURES[id];
  const [now, setNow] = useState(0);
  const t0 = useRef(0);
  useEffect(() => {
    if (mode !== 'anim' || !fig) return;
    let dead = false;
    let last = 0;
    t0.current = Date.now();
    let raf = 0;
    const loop = () => {
      if (dead) return;
      const ts = Date.now();
      if (ts - last > 33) {
        last = ts;
        setNow(ts);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
  }, [mode, id, fig]);
  const colors = useMemo(() => figureColors(bg), [bg]);
  if (!fig) return <View style={{ width, height }} />;
  const t = mode === 'arrivee' ? 1 : mode === 'depart' ? 0 : phaseAt(fig, Math.max(0, (now - t0.current) / 1000));
  const frame = drawFigure(fig, t, width, height, colors);
  return (
    <Svg width={width} height={height}>
      {frame.ground ? <Rect x={frame.ground.x} y={frame.ground.y} width={frame.ground.w} height={2} rx={1} fill={COLORS.border} /> : null}
      {frame.shapes.map((s, i) => (
        <Path key={i} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} strokeLinecap="round" />
      ))}
    </Svg>
  );
}
