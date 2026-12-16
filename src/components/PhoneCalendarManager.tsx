import { useEffect, useRef } from 'react';
import { calendarSupported, syncPhoneCalendar } from '../lib/phoneCalendar';
import { useStore } from '../lib/store';
import { AppData } from '../lib/types';

/** Envoie les changements du calendrier vers l'agenda du téléphone (Google Agenda), quelques secondes après. Ne rend rien. */
export function PhoneCalendarManager() {
  const { data, update } = useStore();
  // Toujours les données du moment (et la correspondance séance → événement la plus récente) : évite les doublons
  const latest = useRef<AppData>(data);
  latest.current = data;
  const running = useRef(false);
  const again = useRef(false);
  const target = data.phoneCalendar?.calendarId;

  useEffect(() => {
    if (!calendarSupported || !target) return;
    const run = async () => {
      if (running.current) {
        again.current = true;
        return;
      }
      running.current = true;
      try {
        do {
          again.current = false;
          const next = await syncPhoneCalendar(latest.current);
          if (next) {
            latest.current = { ...latest.current, phoneCalendar: next };
            update((d) => (d.phoneCalendar?.calendarId === next.calendarId ? { ...d, phoneCalendar: next } : d));
          }
        } while (again.current);
      } catch {
        // Agenda indisponible : on réessaiera au prochain changement
      } finally {
        running.current = false;
      }
    };
    const t = setTimeout(run, 2500);
    return () => clearTimeout(t);
  }, [data.sessions, data.profile, data.goals, target, update]);
  return null;
}
