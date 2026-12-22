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

const base: AppData = {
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

// Licenciée adulte, loin des meilleures lignes : place du club, séances en plus, séances manquées (demandes d'Albin du 22/12)
const nat = (day: number, startTime: string, title: string, mine?: boolean) => ({ date: d(day), startTime, durationMin: 90, sport: 'swim' as const, title, ...(mine ? { mine } : {}) });
const week = (w: number) => [
  nat(w, '12:00', 'Natation 12h/13h30'),
  nat(w, '20:00', 'Natation 20h/22h'),
  nat(w + 2, '06:30', 'Natation 6h30/7h45', true),
  nat(w + 2, '20:30', 'Natation 20h30/22h'),
  nat(w + 4, '06:30', 'Natation 6h30/7h45', true),
  nat(w + 5, '08:00', 'Natation 8h/10h', true),
];
const swim = (day: number, x: Partial<Session>) => s(day, { sport: 'swim', source: 'club', startTime: '06:30', title: 'Natation 6h30/7h45', durationMin: 75, ...x });
const HARD = '3600m\nEch : 200 au choix // 300 dos/crawl // 4x100 4 nages r15"\nCorps : 3 x (6x100 D1\'30 vite + 200 souple)\n400 pull-buoy\nRac : 100 souple';
const club: AppData = {
  ...DEFAULT_DATA,
  onboarded: true,
  profile: { ...DEFAULT_DATA.profile, name: 'Claire', sex: 'F', birthYear: new Date().getFullYear() - 37, category: 'Moins de 3 ans de pratique', weightKg: 61, vmaKmh: 13, swim400: '8:20', weeklyHoursMax: 9, availability: 'lundi et mardi 13h-15h, mercredi et vendredi avant 8h, samedi matin, dimanche matin ; pas libre le soir' },
  goals: [{ id: 'g1', name: 'Triathlon M', date: addDays(mon, 160), priority: 'A', targets: 'finir en moins de 3 h' }],
  sessions: [
    swim(-5, { status: 'done', rpe: 6, description: '3300m\nEch : 900m\nCorps : 5x300 pull-buoy/nage complète\n8x50 éducatifs rattrapé r15"\nRac : 100' }),
    swim(-3, { status: 'done', rpe: 8, intensity: 'hard', description: HARD }),
    s(-1, { sport: 'run', title: 'Footing', durationMin: 50, intensity: 'easy', status: 'done', rpe: 4 }),
    swim(9, {}),
    swim(11, {}),
    swim(12, { startTime: '08:00', title: 'Natation 8h/10h', durationMin: 120 }),
    s(8, { sport: 'run', title: 'Course club', source: 'club', startTime: '19:00', durationMin: 75 }),
    s(13, { sport: 'run', title: 'Sortie longue', startTime: '10:00', durationMin: 75, intensity: 'easy' }),
  ],
  clubPlanning: {
    slots: [...week(7), ...week(14)],
    past: [
      { eventId: 'a', date: d(-14), sport: 'swim', title: 'Natation 20h/22h', description: '3400m\nEch : 300 choix // 200 dos // 4x100 éducatifs (manchot, rattrapé)\nCorps : 4x400 (1 plaquettes amplitude, 2 bien nager, 3 tuba, 4 bien nager)\n10x50 D1\'00\nRac : 100' },
      { eventId: 'b', date: d(-5), sport: 'swim', title: 'Natation 6h30/7h45', description: '3300m\nEch : 900m\nCorps : 5x300 pull-buoy/nage complète\n8x50 éducatifs rattrapé r15"\nRac : 100' },
      { eventId: 'c', date: d(-3), sport: 'swim', title: 'Natation 6h30/7h45', description: HARD },
    ],
  },
};

// Le club lève le pied alors que la course approche : le coach doit piocher dans les séances du club avant d'en créer (Albin, 22/12)
const VMA = 'Piste. Ech : 20 min + gammes\nCorps : 2 x (6 x 300 m à 100 % VMA, r 45"), R 3 min\nRac : 10 min';
const TECH = '2800m\nEch : 600 au choix\nCorps : 12x50 éducatifs (rattrapé, manchot) r15" // 4x200 amplitude\nRac : 100';
const VITE = '3200m\nEch : 800\nCorps : 10x100 à allure 400 m r20" // 8x25 vite départ plongé\nRac : 200';
const cap: AppData = {
  ...base,
  profile: { ...base.profile, availability: 'soirs de semaine, samedi et dimanche matin ; bassin public le samedi matin' },
  goals: [{ id: 'g1', name: 'Class Tri', date: addDays(mon, 47), priority: 'A', targets: "400 m nage < 5'30, 3000 m < 10'30" }],
  capClub: [{ id: 1, auteur: 'Camille', texte: "Peu d'intensité jusqu'à fin janvier : technique et foncier", debut: mon, fin: addDays(mon, 40), publie: new Date().toISOString() }],
  sessions: [
    s(-6, { title: 'Course club', source: 'club', startTime: '18:30', durationMin: 75, status: 'done', rpe: 7, intensity: 'hard', description: VMA }),
    s(8, { title: 'Course club', source: 'club', startTime: '18:30', durationMin: 75, description: VMA }),
    swim(10, { startTime: '19:00', title: 'Natation 19h/20h15', description: TECH }),
    s(13, { sport: 'bike', title: 'Sortie longue', startTime: '09:30', durationMin: 120, intensity: 'easy' }),
  ],
  clubPlanning: {
    slots: [
      { ...nat(10, '19:00', 'Natation 19h/20h15', true), durationMin: 75 },
      nat(12, '08:00', 'Natation 8h/9h30'),
      { date: d(8), startTime: '18:30', durationMin: 75, sport: 'run', title: 'Course à pied piste', mine: true },
    ],
    past: [
      { eventId: 'a', date: d(-9), sport: 'swim', title: 'Natation 8h/9h30', description: VITE },
      { eventId: 'b', date: d(-4), sport: 'swim', title: 'Natation 19h/20h15', description: TECH },
      { eventId: 'c', date: d(-2), sport: 'swim', title: 'Natation 8h/9h30', description: VITE },
      { eventId: 'e', date: d(-6), sport: 'run', title: 'Course à pied piste', description: VMA },
    ],
  },
};

const CASES: { id: string; text: string; models: CoachModelChoice[]; data?: AppData }[] = [
  { id: 'club-creneau', data: club, models: ['auto', 'opus'], text: "Le lundi soir je ne pourrai jamais aller à la natation du club. Lundi prochain je suis libre de 13h à 15h et j'ai une piscine à côté du travail. Crée-moi une séance à la place." },
  { id: 'club-cinq', data: club, models: ['auto', 'opus'], text: "La semaine prochaine je voudrais nager 5 fois. J'ai accès à une piscine quand je veux sur mes disponibilités. Complète ce qui manque." },
  { id: 'cap-course', data: cap, models: ['auto', 'opus'], text: "Le club lève le pied jusqu'à fin janvier, mais mon Class Tri est début février. Qu'est-ce qu'il me faut la semaine prochaine pour être prêt ? Complète juste ce qui manque." },
  { id: 'club-solo', data: club, models: ['auto'], text: "J'ai un peu la flemme du club mercredi matin, même si je suis dispo. Fais-moi plutôt une séance de natation toute seule à la même heure." },
  { id: 'club-vide', data: { ...club, clubPlanning: undefined, sessions: club.sessions.filter((x) => x.source !== 'club') }, models: ['auto'], text: "Je ne peux aller à aucun créneau de natation du club, c'est toujours le soir. Je suis libre mardi de 13h à 15h avec une piscine à côté. Tu me fais une séance ?" },
  { id: 'manquees', models: ['auto'], text: "J'ai raté trois séances cette semaine à cause du boulot, je m'en veux. Je fais comment pour rattraper ?" },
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
      const data = c.data ?? base;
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
