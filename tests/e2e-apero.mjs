// ApéroBuzz : un robot joue à chaque mini-jeu (téléphone puis ordinateur) en touchant des boutons au hasard.
// Vérifie : aucune erreur, aucun texte cassé (« undefined », balise {A} ou [2] non remplacée), rien qui dépasse en largeur.
// Usage : node tests/e2e-apero.mjs [--only=tournee] (serveur de dev lancé, port 5230 ; depuis PowerShell). Captures : .tmp/shots/apero-*.png
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:5230/';
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const JEUX = ['tournee', 'debout', 'roue', 'jamais', 'qui', 'preferes', 'verite', 'tribunal', 'bombe', 'trois', 'encheres', 'motinterdit', 'chrono', 'intrus', 'curseur', 'jumeaux', 'films', 'cercle', 'plusmoins', 'derby'].filter((j) => !only || j === only);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('.tmp/shots', { recursive: true });
const errors = [];
// ce qu'on doit voir au moins une fois sur téléphone : la fin de chaque jeu
const FINS = { tournee: 'Fin de la tournée', debout: 'est encore debout', bombe: 'Qui tenait la bombe', trois: '(prend|boi|distribue)', encheres: '(Perdu|Pari tenu)', motinterdit: '(gagne\\.|Égalité !)', chrono: "d'écart", intrus: '(démasqué|a gagné)',
  curseur: '(mille|À 1.près|Pas tout|Très loin)', jumeaux: '(Télépathie|boivent)', derby: 'gagne la course', cercle: 'La partie est finie', tribunal: '(Coupable.!|Innocent.!)', plusmoins: 'Raté', preferes: '(moins nombreux|est d.accord|Égalité)' };
const noms = ['Camille', 'Alexandre', 'Léa', 'Tom', 'Marie-Charlotte', 'Zoé'];
// un navigateur par lot de jeux (4 à la fois) : chaque page reste au premier plan, le test dure environ une minute
async function lot([ecran, w, h, coups], jeux, accueil) {
  const b = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--mute-audio'] });
  const p = (await b.pages())[0];
  await p.setViewport({ width: w, height: h });
  // le temps passe 12 fois plus vite dans la page : bombes, chronos, courses vont au bout
  await p.evaluateOnNewDocument(() => {
    const V = 12, d0 = Date.now(), p0 = performance.now(), dn = Date.now.bind(Date), pn = performance.now.bind(performance), st = window.setTimeout, si = window.setInterval;
    Date.now = () => d0 + (dn() - d0) * V; performance.now = () => p0 + (pn() - p0) * V;
    window.setTimeout = (f, t = 0, ...a) => st(f, t / V, ...a); window.setInterval = (f, t = 0, ...a) => si(f, Math.max(4, t / V), ...a);
  });
  let ou = 'accueil';
  p.on('pageerror', (e) => errors.push(`${ecran} ${ou} : ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`${ecran} ${ou} console : ${m.text().slice(0, 200)}`); });
  p.on('dialog', (d) => d.dismiss());
  await p.goto(`${BASE}#/apero`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('.ap-entree', { timeout: 60000 });
  if (accueil) await p.screenshot({ path: `.tmp/shots/apero-${ecran}-entree.png` });
  await p.click('.ap-entree .btn-primary');
  await p.waitForSelector('.ap-config input');
  await p.type('.ap-config input', noms.join(', '));
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelectorAll('.ap-j').length === 6);
  await p.evaluate(() => [...document.querySelectorAll('.ap-reglages .chip-btn')].find((x) => x.textContent.includes('Coquin')).click());
  if (accueil) await p.screenshot({ path: `.tmp/shots/apero-${ecran}-accueil.png`, fullPage: true });
  const controle = async () => {
    const pb = await p.evaluate(() => {
      const t = document.querySelector('.app')?.innerText ?? '';
      const l = [];
      if (!t.trim()) l.push('page vide');
      const m = t.match(/undefined|NaN|\{[A-C]\}|\[[^\]]*\d\]|\[object/); if (m) l.push(`texte cassé : ${m[0]}`);
      if (document.documentElement.scrollWidth > innerWidth + 1) l.push(`dépasse en largeur (${document.documentElement.scrollWidth})`);
      return l;
    });
    pb.forEach((x) => errors.push(`${ecran} ${ou} : ${x}`));
  };
  for (const id of jeux) {
    ou = id;
    await p.goto(`${BASE}#/apero/${id}`);
    await p.waitForSelector(`.ap-partie[data-jeu="${id}"]`, { timeout: 8000 });
    await controle();
    const vus = new Set(); let fin = !FINS[id];
    let shot = 0;
    // on s'arrête dès que la fin est vue (après quelques coups) ; sinon on insiste jusqu'à 45 s
    const t0 = Date.now();
    for (let i = 0; i < Math.min(coups, 25) || (ecran === 'tel' && !fin && Date.now() - t0 < 45000); i++) {
      const t = await p.evaluate(() => {
        const l = [...document.querySelectorAll('.ap-scene button:not(:disabled)')].filter((x) => !/Arrêter|✕/.test(x.textContent));
        // on ne revient pas en arrière et on n'autre-carte pas sans fin
        const bons = l.filter((x) => !/^(←|Autre|Encore un tour|Réglages|−1|\+1)/.test(x.textContent)) ;
        const cle = bons.filter((x) => /Révéler|Partez|Passer au vote|Encore/.test(x.textContent));
        const x = cle.length && Math.random() < 0.5 ? cle[0] : (bons.length ? bons : l)[Math.floor(Math.random() * (bons.length || l.length))];
        x?.click();
        return x ? x.textContent.replace(/\d+/g, '#').slice(0, 40) : null;
      });
      await sleep(t && /roue|#, #, #/.test(t) ? 330 : t === null ? 250 : 40);
      await controle();
      if (!fin) fin = await p.evaluate((re) => new RegExp(re).test(document.querySelector('.ap-scene').innerText), FINS[id]);
      if (t && !vus.has(t) && shot < 4 && (i === 0 || i % 4 === 3)) { shot++; await sleep(500); await p.screenshot({ path: `.tmp/shots/apero-${ecran}-${id}-${shot}.png` }); }
      if (t) vus.add(t);
    }
    if (!fin && ecran === 'tel') errors.push(`${ecran} ${id} : fin de partie jamais atteinte (« ${FINS[id]} »)`);
    console.log(ecran, id, [...vus].slice(0, 9).join(' | '));
  }
  await b.close();
}
const TEL = ['tel', 375, 740, 25], PC = ['pc', 1366, 768, 10];
await fetch(BASE).then((r) => r.text()); // réveille le serveur
const part = (n, k) => JEUX.filter((_, i) => i % n === k);
const debut = Date.now();
await Promise.all([lot(TEL, part(3, 0), true), lot(TEL, part(3, 1)), lot(TEL, part(3, 2)), lot(PC, part(2, 0), true), lot(PC, part(2, 1))].map((x) => x.catch((e) => errors.push(`arrêt : ${e.message}`))));
console.log(`durée ${Math.round((Date.now() - debut) / 1000)} s`);
const uniq = [...new Set(errors)];
console.log(uniq.length ? `PROBLÈMES :\n${uniq.join('\n')}` : 'OK : aucun problème');
process.exit(uniq.length ? 1 : 0);
