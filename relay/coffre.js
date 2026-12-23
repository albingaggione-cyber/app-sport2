// Ce que les comptes chiffrent avant de l'écrire (connexions Epeak et Intervals.icu, codes du club pas encore utilisés),
// et le mail de connexion. Clés et adresse d'expédition : voir relais.yml et wrangler.toml.

/** CLE_COMPTES : 32 octets en base64, fabriqués une seule fois par relais.yml. Absente = rien ne se garde. */
const cle = async (env) => crypto.subtle.importKey('raw', Uint8Array.from(atob(env.CLE_COMPTES), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const octets = (s) => new TextEncoder().encode(s);

/** `lien` (la personne et l'usage) est vérifié à la lecture : une ligne recopiée chez quelqu'un d'autre ne s'ouvre pas */
export async function chiffrer(env, lien, texte) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: octets(lien) }, await cle(env), octets(texte)));
  return btoa(String.fromCharCode(...iv, ...c));
}

/** null = illisible (clé changée, ligne abîmée) : à refaire, comme si rien n'était gardé */
export async function dechiffrer(env, lien, chiffre) {
  try {
    const b = Uint8Array.from(atob(chiffre), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: octets(lien) }, await cle(env), b.subarray(12)));
  } catch {
    return null;
  }
}

/** La connexion par e-mail attend une adresse d'expédition et un compte Brevo : sans eux, le code du club reste la seule entrée */
export const mailOuvert = (env) => !!(env.MAIL_DE && env.BREVO_API_KEY && env.CLE_COMPTES);

/** Envoie le numéro de connexion ; true si Brevo l'a accepté */
export async function envoyerNumero(env, mail, numero) {
  const lisible = `${numero.slice(0, 3)} ${numero.slice(3)}`;
  const texte = `Ton numéro de connexion à AT coach : ${lisible}\n\nIl marche 10 minutes. Ne le donne à personne, même à quelqu'un du club.\nTu n'as rien demandé ? Ignore ce mail : sans ce numéro, personne n'entre.`;
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'AT coach', email: env.MAIL_DE },
      to: [{ email: mail }],
      // Sans le numéro : les titres restent dans l'historique de Brevo, même quand il ne garde pas le contenu
      subject: 'Ton numéro de connexion à AT coach',
      textContent: texte,
      htmlContent: `<p>${texte.replace(/\n+/g, '</p><p>')}</p>`,
    }),
  }).catch(() => null);
  return !!res?.ok;
}
