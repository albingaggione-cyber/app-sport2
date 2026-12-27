// scripts/web/iphone.js : ce que la version web corrige sur iPhone, sur une fausse page.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../web/iphone.js', import.meta.url), 'utf8');

function page({ garde = {}, standalone = true, innerHeight = 797, chemin = '/', enLigne = 'entry-1.js', agent = 'iPhone' } = {}) {
  const p = { rechargements: 0, classes: new Set(), vars: {}, metas: [], maintenant: 1e12, saisie: [], ecoute: {} };
  const magasin = (o) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => (o[k] = v) });
  const ecouter = (n, f) => (p.ecoute[n] ??= []).push(f);
  const document = {
    visibilityState: 'visible',
    activeElement: { tagName: 'BODY' },
    addEventListener: ecouter,
    querySelector: () => ({ getAttribute: () => '/_expo/static/js/web/entry-1.js' }),
    querySelectorAll: () => p.saisie,
    createElement: () => ({}),
    head: { appendChild: (m) => p.metas.push(m) },
    getElementById: () => null,
    documentElement: {
      set className(v) { v.trim().split(' ').forEach((c) => p.classes.add(c)); },
      get className() { return [...p.classes].join(' '); },
      classList: { toggle: (c, oui) => (oui ? p.classes.add(c) : p.classes.delete(c)) },
      style: { setProperty: (k, v) => (p.vars[k] = v), removeProperty: (k) => delete p.vars[k] },
    },
  };
  p.garde = garde;
  p.document = document;
  const ctx = {
    document, navigator: { userAgent: agent, standalone }, screen: { height: 844 }, innerWidth: 390, innerHeight,
    localStorage: magasin(garde), sessionStorage: magasin({}), addEventListener: ecouter, setTimeout: () => {}, scrollTo() {},
    location: { pathname: chemin, reload: () => p.rechargements++ }, Date: { now: () => p.maintenant },
    fetch: async () => ({ ok: true, text: async () => `<script src="/_expo/static/js/web/${enLigne}">` }),
  };
  ctx.window = ctx;
  p.fenetre = ctx;
  vm.runInNewContext(CODE, ctx);
  p.absence = async (ms) => {
    document.visibilityState = 'hidden';
    p.ecoute.visibilitychange.forEach((f) => f());
    p.maintenant += ms;
    document.visibilityState = 'visible';
    p.ecoute.visibilitychange.forEach((f) => f());
    await new Promise((r) => setImmediate(r));
  };
  return p;
}

test('icône déjà posée : place laissée à la barre de l’heure, écran agrandi', () => {
  const p = page({ garde: { 'coach-tri-data-v1': '{}' } });
  assert.equal(p.garde['at-icone'], 'ancienne');
  assert.equal(p.vars['--haut'], '47px');
  assert.ok(p.classes.has('ancienne-icone') && p.classes.has('entiere'));
  assert.equal(p.metas[0].content, 'black-translucent');
});

test('icône neuve, Safari et Android : rien ne change', () => {
  for (const o of [{}, { standalone: false, garde: { 'coach-tri-data-v1': '{}' } }, { agent: 'Android', standalone: undefined }]) {
    const p = page(o);
    assert.equal(p.classes.size, 0);
    assert.equal(p.metas.length, 0);
  }
  // Une icône neuve le reste, même quand l'app a des données
  assert.equal(page({ garde: { 'at-icone': 'neuve', 'coach-tri-data-v1': '{}' } }).classes.size, 0);
});

test('nouvelle version prise au retour, jamais au milieu de quelque chose', async () => {
  const essai = async (o, ms, saisie = []) => {
    const p = page(o);
    p.saisie = saisie;
    await p.absence(ms);
    return p.rechargements;
  };
  const neuf = { enLigne: 'entry-2.js' };
  assert.equal(await essai(neuf, 40000), 1);
  assert.equal(await essai({}, 40000), 0, 'même version');
  assert.equal(await essai(neuf, 5000), 0, 'absence courte');
  assert.equal(await essai(neuf, 40000, [{ type: 'text', value: '52' }]), 0, 'champ rempli');
  assert.equal(await essai({ ...neuf, chemin: '/renfo/today' }, 9e6), 0, 'séance guidée');
  assert.equal(await essai({ ...neuf, chemin: '/coach' }, 40000), 0, 'réponse du coach en route');
});

test('morceau d’écran disparu : une seule relance, pas de boucle', () => {
  const p = page();
  const erreur = { filename: '', target: { src: 'https://x/_expo/static/js/web/a.js' } };
  p.ecoute.error[0](erreur);
  p.ecoute.error[0](erreur);
  assert.equal(p.rechargements, 1);
});
