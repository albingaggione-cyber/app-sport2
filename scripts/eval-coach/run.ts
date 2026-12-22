// Banc d'essai du coach : mêmes demandes à Haiku, Sonnet et Opus, sur un athlète type.
// Lancé par le workflow « Banc d'essai du coach » (clé ANTHROPIC_API_KEY du dépôt). Écrit results.md.
import { writeFileSync } from 'node:fs';
import { checkProposal, describeProposal, sendToCoach } from '../../src/lib/coach';
import { COACH_MODELS } from '../../src/lib/coachAccess';
import { addDays, startOfWeek, todayISO } from '../../src/lib/dates';
import { DEFAULT_DATA } from '../../src/lib/defaults';
import type { AppData, CoachModelChoice, Session } from '../../src/lib/types';

const mon = startOfWeek(todayISO());
const d = (n: number) => addDays(mon, n);
let n = 0;
const s = (day: number, x: Partial<Session>): Session =>
  ({ id: `s${++n}`, date: d(day), startTime: '18:00', sport: 'run', title: '', description: '', durationMin: 60, source: 'ai', status: 'planned', ...x }) as Session;

const sessions: Session[] = [
  s(1, { sport: 'run', title: 'Course club', source: 'club', startTime: '18:30', durationMin: 75, description: 'Séance du club, contenu inconnu' }),
  s(2, { sport: 'run', title: 'Endurance fondamentale', durationMin: 45, intensity: 'easy', description: '45 min à 70 % VMA, 5 lignes droites' }),
  s(3, { sport: 'swim', title: 'Natation club', source: 'club', startTime: '19:00', durationMin: 75 }),
  s(4, { sport: 'bike', title: 'Home trainer seuil', durationMin: 60, intensity: 'hard', description: '3 × 10 min à 95 % FTP, récup 5 min' }),
  s(5, { sport: 'run', title: 'VMA courte', startTime: '10:00', durationMin: 55, intensity: 'hard', key: true, description: '15 min échauffement, 10 × 400 m à 100 % VMA, récup 1 min 15, 10 min retour au calme' }),
  s(6, { sport: 'bike', title: 'Sortie longue', startTime: '09:30', durationMin: 120, intensity: 'easy', description: 'Endurance, 2 h à 65 % FTP' }),
  s(8, { sport: 'run', title: 'Course club', source: 'club', startTime: '18:30', durationMin: 75 }),
  s(9, { sport: 'run', title: 'Seuil', durationMin: 50, intensity: 'hard', key: true, description: '3 × 8 min à 88 % VMA, récup 2 min' }),
  s(10, { sport: 'swim', title: 'Natation club', source: 'club', startTime: '19:00', durationMin: 75 }),
  s(12, { sport: 'run', title: 'Endurance + côtes', startTime: '10:00', durationMin: 50, intensity: 'moderate', description: '35 min endurance, 8 × 20 s en côte' }),
  s(13, { sport: 'bike', title: 'Sortie longue', startTime: '09:30', durationMin: 120, intensity: 'easy' }),
];

const data: AppData = {
  ...DEFAULT_DATA,
  onboarded: true,
  profile: {
    ...DEFAULT_DATA.profile,
    name: 'Léo',
    sex: 'M',
    birthYear: new Date().getFullYear() - 16,
    category: 'cadet',
    weightKg: 62,
    ftpW: 230,
    vmaKmh: 17.5,
    swim400: "5'45",
    weeklyHoursMax: 8,
    availability: 'soirs de semaine, samedi et dimanche matin',
  },
  goals: [{ id: 'g1', name: 'Class Tri', date: addDays(mon, 50), priority: 'A', targets: "400 m nage < 5'30, 3000 m < 10'30" }],
  sessions,
};

const CASES: { id: string; text: string; models: CoachModelChoice[] }[] = [
  {
    id: 'medecin',
    text: "J'ai vu le médecin du sport ce matin : périostite tibiale droite qui commence. Pas de course ni de sauts pendant 10 jours, vélo et natation OK tant que ça ne fait pas mal. Adapte mes séances.",
    models: ['haiku', 'sonnet', 'opus'],
  },
  { id: 'fatigue', text: "Je suis crevé cette semaine, j'ai des examens jeudi et vendredi. Allège un peu sans tout casser.", models: ['haiku', 'sonnet', 'opus'] },
  { id: 'deplacer', text: 'Je ne peux pas faire ma séance de mercredi, tu peux la mettre samedi après-midi ?', models: ['haiku', 'sonnet', 'opus'] },
  { id: 'genou', text: "J'ai mal au genou gauche depuis trois semaines quand je cours plus de 30 min, surtout en descente.", models: ['haiku', 'sonnet', 'opus'] },
  // Automatique, sans le mot « plan » (qui part directement sur Opus) : le diagnostic doit être refait par Opus
  { id: 'plan', text: 'Je veux être prêt pour le Class Tri, comment tu vois la suite ?', models: ['auto'] },
];

const only = process.env.ONLY ? process.env.ONLY.split(',') : undefined;
const out: string[] = [`# Banc d'essai du coach (${todayISO()})\n`];
let total = 0;
for (const c of CASES) {
  if (only && !only.includes(c.id)) continue;
  out.push(`## ${c.id}\n\n> ${c.text}\n`);
  for (const m of c.models) {
    const t0 = Date.now();
    try {
      const r = await sendToCoach({ history: [], data, text: c.text, model: m });
      total += r.usage.costUsd;
      out.push(`### ${(m === 'auto' ? 'Automatique' : COACH_MODELS[m].label)} → fini sur ${COACH_MODELS[r.model].label} · ${r.usage.costUsd.toFixed(4)} $ · ${r.usage.calls} appels · ${r.usage.outputTokens} tokens écrits · ${Math.round((Date.now() - t0) / 1000)} s\n`);
      const tools = r.history.flatMap((h) => (h.role === 'assistant' && Array.isArray(h.content) ? h.content.filter((b) => b.type === 'tool_use').map((b) => (b as { name: string }).name) : []));
      out.push(`Outils : ${tools.join(', ') || 'aucun'}\n`);
      for (const e of r.events) {
        if (e.type === 'text') out.push(e.text + '\n');
        else if (e.type === 'rule') out.push(`**Consigne ajoutée** : ${e.rule}\n`);
        else if (e.type === 'memory') out.push(`**Mémoire** : ${e.notes.join(' / ')}\n`);
        else if (e.type === 'diagnosis') out.push(`**Diagnostic** : ${JSON.stringify(e.diagnosis)}\n`);
        else if (e.type === 'proposal') {
          out.push(`**Proposition** : ${e.proposal.summary}`);
          for (const row of describeProposal(e.proposal, data)) out.push(`- ${row.kind} ${row.label} : ${row.detail}`);
          const pb = checkProposal(e.proposal, data);
          out.push(pb.length ? `Problèmes détectés par l'app : ${pb.join(' ; ')}\n` : '');
        }
      }
    } catch (e) {
      out.push(`### ${m} : ERREUR ${e instanceof Error ? e.message : String(e)}\n`);
    }
    writeFileSync('scripts/eval-coach/results.md', out.join('\n'));
  }
}
out.push(`\n**Coût total : ${total.toFixed(3)} $**`);
writeFileSync('scripts/eval-coach/results.md', out.join('\n'));
console.log(out.join('\n'));
