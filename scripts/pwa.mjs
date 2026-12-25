// Rend l'export web installable sur l'écran d'accueil (iPhone : Safari > Partager > Sur l'écran d'accueil).
// Usage : node scripts/pwa.mjs dist /app-sport2
import { copyFileSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const [dist, base = ''] = process.argv.slice(2);
const index = `${dist}/index.html`;
let html = readFileSync(index, 'utf8');
const head = [
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />`,
  `<meta name="apple-mobile-web-app-capable" content="yes" />`,
  `<meta name="mobile-web-app-capable" content="yes" />`,
  `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`,
  `<meta name="apple-mobile-web-app-title" content="AT coach" />`,
  `<meta name="theme-color" content="#141C36" />`,
  `<link rel="apple-touch-icon" href="${base}/icon.png" />`,
  `<link rel="manifest" href="${base}/manifest.webmanifest" />`,
  `<style>html,body{background:#141C36}</style>`,
].join('\n    ');
html = html
  .replace('<html lang="en">', '<html lang="fr">')
  .replace(/<meta name="viewport"[^>]*>/, '')
  .replace('</head>', `    ${head}\n  </head>`);
// iPhone, app posée sur l'écran d'accueil : un geste qui fait bouger la page entière (en-tête, après le clavier) bloque ensuite
// le défilement des écrans (bugs.webkit.org 222654). La page ne bouge donc jamais ; seuls clavier ouvert et zoom la libèrent.
const noPageScroll = `<style>html,body{overscroll-behavior:none}</style>
    <script>
      (function () {
        var free = true;
        var typing = function () { return /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName); };
        document.addEventListener('touchstart', function (e) {
          free = e.touches.length > 1 || typing() || (window.visualViewport && visualViewport.scale > 1.01);
          for (var n = e.target; !free && n && n.nodeType === 1; n = n.parentElement) {
            var s = getComputedStyle(n);
            free = n.type === 'range' || (n.scrollHeight > n.clientHeight && /auto|scroll/.test(s.overflowY)) || (n.scrollWidth > n.clientWidth && /auto|scroll/.test(s.overflowX));
          }
        }, { passive: true });
        document.addEventListener('touchmove', function (e) { if (!free && e.cancelable) e.preventDefault(); }, { passive: false });
        document.addEventListener('focusout', function () { setTimeout(function () { if (!typing()) window.scrollTo(0, 0); }, 100); });
      })();
    </script>`;
html = html.replace('</head>', `    ${noPageScroll}\n  </head>`);
writeFileSync(index, html);
// Cloudflare redirige sans fin une adresse qui contient « @ » : la police des titres ne se chargeait pas en ligne.
renameSync(`${dist}/assets/node_modules/@expo-google-fonts`, `${dist}/assets/node_modules/expo-google-fonts`);
const js = `${dist}/_expo/static/js/web`;
for (const f of readdirSync(js).filter((x) => x.endsWith('.js'))) {
  const code = readFileSync(`${js}/${f}`, 'utf8');
  if (code.includes('/@expo-google-fonts/')) writeFileSync(`${js}/${f}`, code.replaceAll('/@expo-google-fonts/', '/expo-google-fonts/'));
}
// GitHub Pages renvoie 404.html pour une adresse inconnue (/coach, /moi…) : l'app s'y ouvre quand même.
writeFileSync(`${dist}/404.html`, html);
copyFileSync('assets/icon.png', `${dist}/icon.png`);
writeFileSync(
  `${dist}/manifest.webmanifest`,
  JSON.stringify({
    name: 'AT coach',
    short_name: 'AT coach',
    lang: 'fr',
    start_url: `${base}/`,
    scope: `${base}/`,
    display: 'standalone',
    background_color: '#141C36',
    theme_color: '#141C36',
    icons: [{ src: `${base}/icon.png`, sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
  }),
);
console.log(`PWA prête dans ${dist} (base « ${base || '/'} »)`);
