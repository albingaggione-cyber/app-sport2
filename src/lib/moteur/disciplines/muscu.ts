import { estimateMin } from '../../renfo/plan';
import { RENFO_TEMPLATES } from '../../renfo/templates';
import { Content, Recipe, round } from '../recette';

// ---------- Renfo : séances types de l'app, sans matériel ----------

/** Charges de salle, trois répétitions en réserve : assez pour progresser, peu de courbatures le lendemain */
const heavy = (ex: string, reps: string, restSec: number, load = 'charge qui te laisse 3 répétitions en réserve') => ({ ex, reps, restSec, rpe: 6, load });
const GYM: Record<'jambes' | 'haut', { title: string; items: ReturnType<typeof heavy>[] }> = {
  jambes: { title: 'Muscu salle, jambes et dos', items: [heavy('presse', '10', 60), heavy('tirage_vertical', '10', 60), heavy('hip_thrust', '12', 45), heavy('mollets', '12', 0, 'un haltère si 15 répétitions sont faciles')] },
  haut: { title: 'Muscu salle, corps entier', items: [heavy('squat_goblet', '10', 60, 'un haltère qui te laisse 3 répétitions en réserve'), heavy('rowing_haltere', '10', 60), heavy('sdt_roumain', '10', 60), heavy('developpe_epaules', '10', 0)] },
};

export function strength({ min, week, swims = true, second, gym, newToStrength }: Recipe): Content {
  if (gym && min >= 20) {
    const { title, items } = GYM[second ? 'haut' : 'jambes'];
    const rounds = newToStrength ? 2 : 3;
    const warm = { name: 'Échauffement', rounds: 1, restRoundSec: 60, items: [{ ex: 'balances_jambe', reps: '10', restSec: 10, rpe: 3 }, { ex: 'moulinets_bras', sec: 30, restSec: 10, rpe: 3 }, { ex: 'squat', reps: '12', restSec: 0, rpe: 3 }] };
    const core = { name: 'Gainage', rounds: 2, restRoundSec: 45, items: second ? [{ ex: 'dead_bug', reps: '10', restSec: 15, rpe: 5 }, { ex: 'bird_dog', reps: '10', restSec: 0, rpe: 5 }] : [{ ex: 'planche', sec: 30, restSec: 20, rpe: 6 }, { ex: 'planche_laterale', sec: 20, restSec: 0, rpe: 6 }] };
    const plan = { place: 'salle' as const, blocks: [warm, { name: 'Force', rounds, restRoundSec: 90, items }, core] };
    return { sport: 'strength', title, description: `Technique d'abord : à la fin de chaque série, tu dois sentir qu'il te restait 3 répétitions propres.${newToStrength ? ' Deux tours cette semaine, trois la prochaine : ça évite de marcher en crabe deux jours.' : ''}`, durationMin: round(estimateMin(plan), 5) + 5, intensity: 'moderate', renfo: plan };
  }
  const id = min < 20 ? 'gainage-express' : !!(week % 2) === !!second ? 'prevention-course' : swims ? 'haut-nageur' : 'jambes-gainage';
  const t = RENFO_TEMPLATES.find((x) => x.id === id)!;
  return { sport: 'strength', title: t.title, description: t.summary, durationMin: t.durationMin, intensity: id === 'gainage-express' ? 'easy' : 'moderate', renfo: t.plan };
}
