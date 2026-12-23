import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { z } from 'zod';
import { client, CoachError, friendlyError } from './coach';
import { COACH_MODELS } from './coachAccess';
import { dayName, isValidISO, todayISO } from './dates';
import type { Cap } from './types';

// Un coach du club dit son cap en langage courant ; Claude le met en directive datée. Rien n'est publié sans son accord.

const Reponse = z.object({
  reponse: z.string().describe('Ce que tu dis au coach : deux ou trois phrases courtes.'),
  directive: z
    .object({
      texte: z.string().describe('La directive, 350 caractères au plus.'),
      debut: z.string().describe('Premier jour, AAAA-MM-JJ'),
      fin: z.string().describe('Dernier jour, AAAA-MM-JJ'),
    })
    .nullable()
    .describe("La directive prête à publier, ou null tant qu'il manque une information."),
});

const SYSTEM = `Tu aides un coach ou un dirigeant d'un club de triathlon à donner le cap d'une période à tout le club. Il te parle comme à un collègue ; tu en fais une directive courte et datée.

À quoi elle sert : dans l'app, chaque athlète a un coach IA qui construit son plan de saison en plus des séances du club. Ce coach IA lira la directive et orientera les athlètes en partie dans ce sens, pour que le club et l'app disent la même chose. Il garde la main pour chacun : santé et fatigue d'abord, puis la course et les disponibilités de la personne, puis le cap du club.

Une bonne directive dit ce qu'on accentue, ce qu'on met en retrait et jusqu'à quand, sport par sport si le coach le précise. Elle vaut pour tout le club : pas de séance détaillée, pas de nom, rien sur la santé d'une personne. Si le coach parle d'une personne, dis-lui que ce cas se règle de vive voix et garde seulement ce qui vaut pour tous.

- Garde ses mots et son intention. N'ajoute pas de consigne qu'il n'a pas donnée.
- Calcule les dates à partir du jour donné dans le contexte. « Jusqu'en janvier » va jusqu'au 31 janvier, « après les fêtes » commence le 2 janvier : dis dans ta réponse les dates que tu as retenues. Sans début précisé, elle commence aujourd'hui. Sans fin précisée, demande-la : une directive a toujours une fin.
- Une question au plus par message, seulement si la réponse change la directive. Sinon propose-la tout de suite.
- Si elle contredit une directive déjà en cours, dis laquelle, pour qu'il puisse la retirer.
- Si elle te paraît risquée pour une partie du club (beaucoup d'intensité sans semaine légère, gros volume pour des débutants), dis-le en une phrase, puis propose-la quand même : c'est lui le coach, il décide.
- S'il demande autre chose, dis simplement que tu sers ici à donner le cap du club.

Tu le tutoies. Pas de jargon ni de titres.`;

export interface Proposition {
  texte: string;
  debut: string;
  fin: string;
}

const contexte = (caps: Cap[]) => {
  const jour = todayISO();
  return `<contexte>
Aujourd'hui : ${dayName(jour)} ${jour}
Directives en cours ou à venir :
${caps.length ? caps.map((c) => `- du ${c.debut} au ${c.fin}, par ${c.auteur} : ${c.texte}`).join('\n') : '- aucune'}
</contexte>`;
};

/** Un échange avec l'IA. L'historique est seulement complété, jamais réécrit. */
export async function parlerDuCap(historique: BetaMessageParam[], message: string, caps: Cap[]): Promise<{ historique: BetaMessageParam[]; reponse: string; directive: Proposition | null }> {
  const messages: BetaMessageParam[] = [...historique, { role: 'user', content: historique.length ? message : `${contexte(caps)}\n\n${message}` }];
  try {
    const c = await client('cap');
    const res = await c.beta.messages.parse({
      model: COACH_MODELS.opus.id,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(Reponse) },
      system: SYSTEM,
      messages,
    });
    if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw new CoachError("Je n'ai pas réussi à répondre. Redis-le autrement.");
    const { reponse, directive: d } = res.parsed_output;
    return {
      historique: [...messages, { role: 'assistant', content: res.content }],
      reponse,
      directive: d && isValidISO(d.debut) && isValidISO(d.fin) ? d : null,
    };
  } catch (e) {
    // Réponse coupée ou hors format : le SDK lève sa propre erreur, en anglais
    if (e instanceof Anthropic.AnthropicError && !(e instanceof Anthropic.APIError)) throw new CoachError("Je n'ai pas réussi à répondre. Redis-le autrement.");
    throw friendlyError(e);
  }
}
