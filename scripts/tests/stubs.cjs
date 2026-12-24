// Remplace les modules du téléphone pour tester la logique de l'app dans Node. Stockage en mémoire.
const mem = new Map();
const storage = {
  getItem: async (k) => mem.get(k) ?? null,
  setItem: async (k, v) => void mem.set(k, v),
  removeItem: async (k) => void mem.delete(k),
  getAllKeys: async () => [...mem.keys()],
  multiRemove: async (ks) => ks.forEach((k) => mem.delete(k)),
};
const known = {
  __esModule: true,
  default: storage,
  Platform: { OS: 'android', select: (o) => o.android ?? o.default },
  StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFill: {} },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => undefined },
  Animated: { createAnimatedComponent: (c) => c },
  Easing: { out: (f) => f, in: (f) => f },
  // Tâche de fond : gardée pour pouvoir la lancer dans un test
  defineTask: (_, run) => void (known.task = run),
  BackgroundTaskResult: { Success: 1, Failed: 2 },
  getItemAsync: storage.getItem,
  setItemAsync: storage.setItem,
  deleteItemAsync: storage.removeItem,
  TokenResponse: class { accessToken = 't'; shouldRefresh() { return false; } },
};
// Tout le reste (composants, notifications…) existe mais ne fait rien.
module.exports = new Proxy(known, { get: (t, k) => (k in t ? t[k] : () => undefined), has: () => true });
