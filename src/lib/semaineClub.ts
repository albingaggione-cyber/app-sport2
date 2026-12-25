import { addDays, dayName, startOfWeek, todayISO, toISO } from './dates';
import { sportInfo } from './sports';
import type { AppData, ClubSlot, CreneauClub, SemaineClub } from './types';

// La semaine type du club : les créneaux habituels, les mêmes pour tous. Elle sert à qui n'a pas Epeak (ou pas le planning complet) ;
// dès qu'Epeak est lu, c'est lui qui compte. Le contenu des séances n'y est pas : on ne l'invente pas.

/** Tableau officiel du club (25/12/2026). L'espace admin peut le remplacer sans nouvelle version de l'app. */
export const SEMAINE_CLUB: SemaineClub = {
  creneaux: [
    { jour: 1, debut: '09:00', fin: '10:30', sport: 'swim', lieu: 'piscine Belle Beille' },
    { jour: 1, debut: '12:00', fin: '13:30', sport: 'swim', lieu: 'piscine Jean Bouin' },
    { jour: 1, debut: '20:00', fin: '22:00', sport: 'swim', lieu: 'piscine Montplaisir' },
    { jour: 2, debut: '19:00', fin: '20:15', sport: 'run', lieu: 'stade de Frémur' },
    { jour: 3, debut: '06:30', fin: '07:45', sport: 'swim', lieu: 'piscine Jean Bouin' },
    { jour: 3, debut: '17:30', fin: '18:30', sport: 'strength', lieu: 'piscine Jean Bouin' },
    { jour: 3, debut: '20:30', fin: '22:00', sport: 'swim', lieu: 'piscine Montplaisir' },
    { jour: 4, debut: '19:00', fin: '20:15', sport: 'run', lieu: 'stade de la Baumette' },
    { jour: 5, debut: '06:30', fin: '07:45', sport: 'swim', lieu: 'piscine Jean Bouin' },
    { jour: 5, debut: '19:00', fin: '21:00', sport: 'swim', lieu: 'piscine Belle Beille' },
    { jour: 6, debut: '08:00', fin: '10:00', sport: 'swim', lieu: 'piscine Belle Beille' },
    { jour: 7, debut: '09:00', fin: '12:00', sport: 'bike', lieu: '37 route de Bouchemaine' },
  ],
  fermetures: [],
};

const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
export const nomCreneau = (c: Pick<CreneauClub, 'sport' | 'lieu'>) => `${c.sport === 'strength' ? 'PPG' : sportInfo(c.sport).label}${c.lieu ? `, ${c.lieu}` : ''}`;
export const nomJour = (jour: number) => dayName(addDays(startOfWeek(todayISO()), jour - 1));

/** Le vrai planning, s'il a été lu sur Epeak il y a moins de deux semaines (il couvre trois semaines) */
export function epeakSlots(data: Pick<AppData, 'clubPlanning'> & Partial<Pick<AppData, 'sync'>>, today = todayISO()): ClubSlot[] | undefined {
  const last = data.sync?.epeakLastSync;
  return last && toISO(new Date(last)) < addDays(today, -14) ? undefined : data.clubPlanning?.slots;
}

/** Le dossier avec les créneaux des trois prochaines semaines : ceux d'Epeak, sinon la semaine type. Pour le moteur, jamais enregistré. */
export function withClubWeek(data: AppData, today = todayISO()): AppData {
  if (epeakSlots(data, today)) return data;
  const { creneaux, fermetures } = data.semaineClub ?? SEMAINE_CLUB;
  const now = new Date();
  const passed = today === todayISO() ? now.getHours() * 60 + now.getMinutes() : -1;
  const slots = Array.from({ length: 22 }, (_, i) => addDays(today, i)).flatMap((date, i) =>
    creneaux
      .filter((c) => addDays(startOfWeek(date), c.jour - 1) === date && (i > 0 || minutes(c.debut) > passed))
      .filter((c) => !fermetures.some((f) => date >= f.debut && date <= f.fin && (!f.sport || f.sport === c.sport)))
      .map((c): ClubSlot => ({
        date,
        startTime: c.debut,
        durationMin: minutes(c.fin) - minutes(c.debut),
        sport: c.sport,
        title: nomCreneau(c),
        usual: true,
        // Déjà dans son calendrier : ajouté par le coach, une capture ou Epeak
        ...(data.sessions.some((s) => s.source === 'club' && s.date === date && s.sport === c.sport && (!s.startTime || Math.abs(minutes(s.startTime) - minutes(c.debut)) <= 60)) ? { mine: true } : {}),
      })),
  );
  return { ...data, clubPlanning: { past: [], ...data.clubPlanning, slots } };
}

/** La semaine type en texte pour le coach IA */
export function semaineClubText(data: Pick<AppData, 'semaineClub'>, sport?: string, today = todayISO()): string {
  const { creneaux, fermetures } = data.semaineClub ?? SEMAINE_CLUB;
  const ok = (x: { sport?: string }) => !sport || !x.sport || x.sport === sport;
  return [
    ...creneaux.filter(ok).map((c) => `- chaque ${nomJour(c.jour)}, ${c.debut} à ${c.fin} | ${nomCreneau(c)}`),
    ...fermetures.filter((f) => ok(f) && f.fin >= today).map((f) => `- PAS de créneau${f.sport ? ` (${sportInfo(f.sport).label.toLowerCase()})` : ''} du ${f.debut} au ${f.fin}`),
  ].join('\n') || '- aucun';
}
