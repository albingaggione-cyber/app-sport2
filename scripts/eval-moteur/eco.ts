// Essaie le mode Éco sans clé API : écrit ce que la petite IA recevrait, puis rejoue ses réponses dans l'app.
//   node eco.js ecrire <dossier> <lot>   consignes.md, puis un fichier par cas (rien pour un cas parti au grand coach sans appel)
//   node eco.js lire <dossier> <lot> [cas,cas…]   lit reponses/<cas>.json et affiche ce que l'athlète verrait
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describeProposal } from '../../src/lib/coach';
import { saveApiKey } from '../../src/lib/coachAccess';
import { liveText } from '../../src/lib/liveText';
import { askEngine } from '../../src/lib/moteur/palier';
import { BLOCKING } from '../../src/lib/moteur/regles';
import { splitLabel } from '../../src/lib/season';
import { athletes } from './athletes';
import { CAS } from './cas';

type Corps = { model: string; system: string; tools?: object[]; messages: { content: { text: string }[] }[]; output_config: { format: { schema: object } } };
const [, , mode, dir, lot, only] = process.argv;

(async () => {
  await saveApiKey('sk-ant-essai');
  mkdirSync(`${dir}/${lot}`, { recursive: true });
  mkdirSync(`${dir}/reponses`, { recursive: true });
  for (const c of CAS.filter((x) => x.lot === lot && (!only || only.split(',').includes(x.id)))) {
    const data = c.data ? c.data(athletes[c.qui]) : athletes[c.qui];
    const file = `${dir}/reponses/${c.id}.json`;
    if (mode === 'lire' && !existsSync(file)) continue;
    const calls: Corps[] = [];
    globalThis.fetch = (async (_: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)) as Corps);
      // Étapes d'un plan de saison : chaque consigne part dans etapes/<cas>.<étape>.md, sa réponse est attendue dans reponses/<cas>.<étape>.json
      const last = calls[calls.length - 1];
      const step = last.tools ? 'recherche' : /^Un programme a préparé/.test(last.system) ? 'choix' : /^Un programme vient/.test(last.system) ? 'plan' : '';
      if (step) {
        mkdirSync(`${dir}/etapes`, { recursive: true });
        writeFileSync(`${dir}/etapes/${step}.consignes.md`, `${last.system}\n\n# Format de la réponse (JSON, tous les champs)\n${JSON.stringify(last.output_config.format.schema)}\n`);
        writeFileSync(`${dir}/etapes/${c.id}.${step}.md`, String(last.messages[0].content[0].text ?? last.messages[0].content));
        const answer = `${dir}/reponses/${c.id}.${step}.json`;
        if (mode === 'ecrire' || !existsSync(answer)) return new Response('{}', { status: 400 });
        const text = readFileSync(answer, 'utf8');
        const pages = step === 'recherche' ? [{ type: 'web_search_tool_result', tool_use_id: 's', content: [{ type: 'web_search_result', url: JSON.parse(text).source, title: '', encrypted_content: '' }] }] : [];
        return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [...pages, { type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } }), { headers: { 'content-type': 'application/json' } });
      }
      // Commande refusée : la petite IA se reprend. Sa consigne part dans relance/<cas>.md, sa réponse est attendue dans reponses/<cas>.2.json
      const again = calls.length === 2 && calls[1].system === calls[0].system;
      if (again) {
        mkdirSync(`${dir}/relance`, { recursive: true });
        writeFileSync(`${dir}/relance/${c.id}.md`, calls[1].messages[0].content[0].text);
      }
      const reply = again ? file.replace(/json$/, '2.json') : file;
      // Les autres appels échouent : le code garde sa version
      if (mode === 'ecrire' || (calls.length > 1 && !again) || !existsSync(reply)) return new Response('{}', { status: 400 });
      return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: readFileSync(reply, 'utf8') }], stop_reason: 'end_turn', usage: { input_tokens: 0, output_tokens: 0 } }), { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const r = await askEngine({ text: c.texte, data });
    if (mode === 'ecrire') {
      if (!calls.length) {
        console.log(`${c.id} : grand coach, sans appel${r.events.length ? ', message d’urgence affiché' : ''}`);
        continue;
      }
      writeFileSync(`${dir}/consignes.md`, `${calls[0].system}\n\n# Format de la réponse (JSON, tous les champs)\n${JSON.stringify(calls[0].output_config.format.schema)}\n`);
      writeFileSync(`${dir}/${lot}/${c.id}.md`, calls[0].messages[0].content[0].text);
      continue;
    }
    const x = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const filled = Object.entries(x).filter(([k, v]) => k !== 'creneaux' && !(v === '' || v === 0 || v === false || v === 'aucune' || (Array.isArray(v) && !v.length) || (k === 'mesures' && JSON.stringify(v).replace(/[^1-9]/g, '').length <= 2)));
    console.log(`\n=== ${c.id} (${c.qui}) : ${c.texte}\n  commande ${JSON.stringify(Object.fromEntries(filled))}`);
    if (calls[1] && calls[1].system === calls[0].system) console.log(`  ↻ ${calls[1].messages[0].content[0].text.split("Le programme l'a refusée : ")[1].split('. Corrige')[0]}${existsSync(file.replace(/json$/, '2.json')) ? '' : ' (réponse à écrire)'}`);
    const later = calls.slice(1).find((x) => x.system !== calls[0].system && !x.tools && !/^Un programme vient/.test(x.system));
    const next = later ? (later.model.includes('sonnet') ? 'IA moyenne' : `carrefour : ${later.messages[0].content[0].text.split('Versions :\n')[1]}`) : '';
    if (next) console.log(`  → ${next}`);
    if (!r.done) console.log(next === 'IA moyenne' ? '' : '  → GRAND COACH');
    if (r.check) console.log('  ? question sur la gêne avant la carte');
    if (r.health) console.log('  → SANTÉ');
    for (const e of r.events) {
      if (e.type === 'text') console.log(`  > ${liveText(e.text, data).replace(/\n+/g, '\n  > ')}`);
      if (e.type === 'proposal') for (const row of describeProposal(e.proposal, data)) console.log(`  * ${JSON.stringify(row)}`);
      if (e.type === 'proposal' && e.proposal.season) for (const b of e.proposal.season.blocks) console.log(`  | ${b.start.slice(5)} → ${b.end.slice(5)} ${b.phase} ${b.hours} h ${(b.split ?? []).map(splitLabel).join(', ')}`);
    }
    for (const p of r.plan?.problems.filter((y) => y.weight >= BLOCKING) ?? []) console.log(`  ✗ ${p.text}`);
  }
})();
