// QuizzBuzz avec 3 téléphones : accueil -> buzz -> 4 à la suite (--partie=suite) ou face à face (--partie=duel) -> fin -> BlindBuzz avec la même salle.
// Les deux parties sont indépendantes : les lancer en même temps. L'enchaînement des trois épreuves est testé dans src/game/quizz-engine.test.ts.
// Captures : .tmp/shots/quizz-*.png. Usage : node tests/e2e-quizz.mjs --partie=suite|duel (serveur de dev lancé, depuis PowerShell)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:5230/', SUITE = !process.argv.includes('--partie=duel');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('.tmp/shots', { recursive: true });
const errors = []; let etape = '';
const b = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const surveille = (p, nom) => {
  p.on('pageerror', (e) => errors.push(`${etape} ${nom} : ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load/.test(m.text())) errors.push(`${etape} ${nom} : ${m.text().slice(0, 200)}`); });
  p.on('dialog', (d) => d.accept());
};
const texte = (p) => p.evaluate(() => document.body.innerText);
const attends = (p, re, t = 15000) => p.waitForFunction((r) => new RegExp(r, 'i').test(document.body.innerText), { timeout: t, polling: 60 }, re).catch(async () => { throw new Error(`${etape} : « ${re} » jamais vu. Écran : ${(await texte(p)).slice(0, 400)}`); });
const voit = (p, sel, t = 15000) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: t, polling: 60 }, sel).catch(async () => { throw new Error(`${etape} : ${sel} jamais vu. Écran : ${(await texte(p)).slice(0, 400)}`); });
const clic = async (p, re, sel = 'button') => {
  await p.waitForFunction((r, s) => [...document.querySelectorAll(s)].some((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)), { timeout: 12000, polling: 60 }, re, sel).catch(async () => { throw new Error(`${etape} : bouton « ${re} » introuvable. Écran : ${(await texte(p)).slice(0, 400)}`); });
  await p.evaluate((r, s) => [...document.querySelectorAll(s)].find((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)).click(), re, sel);
};
const shot = async (p, nom) => { await p.bringToFront(); await sleep(450); await p.screenshot({ path: `.tmp/shots/quizz-${SUITE ? 'suite' : 'duel'}-${nom}.png` }); };
const verif = (ok, quoi) => { if (!ok) errors.push(`${etape} : ${quoi}`); };
const buzze = (p) => p.evaluate(() => { const x = document.querySelector('.buzzer'); x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); x.click(); });
try {
  const hote = (await b.pages())[0]; surveille(hote, 'écran'); await hote.setViewport({ width: 1366, height: 768 });
  etape = 'accueil';
  await hote.goto(`${BASE}#/quizz`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await voit(hote, '.qz-theme', 60000); await shot(hote, '01-accueil');
  verif((await hote.$$('.qz-theme')).length === 60, 'il faut 60 thèmes'); verif((await hote.$$('.qz-epreuve.on')).length === 3, 'les trois épreuves doivent être choisies');
  await clic(hote, SUITE ? 'Face à face' : '4 à la suite', '.qz-epreuve');
  await hote.waitForFunction(() => document.querySelectorAll('.qz-epreuve.on').length === 2, { timeout: 3000, polling: 50 });
  await clic(hote, '^10$', '.seg-btn'); await clic(hote, 'Histoire de France', '.qz-theme'); await clic(hote, 'Jouer', '.qz-barre button');
  await attends(hote, 'Options de la partie'); await shot(hote, '02-options');
  await hote.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Mode test')).querySelector('input').click());
  await clic(hote, 'Ouvrir la salle'); await voit(hote, '.lobby-pin b');
  const pin = await hote.$eval('.lobby-pin b', (e) => e.textContent);
  const tels = {};
  for (const nom of ['Alice', 'Bruno', 'Chloé']) {
    const p = await b.newPage(); surveille(p, nom); await p.setViewport({ width: 390, height: 800 });
    await p.goto(`${BASE}#/j/${pin}?l=1`, { waitUntil: 'domcontentloaded' }); await voit(p, '.name-input');
    await p.$eval('.name-input', (e) => e.select()); await p.type('.name-input', nom); await clic(p, 'parti'); tels[nom] = p;
  }
  const { Alice: A, Bruno: B, Chloé: C } = tels, tous = (f) => Promise.all(Object.values(tels).map(f));
  await hote.waitForFunction(() => document.querySelectorAll('.lobby-player').length === 3, { timeout: 12000, polling: 100 });
  await shot(hote, '03-salle'); await clic(hote, 'Lancer');

  etape = 'buzz'; await attends(hote, 'Épreuve 1 sur 2'); await shot(hote, '04-annonce'); await shot(A, '04-annonce-tel');
  for (let i = 0; i < 2; i++) {
    await voit(A, '.phase-listen .buzzer:not(:disabled)', 20000); await voit(hote, '.qz-question');
    if (!i) { await shot(hote, '05-question'); await shot(A, '05-question-tel'); }
    await buzze(A); await attends(hote, 'Alice'); if (!i) await shot(hote, '06-buzz');
    await clic(A, 'voir la réponse'); await clic(A, i ? 'Non' : 'Oui');
    if (i) { await voit(B, '.phase-listen .buzzer:not(:disabled)'); await buzze(B); await clic(B, 'voir la réponse'); await clic(B, 'Oui'); } // Bruno marque : pas d'ex æquo pour le face à face
    if (!i) { await attends(hote, 'Alice'); await shot(hote, '07-reveal'); await shot(A, '07-reveal-tel'); }
  }
  for (let i = 0; i < 60 && !/Épreuve 2 sur 2/.test(await texte(hote)); i++) { await clic(hote, 'Révéler|Suivant|Continuer').catch(() => {}); await sleep(250); }
  if (SUITE) {
  etape = '4 à la suite'; await attends(hote, 'Épreuve 2 sur 2'); await shot(hote, '08-annonce-suite'); await clic(hote, 'Suivant');
  for (let tour = 0; tour < 3; tour++) {
    await voit(hote, '.qz-mini', 20000); verif((await hote.$$('.qz-mini')).length === 4, 'il faut 4 thèmes dans la grille');
    let qui; for (let k = 0; k < 40 && !qui; k++) { for (const [n, p] of Object.entries(tels)) if (await p.$('.qz-mini')) qui = [n, p]; if (!qui) await sleep(100); }
    if (!tour) { await shot(hote, '09-grille'); await shot(qui[1], '09-grille-tel'); }
    await qui[1].evaluate(() => document.querySelector('.qz-mini:not(:disabled)').click());
    if (!tour) { await attends(hote, 'a choisi'); await shot(hote, '10-choisi'); }
    await voit(hote, '.qz-serie', 12000);
    let juge; for (let k = 0; k < 40 && !juge; k++) { for (const p of Object.values(tels)) if (await p.$('.judge-btns')) juge = p; if (!juge) await sleep(100); }
    verif(juge && juge !== qui[1], 'l\'arbitre doit être quelqu\'un d\'autre');
    verif(!(await qui[1].$('.qz-reponse')), 'la réponse est visible sur le téléphone de la personne qui joue');
    const verdict = async (bon) => { await juge.waitForFunction((s) => !!document.querySelector(s) && !document.querySelector(s).disabled, { timeout: 8000, polling: 50 }, '.judge-btns button'); const q = await hote.$eval('.qz-serie .qz-question', (e) => e.textContent).catch(() => ''); await juge.evaluate((x) => document.querySelectorAll('.judge-btns button')[x ? 0 : 1].click(), bon); await hote.waitForFunction((q) => document.querySelector('.qz-serie .qz-question')?.textContent !== q, { timeout: 6000, polling: 50 }, q); };
    if (!tour) { await juge.waitForFunction(() => !!document.querySelector('.qz-reponse b'), { timeout: 5000, polling: 50 }); await shot(juge, '11-arbitre'); await shot(qui[1], '11-joueur'); await verdict(true); await verdict(false); await shot(hote, '11-serie'); for (let k = 0; k < 4; k++) await verdict(true); await attends(hote, '4 à la suite !'); await attends(hote, '\\+10'); await shot(hote, '12-bilan'); }
    else { for (let k = 0; k < tour; k++) await verdict(true); await clic(hote, 'Finir ce tour'); await attends(hote, `\\+${[0, 1, 3][tour]} point`); }
    await clic(hote, 'Suivant');
  }
  } else {
  etape = 'face à face';
  await attends(hote, 'contre'); await shot(hote, '13-annonce-duel'); await clic(hote, 'Suivant');
  await voit(hote, '.qz-lue', 20000);
  const duel = []; for (const [n, p] of Object.entries(tels)) { await voit(p, '.phase-listen'); if (await p.$('.buzzer')) duel.push([n, p]); }
  verif(duel.length === 2, `deux personnes en face à face, vu ${duel.length}`);
  const mots = () => hote.$eval('.qz-lue', (e) => Number(e.dataset.mots));
  const m1 = await mots(); await sleep(2000); const m2 = await mots(); verif(m2 > m1 && m2 - m1 < 14, `lecture au rythme d'une voix : ${m2 - m1} mots en 2 s`);
  await shot(hote, '14-lecture'); await shot(duel[0][1], '14-lecture-tel');
  await buzze(duel[0][1]); await attends(hote, duel[0][0]); await shot(hote, '15-duel-buzz'); const gele = await texte(duel[1][1]); await sleep(1200); verif((await texte(duel[1][1])).includes(gele.slice(0, 40)), 'la lecture doit s\'arrêter au buzz');
  await clic(duel[0][1], 'voir la réponse'); await clic(duel[0][1], 'Non'); await voit(hote, '.qz-lue', 8000);
  await hote.waitForFunction(() => document.querySelectorAll('.qz-lue p').length >= 3, { timeout: 60000, polling: 100 }); await shot(hote, '16-duel-3e-indice');
  await buzze(duel[1][1]); await clic(duel[1][1], 'voir la réponse'); await clic(duel[1][1], 'Oui'); await attends(hote, '\\+2'); await shot(hote, '17-duel-reveal');
  }
  for (let i = 0; i < 80 && !/Retour aux thèmes/.test(await texte(hote)); i++) { await clic(hote, 'Révéler|Suivant|Continuer').catch(() => {}); await sleep(200); }
  etape = 'fin'; await attends(hote, 'Retour aux thèmes', 20000); await sleep(2500); await shot(hote, '18-fin'); await shot(A, '18-fin-tel');
  await clic(hote, 'Retour aux thèmes'); await voit(hote, '.salle-bar'); verif((await hote.$eval('.salle-bar', (e) => e.textContent)).includes(pin), 'la salle doit rester ouverte'); await tous((p) => attends(p, 'Tu es dans la salle'));
  etape = 'passage à BlindBuzz'; await clic(hote, 'BlindBuzz', '.app-tab'); await attends(hote, 'Partie express|express'); verif((await hote.$eval('.salle-bar', (e) => e.textContent)).includes(pin), 'le code a changé');
  console.log(`QuizzBuzz (${SUITE ? 'buzz + 4 à la suite' : 'buzz + face à face'}) : OK`);
} catch (e) {
  errors.push(`${etape} : ${e.message} ${(e.stack ?? '').match(/e2e-quizz\.mjs:\d+/)?.[0] ?? ''}`);
  for (const [i, p] of (await b.pages()).entries()) { console.log('   écran :', (await texte(p).catch(() => '?')).replace(/\s+/g, ' ').slice(0, 260)); await p.screenshot({ path: `.tmp/shots/quizz-${SUITE ? 'suite' : 'duel'}-err${i}.png` }).catch(() => {}); }
}
await b.close();
if (errors.length) { console.log(`ERREURS (${new Set(errors).size})`); [...new Set(errors)].forEach((e) => console.log(' -', e)); process.exit(1); }
console.log('aucune erreur');
