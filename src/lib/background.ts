import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { getIcuKey, syncIntervals } from './intervals';
import { rescheduleNotifications } from './notifications';
import { loadData, saveData } from './store';

// Synchro avec Intervals.icu même quand l'app est fermée (Android décide du moment exact,
// en général toutes les 30 min à quelques heures selon la batterie et le réseau).

export const SYNC_TASK = 'coach-tri-sync';
const native = Platform.OS !== 'web';

if (native) {
  TaskManager.defineTask(SYNC_TASK, async () => {
    try {
      const data = await loadData();
      if (!data || !(await getIcuKey())) return BackgroundTask.BackgroundTaskResult.Success;
      // Relié à un compte : un vieux téléphone fermé enverrait à la montre les séances d'avant. L'envoi se fait app ouverte, après avoir relu le compte.
      const res = await syncIntervals(data.compte ? { ...data, sync: { ...data.sync, pushPlanned: false } } : data);
      // Relu juste avant d'écrire : l'app a pu être ouverte et modifiée pendant l'attente du réseau
      const next = res.data((await loadData()) ?? data);
      await saveData(next);
      await rescheduleNotifications(next);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function enableBackgroundSync(on: boolean): Promise<void> {
  if (!native) return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(SYNC_TASK);
    if (on && !registered) await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 30 });
    if (!on && registered) await BackgroundTask.unregisterTaskAsync(SYNC_TASK);
  } catch {
    // Pas grave : la synchro se fera à l'ouverture de l'app.
  }
}
