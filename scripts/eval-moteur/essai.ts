// Passe les demandes dans le moteur, sans IA, et affiche le résultat : node essai.js [cas,cas…]
import { checkProposal } from '../../src/lib/coach';
import { dayName, formatDuration } from '../../src/lib/dates';
import { liveText } from '../../src/lib/liveText';
import { BLOCKING, hardness } from '../../src/lib/moteur/regles';
import { planSeason } from '../../src/lib/moteur/saison';
import { planWeeks } from '../../src/lib/moteur/semaine';
import { splitLabel } from '../../src/lib/season';
import { athletes, d } from './athletes';
import { CAS } from './cas';
import { COMMANDES } from './commandes';

const only = process.argv[2]?.split(',');
for (const c of CAS) {
  const cmd = COMMANDES[c.id];
  if (!cmd || (only && !only.includes(c.id))) continue;
  const data = c.data ? c.data(athletes[c.qui]) : athletes[c.qui];
  console.log(`\n=== ${c.id} (${c.qui}) : ${c.texte}`);
  if (cmd.semaines) {
    const r = planWeeks(data, cmd.semaines);
    console.log(r.proposal.summary);
    for (const s of r.week) console.log(`  ${s.date.slice(5)} ${dayName(s.date).slice(0, 3)} ${s.startTime} ${s.source === 'ai' ? '     ' : s.source === 'club' ? 'CLUB ' : 'perso'} ${s.sport.padEnd(8)} ${s.title}, ${formatDuration(s.durationMin)}, ${hardness(s)}${s.key ? ', clé' : ''}${s.date < d(1) ? ' (faite)' : ''}`);
    for (const x of r.reasons) console.log(`  · ${x.name} : ${x.why.join(' ; ')}`);
    for (const x of r.notes) console.log(`  ! ${x}`);
    for (const x of r.problems) console.log(`  ${x.weight >= BLOCKING ? '✗' : '?'} ${x.text}`);
    const { add, update, remove } = r.proposal;
    if (process.argv[3]) for (const x of [...add, ...update]) console.log(`    [${x.title ?? ''}] ${liveText(x.description, data).replace(/\n/g, ' / ')}`);
    const bad = add.length + update.length + remove.length ? checkProposal(r.proposal, data) : ['rien ne change'];
    if (bad.length) console.log('  REFUS', bad);
  }
  if (cmd.saison) {
    const { goals, ...o } = cmd.saison;
    const next = goals ? { ...data, goals } : data;
    const r = planSeason(next, o);
    console.log(`${r.season.status} | ${liveText(r.season.summary, next)}${r.season.change ? ` | ${r.season.change}` : ''}`);
    for (const b of r.season.blocks) console.log(`  ${b.start.slice(5)} → ${b.end.slice(5)} ${b.phase.padEnd(13)} ${b.hours} h | ${b.title} | ${(b.split ?? []).map(splitLabel).join(', ')}${b.easyWeeks?.length ? ` | légères ${b.easyWeeks.map((x) => x.slice(5)).join(' ')}` : ''}`);
    if (process.argv[3]) for (const b of r.season.blocks) console.log(`    [${b.start.slice(5)}] ${liveText(b.focus, next)} | ${liveText(b.why ?? '', next)}`);
    for (const x of r.notes) console.log(`  ! ${x}`);
    const bad = [...r.delicate, ...checkProposal({ summary: 'x', add: [], update: [], remove: [], goals: [], season: r.season }, next)];
    if (bad.length) console.log('  REFUS', bad);
  }
}
