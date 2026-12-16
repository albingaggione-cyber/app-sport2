// Mannequin des exercices de renfo : vue de profil, toujours dans le même style.
// Monde : sol à y = 0, y vers le haut, le mannequin regarde vers +x.
// Chaque exercice a 2 positions (départ A, arrivée B) ; l'animation passe de l'une à l'autre
// au rythme de l'exercice (descente, tenue, remontée, tenue).

export type Pt = [number, number];

/** Zones colorées sur le mannequin */
export type Hot = 'cuisses' | 'fessiers' | 'mollets' | 'tronc' | 'bras' | 'epaules';

/** Un membre : soit l'extrémité visée (ik), soit les 2 angles (fk, 0 = vers le bas, 90 = vers l'avant, 180 = vers le haut) */
export interface LimbSpec {
  ik?: Pt;
  fk?: [number, number];
  /** Sens du genou ou du coude quand on vise un point (ik) */
  pref?: Pt;
  /** Pointe du pied fixe (pied posé), sinon le pied suit toeDir */
  toe?: Pt;
  /** Direction du pied, même convention que fk (90 = à plat vers l'avant) */
  toeDir?: number;
}

export interface Pose {
  hip: Pt;
  /** Angle du buste : 0 = droit, 90 = penché vers l'avant à l'horizontale, -90 = couché sur le dos */
  torso: number;
  /** Inclinaison de la tête par rapport au buste */
  head?: number;
  /** Jambe et bras du côté de l'œil (N) et du côté opposé (F, plus sombre) */
  legN: LimbSpec;
  legF: LimbSpec;
  armN: LimbSpec;
  armF: LimbSpec;
}

export type Prop =
  | { kind: 'box'; x: number; w: number; h: number }
  | { kind: 'wall'; x: number }
  | { kind: 'bar'; x: number; y: number }
  /** db = haltère, kb = kettlebell, bar = barre vue de face, disc = barre vue de côté (le disque) */
  | { kind: 'weight'; hand: 'N' | 'F' | 'both'; type: 'db' | 'kb' | 'bar' | 'disc' }
  | { kind: 'band'; anchor: Pt; hand: 'N' | 'F' | 'both' }
  /** Plateau de presse sous les pieds, perpendiculaire aux jambes */
  | { kind: 'plate' }
  /** Swiss ball sous l'avant-bras proche : il roule avec lui */
  | { kind: 'ball'; r: number };

export interface Figure {
  A: Pose;
  B: Pose;
  /** Secondes : aller vers B, tenue en B, retour vers A, tenue en A */
  tempo: [number, number, number, number];
  /** Position tenue (gainage) : petite respiration seulement */
  still?: boolean;
  /** Mouvement en boucle (moulinets) : A → B puis on recommence */
  loop?: boolean;
  hot: Hot[];
  props?: Prop[];
  /** Pas de sol (suspendu) */
  noGround?: boolean;
  /** Saut entre A et B : hauteur gagnée au milieu du mouvement */
  jump?: number;
}

export interface FigureColors {
  body: string;
  far: string;
  hot: string;
  hotFar: string;
  prop: string;
  band: string;
}

export interface Shape {
  d: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
}

const L = { torso: 52, neck: 5, head: 11, ua: 30, fa: 28, th: 44, sh: 42 };
const R = { hip: 10, chest: 12, th: [8.5, 6], sh: [6, 4.5], ua: [5.5, 4.5], fa: [4.5, 3.8], foot: 3.8 };

const rad = (d: number) => (d * Math.PI) / 180;
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const len = (a: Pt) => Math.hypot(a[0], a[1]);
const down = (deg: number, l: number): Pt => [Math.sin(rad(deg)) * l, -Math.cos(rad(deg)) * l];
const up = (deg: number, l: number): Pt => [Math.sin(rad(deg)) * l, Math.cos(rad(deg)) * l];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpP = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

function ik(root: Pt, target: Pt, l1: number, l2: number, pref: Pt): [Pt, Pt] {
  let d = sub(target, root);
  let dist = len(d);
  const max = l1 + l2 - 0.01;
  if (dist > max) {
    d = mul(d, max / dist);
    dist = max;
  }
  if (dist < 1e-6) dist = 1e-6;
  const phi = Math.atan2(d[1], d[0]);
  const a = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))));
  const c1 = add(root, [Math.cos(phi + a) * l1, Math.sin(phi + a) * l1]);
  const c2 = add(root, [Math.cos(phi - a) * l1, Math.sin(phi - a) * l1]);
  const dot = (p: Pt) => (p[0] - root[0]) * pref[0] + (p[1] - root[1]) * pref[1];
  const joint = dot(c1) >= dot(c2) ? c1 : c2;
  const end = add(root, d);
  const seg = sub(end, joint);
  return [joint, add(joint, mul(seg, l2 / (len(seg) || 1e-6)))];
}

function limb(root: Pt, spec: LimbSpec, l1: number, l2: number): [Pt, Pt] {
  if (spec.ik) return ik(root, spec.ik, l1, l2, spec.pref ?? [1, 0]);
  const fk = spec.fk ?? [0, 0];
  const j = add(root, down(fk[0], l1));
  return [j, add(j, down(fk[1], l2))];
}

function mixLimb(a: LimbSpec, b: LimbSpec, t: number): LimbSpec {
  const o: LimbSpec = { pref: (t < 0.5 ? a : b).pref };
  if (a.ik && b.ik) {
    o.ik = lerpP(a.ik, b.ik, t);
    // Un pied ou une main qui se déplace beaucoup passe en arc (on lève le pied pour faire un pas)
    const moved = len(sub(a.ik, b.ik));
    if (moved > 12) o.ik = [o.ik[0], o.ik[1] + Math.sin(Math.PI * t) * Math.min(14, moved * 0.25)];
  } else if (a.fk && b.fk) o.fk = [lerp(a.fk[0], b.fk[0], t), lerp(a.fk[1], b.fk[1], t)];
  else return t < 0.5 ? a : b;
  if (a.toe && b.toe) o.toe = lerpP(a.toe, b.toe, t);
  if (a.toeDir !== undefined || b.toeDir !== undefined) o.toeDir = lerp(a.toeDir ?? 90, b.toeDir ?? 90, t);
  return o;
}

export function mixPose(A: Pose, B: Pose, t: number): Pose {
  return {
    hip: lerpP(A.hip, B.hip, t),
    torso: lerp(A.torso, B.torso, t),
    head: lerp(A.head ?? 0, B.head ?? 0, t),
    legN: mixLimb(A.legN, B.legN, t),
    legF: mixLimb(A.legF, B.legF, t),
    armN: mixLimb(A.armN, B.armN, t),
    armF: mixLimb(A.armF, B.armF, t),
  };
}

interface Leg {
  knee: Pt;
  ankle: Pt;
  toe: Pt;
}
interface Arm {
  elbow: Pt;
  hand: Pt;
}
export interface Skeleton {
  hip: Pt;
  sh: Pt;
  headC: Pt;
  legN: Leg;
  legF: Leg;
  armN: Arm;
  armF: Arm;
}

export function skeleton(P: Pose): Skeleton {
  const hip = P.hip;
  const sh = add(hip, up(P.torso, L.torso));
  const headC = add(sh, up(P.torso + (P.head ?? 0), L.neck + L.head));
  const leg = (s: LimbSpec): Leg => {
    const [knee, ankle] = limb(hip, s, L.th, L.sh);
    const toe = s.toe ?? add(ankle, down(s.toeDir ?? 90, 13));
    return { knee, ankle, toe };
  };
  const arm = (s: LimbSpec): Arm => {
    const [elbow, hand] = limb(sh, s, L.ua, L.fa);
    return { elbow, hand };
  };
  return { hip, sh, headC, legN: leg(P.legN), legF: leg(P.legF), armN: arm(P.armN), armF: arm(P.armF) };
}

/** Capsule effilée (un segment du corps), en coordonnées écran */
function capsule(p: Pt, q: Pt, r1: number, r2: number): string {
  const d = sub(q, p);
  const l = len(d) || 1e-6;
  const u: Pt = [d[0] / l, d[1] / l];
  const n: Pt = [-u[1], u[0]];
  const a = add(p, mul(n, r1));
  const b = add(q, mul(n, r2));
  const c = sub(q, mul(n, r2));
  const e = sub(p, mul(n, r1));
  const f = (v: number) => v.toFixed(1);
  return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}A${f(r2)} ${f(r2)} 0 0 0 ${f(c[0])} ${f(c[1])}L${f(e[0])} ${f(e[1])}A${f(r1)} ${f(r1)} 0 0 0 ${f(a[0])} ${f(a[1])}Z`;
}

const circle = (c: Pt, r: number) => capsule(c, [c[0] + 0.01, c[1]], r, r);

/** Centre du swiss ball : sous le milieu de l'avant-bras proche */
function ballCenter(S: Skeleton, r: number): Pt {
  const m = mul(add(S.armN.elbow, S.armN.hand), 0.5);
  return [m[0], m[1] - R.fa[0] - r];
}

function propsBehind(fig: Figure, S: Skeleton, T: (p: Pt) => Pt, k: number, colors: FigureColors): Shape[] {
  const out: Shape[] = [];
  for (const p of fig.props ?? []) {
    if (p.kind === 'box') {
      const a = T([p.x, p.h]);
      const b = T([p.x + p.w, 0]);
      const r = Math.min(3 * k, (b[0] - a[0]) / 4);
      out.push({ d: roundRect(a[0], a[1], b[0] - a[0], b[1] - a[1], r), fill: colors.prop });
    } else if (p.kind === 'wall') {
      const a = T([p.x - 4, 170]);
      const b = T([p.x, 0]);
      out.push({ d: roundRect(a[0], a[1], b[0] - a[0], b[1] - a[1], 0), fill: colors.prop });
    } else if (p.kind === 'bar') {
      const a = T([p.x - 22, p.y]);
      const b = T([p.x + 22, p.y]);
      out.push({ d: capsule(a, b, 2 * k, 2 * k), fill: colors.prop });
    } else if (p.kind === 'band') {
      const anchor = T(p.anchor);
      const hands = p.hand === 'both' ? [S.armF.hand, S.armN.hand] : [p.hand === 'N' ? S.armN.hand : S.armF.hand];
      for (const h of hands) {
        const q = T(h);
        out.push({ d: `M${anchor[0].toFixed(1)} ${anchor[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`, fill: 'none', stroke: colors.band, strokeWidth: Math.max(1.5, 1.6 * k) });
      }
      out.push({ d: circle(anchor, 2.5 * k), fill: colors.prop });
    } else if (p.kind === 'ball') {
      out.push({ d: circle(T(ballCenter(S, p.r)), p.r * k), fill: colors.prop });
    } else if (p.kind === 'plate') {
      const c = mul(add(S.legN.ankle, S.legN.toe), 0.5);
      const dir = sub(S.legN.ankle, S.hip);
      const l = len(dir) || 1;
      const n: Pt = [-dir[1] / l, dir[0] / l];
      const off = mul([dir[0] / l, dir[1] / l], 6);
      const a = add(add(c, off), mul(n, 26));
      const b2 = add(add(c, off), mul(n, -20));
      out.push({ d: capsule(T(a), T(b2), 3 * k, 3 * k), fill: colors.prop });
    }
  }
  return out;
}

function weights(fig: Figure, S: Skeleton, T: (p: Pt) => Pt, k: number, colors: FigureColors, near: boolean): Shape[] {
  const out: Shape[] = [];
  for (const p of fig.props ?? []) {
    if (p.kind !== 'weight') continue;
    const which = p.hand === 'both' ? (near ? 'N' : 'F') : p.hand;
    if ((which === 'N') !== near) continue;
    const arm = which === 'N' ? S.armN : S.armF;
    const h = T(arm.hand);
    if (p.type === 'db') {
      out.push({ d: capsule([h[0] - 7 * k, h[1]], [h[0] + 7 * k, h[1]], 2.2 * k, 2.2 * k), fill: colors.prop });
      out.push({ d: circle([h[0] - 7 * k, h[1]], 4.5 * k), fill: colors.prop });
      out.push({ d: circle([h[0] + 7 * k, h[1]], 4.5 * k), fill: colors.prop });
    } else if (p.type === 'kb') {
      out.push({ d: circle([h[0], h[1] + 8 * k], 7 * k), fill: colors.prop });
    } else if (p.type === 'disc') {
      out.push({ d: circle([h[0], h[1]], 10 * k), fill: colors.prop });
    } else {
      out.push({ d: capsule([h[0] - 24 * k, h[1]], [h[0] + 24 * k, h[1]], 2 * k, 2 * k), fill: colors.prop });
    }
  }
  return out;
}

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const f = (v: number) => v.toFixed(1);
  if (r <= 0) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
  return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(r)}v${f(h - r)}h${f(-w)}v${f(-(h - r))}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(-r)}Z`;
}

function bodyShapes(fig: Figure, S: Skeleton, T: (p: Pt) => Pt, k: number, colors: FigureColors): Shape[] {
  const has = (m: Hot) => fig.hot.includes(m);
  const out: Shape[] = [];
  const fill = (hot: boolean, far: boolean) => (far ? (hot ? colors.hotFar : colors.far) : hot ? colors.hot : colors.body);
  const seg = (p: Pt, q: Pt, r1: number, r2: number, hot: boolean, far: boolean) => out.push({ d: capsule(T(p), T(q), r1 * k, r2 * k), fill: fill(hot, far) });
  const back: Pt = [-2.5, 0];
  const drawArm = (a: Arm, far: boolean) => {
    const o = far ? (p: Pt) => add(p, back) : (p: Pt) => p;
    seg(o(S.sh), o(a.elbow), R.ua[0], R.ua[1], has('bras') || has('epaules'), far);
    seg(o(a.elbow), o(a.hand), R.fa[0], R.fa[1], false, far);
  };
  const drawLeg = (g: Leg, far: boolean) => {
    const o = far ? (p: Pt) => add(p, back) : (p: Pt) => p;
    seg(o(S.hip), o(g.knee), R.th[0], R.th[1], has('cuisses'), far);
    seg(o(g.knee), o(g.ankle), R.sh[0], R.sh[1], has('mollets'), far);
    const heel = add(g.ankle, mul(sub(g.ankle, g.toe), 0.28));
    seg(o(heel), o(g.toe), R.foot, R.foot * 0.8, false, far);
  };
  drawArm(S.armF, true);
  out.push(...weights(fig, S, T, k, colors, false));
  drawLeg(S.legF, true);
  seg(S.hip, S.sh, R.hip, R.chest, has('tronc'), false);
  if (has('fessiers')) out.push({ d: circle(T(S.hip), (R.hip + 0.5) * k), fill: colors.hot });
  out.push({ d: circle(T(S.headC), L.head * k), fill: colors.body });
  drawLeg(S.legN, false);
  drawArm(S.armN, false);
  out.push(...weights(fig, S, T, k, colors, true));
  return out;
}

export interface Frame {
  shapes: Shape[];
  ground?: { x: number; y: number; w: number };
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function posed(fig: Figure, t: number): Pose {
  const pose = mixPose(fig.A, fig.B, fig.still ? t * 0.15 : t);
  if (!fig.jump) return pose;
  const j = Math.sin(Math.PI * t) * fig.jump;
  const lift = (l: LimbSpec): LimbSpec => (l.ik ? { ...l, ik: [l.ik[0], l.ik[1] + j], toe: undefined } : l);
  return { ...pose, hip: [pose.hip[0], pose.hip[1] + j], legN: lift(pose.legN), legF: lift(pose.legF) };
}

function figureBounds(fig: Figure): Box {
  let x0 = 1e9;
  let x1 = -1e9;
  let y0 = fig.noGround ? 1e9 : 0;
  let y1 = -1e9;
  const take = (p: Pt) => {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  };
  for (const P of [fig.A, fig.B, posed(fig, 0.5), posed(fig, 0.25), posed(fig, 0.75)]) {
    const S = skeleton(P);
    for (const p of [S.hip, S.sh, S.legN.knee, S.legN.ankle, S.legN.toe, S.legF.knee, S.legF.toe, S.armN.elbow, S.armN.hand, S.armF.hand]) take(p);
    take([S.headC[0], S.headC[1] + L.head]);
    take([S.headC[0] - L.head, S.headC[1]]);
    take([S.headC[0] + L.head, S.headC[1]]);
    for (const p of fig.props ?? []) {
      if (p.kind !== 'ball') continue;
      const c = ballCenter(S, p.r);
      take([c[0] - p.r, c[1] - p.r]);
      take([c[0] + p.r, c[1] + p.r]);
    }
  }
  for (const p of fig.props ?? []) {
    if (p.kind === 'box') {
      take([p.x, p.h]);
      take([p.x + p.w, 0]);
    } else if (p.kind === 'bar') {
      take([p.x - 22, p.y + 4]);
      take([p.x + 22, p.y]);
    } else if (p.kind === 'band') take(p.anchor);
    else if (p.kind === 'wall') take([p.x - 4, 0]);
  }
  return { x0: x0 - 12, x1: x1 + 12, y0: fig.noGround ? y0 - 12 : 0, y1: y1 + 10 };
}

/** Position dans le mouvement (0 = départ, 1 = arrivée) au temps sec */
export function phaseAt(fig: Figure, sec: number): number {
  const [d, h1, u, h2] = fig.tempo;
  const tot = d + h1 + u + h2 || 1;
  let s = sec % tot;
  if (fig.loop) return s / tot;
  const ease = (x: number) => x * x * (3 - 2 * x);
  if (s < d) return ease(s / d);
  s -= d;
  if (s < h1) return 1;
  s -= h1;
  if (s < u) return 1 - ease(s / u);
  return 0;
}

/** Dessine le mannequin dans un cadre w × h, à la position t (0 = départ, 1 = arrivée) */
export function drawFigure(fig: Figure, t: number, w: number, h: number, colors: FigureColors): Frame {
  const b = figureBounds(fig);
  const pad = Math.max(6, w * 0.04);
  const groundGap = fig.noGround ? 0 : 10;
  const kw = (w - 2 * pad) / (b.x1 - b.x0);
  const kh = (h - pad - groundGap) / (b.y1 - b.y0);
  // Même échelle pour tous les exos quand c'est possible : un exo au sol n'est pas dessiné plus gros qu'un exo debout
  const kmax = (h - pad - groundGap) / 125;
  const k = Math.min(kw, kh, kmax);
  const gy = fig.noGround ? h - pad / 2 + b.y0 * k : h - groundGap;
  const ox = (w - (b.x1 - b.x0) * k) / 2 - b.x0 * k;
  const T = (p: Pt): Pt => [ox + p[0] * k, gy - p[1] * k];
  const pose = posed(fig, t);
  const S = skeleton(pose);
  const shapes = [...propsBehind(fig, S, T, k, colors), ...bodyShapes(fig, S, T, k, colors)];
  return { shapes, ground: fig.noGround ? undefined : { x: pad, y: gy, w: w - 2 * pad } };
}

export function blend(hex: string, bg: string, a: number): string {
  const p = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const c = p(hex);
  const g = p(bg);
  return '#' + c.map((v, i) => Math.round(v * a + g[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
}
