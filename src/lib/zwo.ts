import { Session, WorkoutStep } from './types';

// Fichier .zwo : le format d'entraînement accepté par le Workout Builder de MyWhoosh
// (workout.mywhoosh.com → importer → « Export to MyWhoosh »).

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const p = (pct: number) => (Math.max(0, pct) / 100).toFixed(3);

function stepXml(st: WorkoutStep, i: number, n: number): string {
  const dur = Math.max(1, Math.round(st.min * 60));
  const cad = st.cadence ? ` Cadence="${Math.round(st.cadence)}"` : '';
  let tag = 'SteadyState';
  let attrs = `Duration="${dur}" Power="${p(st.pct)}"${cad}`;
  if (st.pctEnd !== undefined && st.pctEnd !== st.pct) {
    tag = i === 0 && st.pctEnd > st.pct ? 'Warmup' : i === n - 1 && st.pctEnd < st.pct ? 'Cooldown' : 'Ramp';
    attrs = `Duration="${dur}" PowerLow="${p(st.pct)}" PowerHigh="${p(st.pctEnd)}"${cad}`;
  }
  if (!st.label) return `    <${tag} ${attrs} />`;
  return `    <${tag} ${attrs}>\n      <textevent timeoffset="0" message="${esc(st.label)}" />\n    </${tag}>`;
}

export function toZwo(s: Session): string {
  const steps = s.steps ?? [];
  return `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <author>Coach Tri</author>
  <name>${esc(s.title || 'Séance vélo')}</name>
  <description>${esc(s.description || '')}</description>
  <sportType>bike</sportType>
  <tags/>
  <workout>
${steps.map((st, i) => stepXml(st, i, steps.length)).join('\n')}
  </workout>
</workout_file>
`;
}

export function zwoFileName(s: Session): string {
  const base = `${s.date}-${s.title || 'velo'}`
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${base || 'seance-velo'}.zwo`;
}

export function stepsMinutes(steps: WorkoutStep[]): number {
  return Math.round(steps.reduce((t, s) => t + s.min, 0));
}
