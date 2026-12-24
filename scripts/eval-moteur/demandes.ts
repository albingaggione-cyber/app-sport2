// Écrit ce que l'app enverrait à Claude pour chaque cas (aucun appel) : consignes du coach et outils (coach.md),
// puis un fichier par cas avec le contexte de l'app, le message et le planning du club. node demandes.js <dossier>
import { mkdirSync, writeFileSync } from 'node:fs';
import { clubPlanningText } from '../../src/lib/clubCoaching';
import { sendToCoach } from '../../src/lib/coach';
import { saveApiKey } from '../../src/lib/coachAccess';
import { athletes } from './athletes';
import { CAS } from './cas';

type Demande = { system: { text: string }[]; tools: { name: string; description: string; input_schema: object }[]; messages: { content: { text: string }[] }[] };

(async () => {
  const dir = process.argv[2];
  for (const lot of new Set(CAS.map((c) => c.lot))) mkdirSync(`${dir}/${lot}`, { recursive: true });
  await saveApiKey('sk-ant-essai');
  let recue!: Demande;
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    recue = JSON.parse(String(init.body)) as Demande;
    return new Response('{}', { status: 400 });
  }) as typeof fetch;
  for (const c of CAS) {
    const data = c.data ? c.data(athletes[c.qui]) : athletes[c.qui];
    await sendToCoach({ history: [], data, text: c.texte }).catch(() => {});
    writeFileSync(`${dir}/${c.lot}/${c.id}.md`, `${recue.messages[0].content.map((x) => x.text).join('\n\n')}\n\n<reponse_de_get_club_planning>\n${clubPlanningText(data)}\n</reponse_de_get_club_planning>\n`);
  }
  writeFileSync(`${dir}/coach.md`, `${recue.system.map((x) => x.text).join('\n')}\n\n# Outils\n${recue.tools.map((t) => `## ${t.name}\n${t.description}\n${JSON.stringify(t.input_schema)}`).join('\n\n')}\n`);
})();
