// Remplace les modules du téléphone pour faire tourner le coach dans Node (banc d'essai).
export const Platform = { OS: 'android' };
const key = async () => process.env.ANTHROPIC_API_KEY ?? null;
export const getItemAsync = key, setItemAsync = async () => {}, deleteItemAsync = async () => {};
export default { getItem: key, setItem: async () => {}, removeItem: async () => {} };
