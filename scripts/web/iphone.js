// Mis dans index.html par scripts/pwa.mjs, avant l'app. Ce que l'iPhone fait mal avec une app posée sur l'écran d'accueil.
(function () {
  var doc = document;
  var root = doc.documentElement;
  var champ = function () { return /^(INPUT|TEXTAREA)$/.test((doc.activeElement || {}).tagName); };
  var range = function (store, cle, valeur) {
    try {
      if (valeur === undefined) return store.getItem(cle);
      store.setItem(cle, valeur);
    } catch (e) { /* stockage fermé : on fait sans */ }
    return null;
  };

  // 1. Nouvelle version mise en ligne pendant que l'app dormait : la prendre au retour.
  // Une app posée sur l'écran d'accueil garde sinon l'ancienne des jours, et ses morceaux d'écran n'existent plus.
  var partie = 0;
  var recharge = function () {
    if (Date.now() - (range(sessionStorage, 'recharge') || 0) < 60000) return;
    range(sessionStorage, 'recharge', String(Date.now()));
    location.reload();
  };
  doc.addEventListener('visibilitychange', function () {
    if (doc.visibilityState === 'hidden') { partie = Date.now(); return; }
    var absence = Date.now() - partie;
    var script = doc.querySelector('script[src*="/entry-"]');
    if (!partie || absence < 30000 || !script) return;
    fetch('/', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (page) {
      if (page.indexOf('/entry-') < 0 || page.indexOf(script.getAttribute('src')) >= 0) return;
      var saisie = [].some.call(doc.querySelectorAll('input,textarea'), function (e) { return e.type !== 'checkbox' && e.value; });
      // Jamais au milieu d'une séance guidée, d'une saisie ou d'une réponse du coach
      if (saisie || champ() || /^\/renfo\/./.test(location.pathname) || (location.pathname === '/coach' && absence < 600000)) return;
      recharge();
    }).catch(function () {});
  });
  window.addEventListener('error', function (e) {
    var fichier = e.filename || (e.target && e.target.src) || '';
    // Morceau d'écran disparu : le serveur répond par la page d'accueil, illisible comme script
    if (fichier.indexOf('/_expo/') >= 0 && (e.target !== window || e.error instanceof SyntaxError)) recharge();
  }, true);

  if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) return;

  // 2. Clavier ouvert : l'app prend la place qui reste, au lieu d'être poussée hors de l'écran.
  // Clavier fermé : la page revient à zéro, sinon le défilement des écrans reste bloqué (bugs.webkit.org 222654).
  var vue = window.visualViewport;
  var place = function () {
    var app = doc.getElementById('root');
    if (!app || !vue || vue.scale > 1.01) return;
    var clavier = champ() && vue.height < window.innerHeight - 120;
    app.style.height = clavier ? vue.height + 'px' : '';
    // Une fiche (fenêtre) n'est pas dans l'app : l'iPhone la montre lui-même
    if (!clavier || app.contains(doc.activeElement)) window.scrollTo(0, 0);
  };
  if (vue) vue.addEventListener('resize', place);
  doc.addEventListener('focusout', function () { setTimeout(place, 100); setTimeout(place, 500); });

  // 3. Barre d'état. Posée avant le 27/12/2026, l'icône garde pour toujours une barre transparente : l'app passe dessous.
  // iOS 26 annonce alors un écran trop court de la hauteur de la barre, et « rien à éviter » en haut (bugs.webkit.org 301994).
  // Une icône neuve n'a pas ce réglage, donc pas le défaut. On la reconnaît à son stockage vide au premier lancement.
  if (navigator.standalone !== true) return;
  var icone = range(localStorage, 'at-icone');
  if (!icone) {
    icone = range(localStorage, 'coach-tri-data-v1') ? 'ancienne' : 'neuve';
    range(localStorage, 'at-icone', icone);
  }
  if (icone !== 'ancienne') return;
  var meta = doc.createElement('meta');
  meta.name = 'apple-mobile-web-app-status-bar-style';
  meta.content = 'black-translucent';
  doc.head.appendChild(meta);
  root.className += ' ancienne-icone';
  var debut = Date.now();
  var barre = Number(range(localStorage, 'at-barre')) || 0;
  var mesure = function () {
    if (window.innerWidth > window.innerHeight) { root.style.removeProperty('--haut'); root.style.removeProperty('--bas'); return; }
    var manque = screen.height - window.innerHeight;
    // Clavier ouvert ou zoom : rien à apprendre
    if (manque >= 20 && manque <= 70 && manque !== barre) range(localStorage, 'at-barre', String((barre = manque)));
    root.style.setProperty('--haut', (barre || 54) + 'px');
    root.style.setProperty('--bas', manque < 20 && barre > 40 ? '20px' : '0px');
    // Demander la hauteur entière agrandit l'écran. S'il refuse, ne pas laisser une page plus haute que lui
    root.classList.toggle('entiere', manque < 20 || Date.now() - debut < 4000);
  };
  mesure();
  [300, 900, 2000, 4100].forEach(function (t) { setTimeout(mesure, t); });
  window.addEventListener('resize', mesure);
  doc.addEventListener('visibilitychange', function () { debut = Date.now(); mesure(); setTimeout(mesure, 4100); });
})();
