// Remplace les modules du téléphone pour tester la logique de l'app dans Node. Stockage en mémoire.
const mem = new Map();
const storage = {
  getItem: async (k) => mem.get(k) ?? null,
  setItem: async (k, v) => void mem.set(k, v),
  removeItem: async (k) => void mem.delete(k),
};
const known = {
  __esModule: true,
  default: storage,
  Platform: { OS: 'android', select: (o) => o.android ?? o.default },
  StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFill: {} },
  getItemAsync: storage.getItem,
  setItemAsync: storage.setItem,
  deleteItemAsync: storage.removeItem,
};
// Tout le reste (composants, notifications…) existe mais ne fait rien.
module.exports = new Proxy(known, { get: (t, k) => (k in t ? t[k] : () => undefined), has: () => true });
