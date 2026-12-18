import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { ACTION_NO, ACTION_SYNC, ACTION_YES, askPermission, rescheduleNotifications, setupNotifications } from '../lib/notifications';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

/** Programme les notifications et réagit aux boutons (Faire la synchro / Oui / Non). Ne rend rien. */
export function NotificationsManager() {
  const { data, updateSession } = useStore();
  const sync = useSync();
  const handled = useRef(new Set<string>());
  const response = Platform.OS !== 'web' ? Notifications.useLastNotificationResponse() : null;

  // Mise en place + demande d'autorisation (une fois)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    setupNotifications()
      .then(() => (data.sync.notifications ? askPermission() : false))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reprogramme à chaque changement (avec un petit délai pour regrouper les changements)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const t = setTimeout(() => rescheduleNotifications(data).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [data]);

  // Réponse à une notification « faite ? »
  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}:${response.actionIdentifier}:${response.notification.date}`;
    if (handled.current.has(key)) return;
    handled.current.add(key);
    const payload = response.notification.request.content.data ?? {};
    const sessionId = payload.sessionId as string | undefined;
    Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
    // Notif du soir : on ouvre le calendrier sur le lendemain, séances annoncées mises en avant
    if (payload.kind === 'evening' && typeof payload.day === 'string') {
      router.navigate({ pathname: '/', params: { day: payload.day, focus: String(payload.focus ?? ''), t: String(Date.now()) } });
      return;
    }
    if (!sessionId) return;
    const open = () => router.push({ pathname: '/session/[id]', params: { id: sessionId, check: '1' } });

    if (response.actionIdentifier === ACTION_YES) {
      const text = response.userText?.trim();
      const s = data.sessions.find((x) => x.id === sessionId);
      updateSession(sessionId, {
        status: 'done',
        ...(s ? { before: { durationMin: s.durationMin, manualDistance: s.manualDistance } } : {}),
        ...(text ? { manualDistance: text } : {}),
      });
      if (!text) open();
    } else if (response.actionIdentifier === ACTION_NO) {
      updateSession(sessionId, { status: 'missed' });
    } else if (response.actionIdentifier === ACTION_SYNC) {
      sync.syncNow().then((next) => {
        const s = next?.sessions.find((x) => x.id === sessionId);
        // Toujours rien après la synchro : on ouvre la séance pour répondre
        if (!s?.activityId) open();
      });
    } else {
      open();
    }
  }, [response, updateSession, sync, data.sessions]);

  return null;
}
