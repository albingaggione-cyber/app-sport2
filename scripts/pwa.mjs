// Rend l'export web installable sur l'écran d'accueil (iPhone : Safari > Partager > Sur l'écran d'accueil).
// Usage : node scripts/pwa.mjs dist /app-sport2
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const [dist, base = ''] = process.argv.slice(2);
const index = `${dist}/index.html`;
let html = readFileSync(index, 'utf8');
const head = [
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />`,
  `<meta name="apple-mobile-web-app-capable" content="yes" />`,
  `<meta name="mobile-web-app-capable" content="yes" />`,
  `<meta name="apple-mobile-web-app-title" content="AT coach" />`,
  `<meta name="theme-color" content="#0A1130" />`,
  `<link rel="apple-touch-icon" href="${base}/icon.png" />`,
  `<link rel="manifest" href="${base}/manifest.webmanifest" />`,
  // iPhone : la page entière ne bouge jamais (sinon le défilement des écrans se bloque), et les marges d'une icône ancienne (iphone.js)
  `<style>
      html,body{background:#0A1130;overscroll-behavior:none}
      /* react-native-web ignore hitSlop : une zone d'au moins 44 px, sous le contenu du bouton */
      [role=button],[role=tab],[role=link]{-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
      [role=button]::after,[role=tab]::after{content:"";position:absolute;z-index:-1;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
      .ancienne-icone.entiere{min-height:100lvh}
      .ancienne-icone #root{height:100dvh}
      .ancienne-icone body>div[style*="safe-area-inset-top"]{padding-top:max(env(safe-area-inset-top),var(--haut,0px))!important;padding-bottom:max(env(safe-area-inset-bottom),var(--bas,0px))!important}
    </style>`,
  // Avant l'app : elle lit ces marges en s'ouvrant. Le reste (geste, clavier, nouvelle version) est expliqué dans le fichier
  `<script>${readFileSync(new URL('./web/iphone.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*\n/gm, '')}</script>`,
].join('\n    ');
html = html
  .replace('<html lang="en">', '<html lang="fr">')
  .replace(/<meta name="viewport"[^>]*>/, '')
  .replace('</head>', () => `    ${head}\n  </head>`);
// iPhone, app posée sur l'écran d'accueil : un geste qui fait bouger la page entière (en-tête, après le clavier) bloque ensuite
// le défilement des écrans (bugs.webkit.org 222654). La page ne bouge donc jamais ; seuls clavier ouvert et zoom la libèrent.
const noPageScroll = `<script>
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
      })();
    </script>`;
html = html.replace('</head>', `    ${noPageScroll}\n  </head>`);
writeFileSync(index, html);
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
    background_color: '#0A1130',
    theme_color: '#0A1130',
    icons: [{ src: `${base}/icon.png`, sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
  }),
);
console.log(`PWA prête dans ${dist} (base « ${base || '/'} »)`);
