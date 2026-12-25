import { formatShort } from './dates';
import { TREND_NIGHTS, type Forme } from './forme';
import type { HistoryInfo } from './formeState';

// Textes des fiches d'explication de l'onglet Forme : ce que c'est, pour toi aujourd'hui,
// comment c'est calculé, quand s'y fier, repères.

export type InfoKey = 'condition' | 'fatigue' | 'fraicheur' | 'recup' | 'charge' | 'volume' | 'regularite' | 'valide';

export interface InfoSheetContent {
  title: string;
  /** Lecture du jour, en une ou deux phrases */
  now?: string;
  sections: { title: string; text: string }[];
}

export interface InfoContext {
  forme: Forme | null;
  history: HistoryInfo;
  weekLoad?: { load: number; hours: number };
  regularity?: { done: number; total: number };
}

const fr = (n: number) => String(n).replace('.', ',');
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fr(Math.abs(n))}`;

function reliability(h: HistoryInfo): string {
  if (!h.since) return "Aucune activité reçue pour l'instant.";
  if (h.reliable) return `Tu as ${h.weeks} semaines d'activités : c'est assez pour juger.${h.weeks < 18 ? ' Le chiffre reste un peu bas les premiers mois, car il part de zéro.' : ''}`;
  return `Tu n'as que ${h.weeks} semaine${h.weeks > 1 ? 's' : ''} d'activités (depuis le ${formatShort(h.since)}) : le chiffre part de zéro et sous-estime ta forme. On pourra juger vers le ${formatShort(h.reliableFrom!)}, après 6 semaines de données.`;
}

/** À la place du verdict, quand on ne peut pas encore juger */
function tooEarly(h: HistoryInfo): string {
  if (h.reliable) return 'Chiffre pas à jour : synchronise ta montre.';
  return `Trop tôt pour juger${h.reliableFrom ? ` : verdict vers le ${formatShort(h.reliableFrom)}, après 6 semaines de données` : ''}.`;
}

export function infoFor(key: InfoKey, ctx: InfoContext): InfoSheetContent {
  const f = ctx.forme;
  const h = ctx.history;
  switch (key) {
    case 'condition':
      return {
        title: 'Condition',
        now: f
          ? `${f.ctl}${f.ctlDelta28 !== undefined ? `, ${signed(f.ctlDelta28)} en 4 semaines` : ''}. ${
              f.pending ? tooEarly(h) : f.ctlDelta28 === undefined ? "Son évolution s'affichera après 10 semaines de données." : f.ctlDelta28 >= 3 ? 'Ta forme de fond progresse.' : f.ctlDelta28 > -3 ? 'Ta forme de fond est stable.' : 'Ta forme de fond baisse : normal en décharge ou en coupure, à surveiller sinon.'
            }`
          : undefined,
        sections: [
          {
            title: "Ce que c'est",
            text: "Ta forme de fond : la quantité d'entraînement que ton corps a absorbée ces dernières semaines. Plus elle est haute, plus tu peux encaisser. On l'appelle aussi CTL (« Fitness » dans Intervals.icu).",
          },
          {
            title: 'Comment c’est calculé',
            text: "Moyenne de ta charge de chaque jour sur environ 6 semaines (42 jours), les jours récents comptant un peu plus. Les premiers mois, son évolution est corrigée du départ à zéro. La charge de chaque séance vient d'Intervals.icu : la puissance au vélo (avec ta FTP), l'allure en course et en natation, sinon la fréquence cardiaque. Données : tes activités Garmin.",
          },
          {
            title: 'Quand s’y fier',
            text: `${reliability(h)} Pour qu'elle reste juste : enregistre toutes tes séances avec la montre (natation et renfo compris) et garde ta FTP et tes seuils à jour dans Intervals.icu.`,
          },
          {
            title: 'Repères',
            text: "Ce n'est pas une note : elle te compare à toi-même. Ce qui compte, c'est la tendance. En période de charge, une hausse régulière de 3 à 5 points par semaine ; stable ou en légère baisse pendant une décharge ou un affûtage. Au-delà de 8 points par semaine, le risque de blessure et de surmenage augmente.",
          },
        ],
      };
    case 'fatigue': {
      return {
        title: 'Fatigue',
        now: !f
          ? undefined
          : f.fatigueRatio === undefined
            ? `${f.atl}. ${tooEarly(h)}`
            : `${f.atl}, soit ${fr(Math.round(f.fatigueRatio * 10) / 10)} fois ta charge habituelle : ${f.fatigueLabel}.`,
        sections: [
          {
            title: "Ce que c'est",
            text: "La charge de tes derniers jours. Elle monte vite après de grosses séances et redescend vite quand tu te reposes. On l'appelle aussi ATL (« Fatigue » dans Intervals.icu).",
          },
          { title: 'Comment c’est calculé', text: 'Même charge que la condition, mais en moyenne sur environ 7 jours au lieu de 42.' },
          {
            title: 'Quand s’y fier',
            text: 'Le chiffre : après 2 semaines de données. Le verdict (normale, élevée…) : après 6 semaines, le temps de connaître ta charge habituelle. Enregistre toutes tes séances.',
          },
          {
            title: 'Repères',
            text: "On la compare à ta charge habituelle : ta condition, corrigée si ton historique est court. Jusqu'à 1,2 fois : normal. Au-dessus de 1,2 : élevée. Au-dessus de 1,5 : très élevée. Si en plus ton ressenti est mauvais (jambes lourdes, sommeil agité, pas envie), c'est le moment d'alléger.",
          },
        ],
      };
    }
    case 'fraicheur':
      return {
        title: 'Fraîcheur',
        now: f ? `Condition ${f.ctl} − fatigue ${f.atl} = ${signed(f.tsb)}${f.freshness === undefined ? `. ${tooEarly(h)}` : ` : ${f.freshLabel}.`}` : undefined,
        sections: [
          {
            title: "Ce que c'est",
            text: "La différence entre ta condition et ta fatigue. Négative : tu portes de la fatigue d'entraînement. Positive : tu es reposé. On l'appelle aussi TSB (« Form » dans Intervals.icu).",
          },
          { title: 'Comment c’est calculé', text: 'Condition − fatigue, recalculées chaque jour par Intervals.icu à partir de tes activités. Les premiers mois, la condition part de zéro : on en tient compte pour te dire si tu es frais.' },
          { title: 'Quand s’y fier', text: `Comme la condition, il faut environ 6 semaines de données. ${reliability(h)}` },
          {
            title: 'Repères',
            text: "Plus de +15 : très frais, bien pour une course, mais si ça dure tu perds de la forme. De +5 à +15 : frais, c'est ce qu'on vise le jour d'une échéance A. De −10 à +5 : équilibré. De −10 à −30 : charge utile, c'est là qu'on progresse en période de travail. Moins de −30 : surcharge, risque de surmenage ou de blessure.",
          },
        ],
      };
    case 'recup': {
      const parts: string[] = [];
      if (f?.lastHrv?.hrv) parts.push(`VFC ${f.lastHrv.hrv} ms${f.hrvTrend !== undefined ? ` (${signed(f.hrvTrend)} % sur 7 jours)` : ''}`);
      if (f?.lastHrv?.restingHr) parts.push(`FC de repos ${f.lastHrv.restingHr}${f.restingHrTrend !== undefined ? ` (${signed(f.restingHrTrend)} %)` : ''}`);
      return {
        title: 'Récupération',
        now: parts.length ? parts.join(', ') + '.' : undefined,
        sections: [
          {
            title: "Ce que c'est",
            text: 'Comment ton corps récupère, mesuré la nuit par ta montre : la VFC (variabilité de la fréquence cardiaque, en millisecondes) et la fréquence cardiaque au repos.',
          },
          {
            title: 'Comment c’est calculé',
            text: "Moyenne des 7 dernières nuits comparée aux 4 semaines d'avant, en %. Les nuits que tu as contestées et celles où la montre a détecté trop peu de sommeil (moins de 4 h par défaut) ne comptent pas. La durée de sommeil de la montre n'est utilisée que si tu l'as activée. Ces deux réglages sont dans Réglages, « Sommeil et nuits douteuses ».",
          },
          {
            title: 'Quand s’y fier',
            text: `Il faut au moins ${TREND_NIGHTS.recent} nuits sur les 7 dernières et ${TREND_NIGHTS.before} sur les 4 semaines d'avant. ${
              f?.hrvTrend !== undefined || f?.restingHrTrend !== undefined ? "C'est ton cas." : 'Pas encore ton cas : aucun verdict en attendant.'
            } Porte la montre toutes les nuits, bien ajustée. Une soirée tardive, un repas lourd, du stress ou une nuit courte faussent une nuit : c'est pour ça qu'on regarde la tendance et que tu peux contester une valeur.`,
          },
          {
            title: 'Repères',
            text: "La VFC est très personnelle : on ne compare pas ton chiffre à celui d'un autre, seulement au tien. Une VFC qui baisse de 10 % ou plus sur une semaine, ou une FC de repos qui monte de 7 % ou plus : fatigue, stress ou début de maladie. Si en plus tu te sens moins bien, allège.",
          },
        ],
      };
    }
    case 'charge':
      return {
        title: 'Charge par semaine',
        now: ctx.weekLoad
          ? `Cette semaine : ${ctx.weekLoad.load} (${fr(ctx.weekLoad.hours)} h).${f?.rampRate !== undefined ? ` Ta condition : ${signed(f.rampRate)} en 7 jours.` : ''}`
          : undefined,
        sections: [
          { title: "Ce que c'est", text: 'La somme de la charge de tes activités, du lundi au dimanche.' },
          {
            title: 'Comment c’est calculé',
            text: "Charge Intervals.icu de chaque activité (puissance, allure ou fréquence cardiaque), additionnée sur la semaine. La couleur suit la vitesse à laquelle ta condition monte.",
          },
          {
            title: 'Quand s’y fier',
            text: "Le chiffre : dès qu'une semaine est complète, si toutes tes séances sont enregistrées. La couleur : après 6 semaines de données. Une séance faite sans montre compte pour zéro.",
          },
          {
            title: 'Repères',
            text: "En général 2 à 3 semaines où la charge monte, puis une semaine de décharge (environ 30 à 40 % de moins). Une condition qui monte de plus de 8 points par semaine, c'est trop vite.",
          },
        ],
      };
    case 'volume':
      return {
        title: 'Volume par semaine',
        sections: [
          { title: "Ce que c'est", text: 'Le temps passé en mouvement et les kilomètres, par sport et par semaine.' },
          {
            title: 'Comment c’est calculé',
            text: "Durée en mouvement et distance de tes activités de la montre (Intervals.icu). Le renfo compte en heures seulement. Pour la semaine en cours, le cadre en pointillé montre le volume prévu : ce que tu as fait plus les séances encore au calendrier.",
          },
          { title: 'Quand s’y fier', text: 'Dès que les activités arrivent. Une séance faite sans montre n’y apparaît pas.' },
          {
            title: 'Repères',
            text: "Les kilomètres ne s'additionnent pas entre sports : 1 km de nage n'a rien à voir avec 1 km de vélo. Choisis un sport pour les voir. Côté heures, augmente le volume progressivement (pas plus de 10 % environ d'une semaine de charge à l'autre) et baisse-le pendant les décharges.",
          },
        ],
      };
    case 'regularite':
      return {
        title: 'Régularité',
        now: ctx.regularity?.total ? `${ctx.regularity.done} séances faites sur ${ctx.regularity.total} prévues ces 14 derniers jours.` : undefined,
        sections: [
          { title: "Ce que c'est", text: 'La part des séances prévues que tu as vraiment faites, sur les 14 derniers jours.' },
          { title: 'Comment c’est calculé', text: 'Séances passées du calendrier (club compris) : faites ÷ prévues.' },
          { title: 'Quand s’y fier', text: 'Dès que tu valides tes séances (par la montre ou à la main).' },
          {
            title: 'Repères',
            text: "Manquer une séance de temps en temps est normal, et parfois c'est le bon choix. À partir de 75 % environ, le plan colle bien à ta vie. En dessous, c'est au plan de s'adapter : dis-le au coach, il l'allégera.",
          },
        ],
      };
    case 'valide':
      return {
        title: 'Validé tout seul',
        sections: [
          { title: "Ce que c'est", text: 'Les séances du calendrier que ta montre a confirmées cette semaine, sans que tu aies rien à faire.' },
          {
            title: 'Comment c’est calculé',
            text: "Une activité Garmin du même sport, le même jour, est reliée à la séance prévue la plus proche en horaire, qui passe en « faite ». Une activité sans séance prévue est ajoutée au calendrier comme séance perso.",
          },
          { title: 'Quand s’y fier', text: "Ça dépend de la synchro : si une séance manque, tire l'écran vers le bas pour synchroniser." },
        ],
      };
  }
}

/** La réponse à « où en est ma forme ? » en une phrase, avant les chiffres. Mêmes seuils que les alertes et les libellés de forme.ts */
export function formeVerdict(f: Pick<Forme, 'freshness' | 'alerts' | 'fatigueRatio' | 'pending'>): string {
  const fresh = f.freshness;
  if (fresh !== undefined && fresh < -30) return 'Fatigue très haute : 2 à 3 jours plus légers te feront du bien.';
  if (f.alerts.length || (f.fatigueRatio ?? 0) > 1.5) return 'À surveiller : écoute tes sensations avant une séance dure.';
  if (fresh === undefined) return f.pending === 'pas à jour' ? 'Pas à jour : synchronise ta montre.' : 'Trop tôt pour juger : écoute tes sensations.';
  if (fresh > 15) return 'Très frais : prêt pour une course, ou pour relancer la charge.';
  if (fresh > 5) return 'Bien frais : bon moment pour une séance clé.';
  if ((f.fatigueRatio ?? 0) > 1.2) return 'En plein travail : la fatigue monte, soigne ton sommeil.';
  if (fresh >= -10) return 'Bon équilibre : continue comme prévu.';
  return 'En plein travail : la fatigue est normale, soigne ton sommeil.';
}
