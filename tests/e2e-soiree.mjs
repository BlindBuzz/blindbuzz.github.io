// Une soirée entière avec la MÊME salle : BlindBuzz -> ApéroBuzz (tous les jeux à téléphones) -> TimeBuzz -> page rechargée -> fin de soirée.
// Les 3 téléphones ne scannent qu'une fois et ne sont jamais rechargés. Captures : .tmp/shots/soiree-*.png
// Usage : node tests/e2e-soiree.mjs [--online] (--online = vrai réseau Supabase ; serveur de dev lancé, depuis PowerShell)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:5230/', ONLINE = process.argv.includes('--online');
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
const attends = (p, re, t = 10000) => p.waitForFunction((r) => new RegExp(r, 'i').test(document.body.innerText), { timeout: t, polling: 100 }, re).catch(async () => { throw new Error(`${etape} : « ${re} » jamais vu. Écran : ${(await p.evaluate(() => document.body.innerText)).slice(0, 400)}`); });
const clic = async (p, re, sel = 'button') => {
  await p.waitForFunction((r, s) => [...document.querySelectorAll(s)].some((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)), { timeout: 10000, polling: 100 }, re, sel).catch(async () => { throw new Error(`${etape} : bouton « ${re} » introuvable. Écran : ${(await p.evaluate(() => document.body.innerText)).slice(0, 400)}`); });
  await p.evaluate((r, s) => [...document.querySelectorAll(s)].find((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)).click(), re, sel);
};
const shot = async (p, nom) => { await p.bringToFront(); await sleep(500); await p.screenshot({ path: `.tmp/shots/soiree-${nom}.png` }); };
const verif = (ok, quoi) => { if (!ok) errors.push(`${etape} : ${quoi}`); };
try {
  const hote = (await b.pages())[0]; surveille(hote, 'écran'); await hote.setViewport({ width: 1366, height: 768 });
  await fetch(BASE).then((r) => r.text());
  etape = 'BlindBuzz';
  await hote.goto(`${BASE}#/host`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const ids = await hote.evaluate(async () => (await (await fetch('bank/bank.json')).json()).tracks.filter((t) => t.year && t.audio).slice(0, 2).map((t) => t.id));
  await hote.evaluate((ids) => {
    const now = Date.now(), base = { listenTime: 8, revealTime: 1, answerTime: 3, pointsRight: 2, pointsWrong: 0, typedScoring: 'rapidite', maxPoints: 10, scoresEvery: 0, volume: 0.1, teams: 0, specials: false, finalTriple: false, gages: false };
    localStorage.setItem('buzzik.tests', JSON.stringify([{ id: 's-blind', name: 'Soirée blind', trackIds: ids, createdAt: now, updatedAt: now, settings: { ...base, mode: 'buzzer' } }, { id: 's-time', name: 'Soirée time', trackIds: ids, createdAt: now, updatedAt: now, settings: { ...base, mode: 'ecrit', target: 'annee' } }]));
    localStorage.setItem('buzzik.apero.majeur', 'true');
  }, ids);
  await hote.goto(`${BASE}#/run/s-blind`); await attends(hote, 'Options de la partie');
  if (!ONLINE) await hote.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Mode test')).querySelector('input').click());
  await clic(hote, 'Ouvrir la salle'); await hote.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, '.lobby-pin b');
  const pin = await hote.$eval('.lobby-pin b', (e) => e.textContent);
  const tels = [];
  for (const nom of ['Alice', 'Bruno', 'Chloé']) {
    const ctx = ONLINE ? await b.createBrowserContext() : b;
    const p = await ctx.newPage(); surveille(p, nom); await p.setViewport({ width: 390, height: 800 });
    await p.goto(`${BASE}#/j/${pin}${ONLINE ? '' : '?l=1'}`, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, '.name-input');
    await p.evaluate(() => { window.__jamaisRecharge = true; });
    await p.$eval('.name-input', (e) => e.select()); await p.type('.name-input', nom); await clic(p, 'parti'); tels.push(p);
  }
  const [A, B, C] = tels;
  const tous = (f) => Promise.all(tels.map(f));
  await hote.waitForFunction(() => document.querySelectorAll('.lobby-player').length === 3, { timeout: 12000, polling: 100 });
  await clic(hote, 'Lancer le blind test'); await tous((p) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, '.buzzer', { timeout: 12000, polling: 100 }));
  await clic(hote, 'Terminer'); await attends(hote, 'Passer à ApéroBuzz');

  etape = 'passage à ApéroBuzz';
  await clic(hote, 'Passer à ApéroBuzz'); await attends(hote, 'Qui joue');
  await hote.waitForFunction(() => document.querySelectorAll('.ap-j.tel').length === 3, { timeout: 12000, polling: 100 });
  verif((await hote.evaluate(() => document.querySelector('.salle-bar b')?.textContent)) === pin, 'le code de la salle a changé');
  await tous((p) => attends(p, 'Tu es dans la salle')); await shot(hote, '1-apero-accueil'); await shot(A, '1-tel-attente');
  const jouer = async (id) => { etape = id; await hote.evaluate((x) => { location.hash = `#/apero/${x}`; }, id); await hote.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, `.ap-partie[data-jeu="${id}"]`); };

  await jouer('jamais'); await tous((p) => attends(p, "Je l'ai fait"));
  await shot(hote, '2-jamais'); await shot(A, '2-jamais-tel');
  await clic(A, "Je l'ai fait"); await attends(A, '1 réponse'); await clic(B, "Je l'ai fait"); await clic(C, 'Jamais', '.tel-choix button');
  await attends(hote, '2 sur 3'); await attends(hote, '2 personnes'); await shot(hote, '2-jamais-fin');
  const quiOui = await hote.evaluate(() => /Alice|Bruno/.test(document.querySelector('.ap-scene').innerText)); verif(!quiOui, 'des noms sont affichés alors que c\'est anonyme');
  await clic(A, 'Suivante'); await tous((p) => attends(p, "Je l'ai fait")); // le meneur passe à la suite depuis son téléphone

  await jouer('qui'); await tous((p) => clic(p, 'Bruno', '.tel-choix button')); await attends(hote, 'Bruno\\s*3'); await shot(hote, '3-qui');
  await jouer('preferes'); await clic(A, '', '.tel-choix button:first-child'); await shot(B, '4-preferes-tel'); await clic(B, '', '.tel-choix button:first-child'); await clic(C, '', '.tel-choix button:last-child');
  await attends(hote, 'moins nombreux'); await attends(hote, 'Chloé'); await shot(hote, '4-preferes');

  await jouer('intrus'); await clic(hote, 'Distribuer'); await attends(hote, 'Tour 1'); await tous((p) => attends(p, 'Touche pour voir'));
  await shot(hote, '5-intrus'); await tous((p) => clic(p, 'Touche pour voir', '.tel-prive')); await shot(A, '5-intrus-tel');
  const mots = await Promise.all(tels.map((p) => p.$eval('.tel-prive b', (e) => e.textContent)));
  verif(new Set(mots).size === 2, `il faut deux mots différents, reçu ${new Set(mots).size}`);
  verif(!(await hote.evaluate((m) => m.some((x) => document.body.innerText.includes(x)), mots)), 'un mot secret est visible sur le grand écran');
  const intrus = mots.findIndex((m) => mots.filter((x) => x === m).length === 1), nomIntrus = ['Alice', 'Bruno', 'Chloé'][intrus];
  await clic(hote, 'Passer au vote'); await tous((p) => clic(p, nomIntrus, '.tel-choix button')); await clic(hote, `Éliminer ${nomIntrus}`); await attends(hote, "était bien l'intrus"); await clic(hote, 'Continuer'); await attends(hote, 'Intrus démasqué'); await shot(hote, '5-intrus-fin');

  await jouer('curseur'); await sleep(600);
  let secret = 0; for (const p of tels) if (await p.$('.tel-prive')) { await p.$eval('.tel-prive', (e) => e.click()); secret = Number(await p.$eval('.tel-prive b', (e) => e.textContent)); await shot(p, '6-curseur-tel'); }
  verif(secret >= 1 && secret <= 10, 'nombre secret absent'); for (const p of tels) if (await p.$('.tel-dix')) await p.evaluate((n) => [...document.querySelectorAll('.tel-dix button')][n - 1].click(), secret);
  await attends(hote, `C'était ${secret}`); await attends(hote, 'distribue'); await shot(hote, '6-curseur');

  await jouer('chrono'); await tous((p) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, '.tel-buzz')); const bas = (p) => p.evaluate(() => document.querySelector('.tel-buzz').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await tous(bas); await sleep(700); await bas(A); await sleep(300); await bas(B); await sleep(300); await bas(C); await attends(hote, "d'écart"); await shot(hote, '7-chrono');

  await jouer('films'); await tous((p) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, '.tel-buzz')); await bas(B); await attends(hote, 'Bruno, quel est ce film'); await shot(hote, '8-films'); await clic(hote, 'Raté'); await bas(C); await attends(hote, 'Chloé, quel est ce film'); await clic(hote, 'Trouvé'); await attends(hote, 'Chloé distribue');

  await jouer('jumeaux'); await sleep(600); for (const p of tels) if (await p.$('.tel-saisie')) { await p.bringToFront(); await p.type('.tel-saisie input', 'Le Soleil'); await clic(p, 'Envoyer'); }
  await attends(hote, 'Le Soleil'); await shot(hote, '9-jumeaux'); await clic(hote, 'Pareil'); await attends(hote, 'Télépathie');

  await jouer('tournee'); await clic(hote, 'Courte'); await attends(A, 'Carte suivante'); await clic(A, 'Carte suivante');
  await hote.waitForFunction(() => parseFloat(document.querySelector('.ap-barre i').style.width) === 8, { timeout: 5000, polling: 100 });
  await jouer('roue'); await tous((p) => attends(p, 'Tout se passe sur le grand écran'));

  etape = 'TimeBuzz';
  await hote.evaluate(() => { location.hash = '#/run/s-time'; }); await clic(hote, 'Continuer avec la salle \\(3');
  await hote.waitForFunction(() => document.querySelectorAll('.lobby-player').length === 3, { timeout: 10000, polling: 100 });
  verif((await hote.$eval('.lobby-pin b', (e) => e.textContent)) === pin, 'le code a changé en TimeBuzz'); await tous((p) => attends(p, 'TimeBuzz'));
  await clic(hote, 'Lancer'); await tous((p) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: 12000, polling: 100 }, '.phase-listen', { timeout: 12000, polling: 100 }));

  etape = 'page de l\'écran rechargée en pleine partie';
  await hote.reload({ waitUntil: 'domcontentloaded' }); await clic(hote, 'Reprendre la partie'); await attends(hote, 'Pause');
  verif((await hote.evaluate(() => document.querySelector('.stage-pin .pin').textContent)) === pin, 'le code a changé après rechargement');
  verif((await hote.evaluate(() => document.querySelectorAll('.strip > *').length)) === 3, 'joueurs perdus après rechargement');
  await clic(hote, 'Reprendre'); await clic(hote, 'Terminer'); await attends(hote, 'Retour à mes blind tests'); await clic(hote, 'Retour à mes blind tests'); await tous((p) => attends(p, 'Tu es dans la salle'));

  etape = 'fin de soirée';
  verif((await Promise.all(tels.map((p) => p.evaluate(() => window.__jamaisRecharge === true)))).every(Boolean), 'un téléphone a dû être rechargé');
  await clic(hote, 'Salle', '.salle-bar'); await shot(hote, '10-salle'); await clic(hote, 'Terminer la soirée'); await tous((p) => attends(p, 'La soirée est terminée'));
  console.log('soirée complète : OK, salle', pin);
} catch (e) {
  errors.push(`${etape} : ${e.message} ${(e.stack ?? '').match(/e2e-soiree\.mjs:\d+/)?.[0] ?? ''}`);
  for (const p of await b.pages()) console.log('   écran :', (await p.evaluate(() => document.body.innerText).catch(() => '?')).replace(/\s+/g, ' ').slice(0, 260));
}
await b.close();
if (errors.length) { console.log(`ERREURS (${new Set(errors).size})`); [...new Set(errors)].forEach((e) => console.log(' -', e)); process.exit(1); }
console.log('aucune erreur');
