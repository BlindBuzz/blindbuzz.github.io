// Tournoi de QuizzBuzz avec 4 téléphones : buzz -> barrage (égalité) -> 4 à la suite (arbitre = la personne sortie) -> finale -> podium -> rejouer.
// Captures : .tmp/shots/tournoi-*.png. Usage : node tests/e2e-tournoi.mjs (serveur de dev lancé, depuis PowerShell, 1 min environ)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:5230/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('.tmp/shots', { recursive: true });
const CAP = process.argv.includes('--cap'); // --cap : seulement l'épreuve du buzz avec un cap de 6 points
const errors = []; let etape = '';
const b = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const surveille = (p, nom) => {
  p.on('pageerror', (e) => errors.push(`${etape} ${nom} : ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load/.test(m.text())) errors.push(`${etape} ${nom} : ${m.text().slice(0, 200)}`); });
  p.on('dialog', (d) => d.accept());
};
const texte = (p) => p.evaluate(() => document.body.innerText);
const attends = (p, re, t = 15000) => p.waitForFunction((r) => new RegExp(r, 'i').test(document.body.innerText), { timeout: t, polling: 60 }, re).catch(async () => { throw new Error(`« ${re} » jamais vu. Écran : ${(await texte(p)).slice(0, 400)}`); });
const voit = (p, sel, t = 15000) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: t, polling: 60 }, sel).catch(async () => { throw new Error(`${sel} jamais vu. Écran : ${(await texte(p)).slice(0, 400)}`); });
const clic = async (p, re, sel = 'button') => {
  await p.waitForFunction((r, s) => [...document.querySelectorAll(s)].some((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)), { timeout: 12000, polling: 60 }, re, sel).catch(async () => { throw new Error(`bouton « ${re} » introuvable. Écran : ${(await texte(p)).slice(0, 400)}`); });
  await p.evaluate((r, s) => [...document.querySelectorAll(s)].find((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)).click(), re, sel);
};
const shot = async (p, nom) => { await p.bringToFront(); await sleep(450); await p.screenshot({ path: `.tmp/shots/tournoi-${nom}.png` }); };
const verif = (ok, quoi) => { if (!ok) errors.push(`${etape} : ${quoi}`); };
const buzze = (p) => p.evaluate(() => { const x = document.querySelector('.buzzer'); x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); x.click(); });
try {
  const hote = (await b.pages())[0]; surveille(hote, 'écran'); await hote.setViewport({ width: 1366, height: 768 });
  const trouve = async (p) => { await voit(p, '.phase-listen .buzzer:not(:disabled)', 20000); await buzze(p); await clic(p, 'voir la réponse'); await clic(p, 'Oui'); await voit(hote, '.reveal'); };
  etape = 'accueil';
  await hote.goto(`${BASE}#/quizz`, { waitUntil: 'domcontentloaded', timeout: 60000 }); await voit(hote, '.qz-theme', 60000);
  await clic(hote, 'Tournoi', '.seg-btn'); await clic(hote, '^10$', '.seg-btn'); await clic(hote, 'Histoire de France', '.qz-theme');
  verif((await hote.$$('.qz-epreuve.on')).length === 3, 'le tournoi joue les trois épreuves'); await shot(hote, '01-accueil');
  verif(await hote.evaluate(() => /9 pts/.test(document.querySelector('.qz-cap .seg-btn.on')?.textContent ?? '')), 'cap de 9 points par défaut');
  if (CAP) await clic(hote, 'Sans cap', '.qz-cap .seg-btn').then(() => clic(hote, '6 pts', '.qz-cap .seg-btn'));
  await clic(hote, 'Jouer', '.qz-barre button'); await attends(hote, 'Options de la partie'); verif(!/équipes/i.test(await texte(hote)), 'pas d\'équipes en tournoi'); await shot(hote, '02-options');
  await hote.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Mode test')).querySelector('input').click());
  await clic(hote, 'Ouvrir la salle'); await voit(hote, '.lobby-pin b');
  const pin = await hote.$eval('.lobby-pin b', (e) => e.textContent);
  const tels = {};
  for (const nom of ['Alice', 'Bruno', 'Chloé', 'David']) {
    const p = await b.newPage(); surveille(p, nom); await p.setViewport({ width: 390, height: 800 });
    await p.goto(`${BASE}#/j/${pin}?l=1`, { waitUntil: 'domcontentloaded' }); await voit(p, '.name-input');
    await p.$eval('.name-input', (e) => e.select()); await p.type('.name-input', nom); await clic(p, 'parti'); tels[nom] = p;
    if (nom === 'Alice') { await voit(hote, '.lobby-player'); verif(await hote.evaluate(() => [...document.querySelectorAll('button')].find((x) => /Lancer le tournoi/.test(x.textContent))?.disabled), 'seul, on ne lance pas de tournoi'); }
  }
  const { Alice: A, Bruno: B, Chloé: C, David: D } = tels;
  await hote.waitForFunction(() => document.querySelectorAll('.lobby-player').length === 4, { timeout: 12000, polling: 100 });
  await shot(hote, '03-salle'); await clic(hote, 'Lancer le tournoi');

  etape = 'buzz'; await attends(hote, '4 en course : les 3 meilleurs'); await shot(hote, '04-annonce'); await shot(A, '04-annonce-tel');
  if (CAP) {
    etape = 'cap'; await attends(A, '6 points, tu es qualifié');
    const place = () => A.evaluate(() => /place est assurée/.test(document.body.innerText));
    for (let i = 0; i < 6 && !(await place()); i++) { await trouve(A); await sleep(300); if (await place()) break; await clic(hote, 'Suivant'); }
    await attends(hote, 'place assurée pour la suite'); await shot(hote, '20-cap'); await shot(A, '20-cap-tel');
    await clic(hote, 'Suivant'); await voit(B, '.phase-listen .buzzer', 20000); verif(!(await A.$('.buzzer')), 'Alice qualifiée ne buzze plus'); await attends(A, 'Ta place est assurée');
    await attends(hote, '1 / 3 places prises'); await shot(hote, '21-cap-question'); await shot(A, '21-cap-attend');
    throw new Error('FIN-CAP');
  }
  await trouve(A); await clic(hote, 'Suivant'); await trouve(B);
  // Chloé et David à zéro : barrage pour la dernière place
  for (let i = 0; i < 80 && !/Barrage !/.test(await texte(hote)); i++) { await clic(hote, 'Révéler|Suivant'); await sleep(150); }
  etape = 'barrage'; await attends(hote, 'Égalité entre'); await attends(D, 'Tu joues ta place'); await attends(A, 'place est assurée'); await shot(hote, '05-barrage'); await shot(D, '05-barrage-tel');
  await clic(hote, 'Suivant'); await voit(D, '.phase-listen .buzzer', 15000); verif(!(await A.$('.buzzer')), 'Alice ne joue pas le barrage'); await shot(hote, '06-barrage-question'); await shot(A, '06-barrage-regarde');
  await trouve(D); await clic(hote, 'Suivant');
  etape = 'verdict 1'; await attends(hote, 'Sort du tournoi'); await attends(C, 'tournoi s.arrête ici'); await attends(A, 'Tu continues'); await shot(hote, '07-verdict'); await shot(C, '07-verdict-sorti'); await shot(A, '07-verdict-continue');
  await clic(hote, 'Suivant'); etape = '4 à la suite'; await attends(hote, '3 en course : les 2 meilleurs'); await attends(C, 'arbitre'); await shot(hote, '08-annonce-suite'); await shot(C, '08-annonce-sorti'); await clic(hote, 'Suivant');
  const joue = [];
  for (let tour = 0; tour < 3; tour++) {
    await voit(hote, '.qz-mini', 20000); let qui; for (let k = 0; k < 60 && !qui; k++) { for (const [n, p] of Object.entries(tels)) if (await p.$('.qz-mini')) qui = [n, p]; if (!qui) await sleep(100); }
    joue.push(qui[0]); await qui[1].evaluate(() => document.querySelector('.qz-mini:not(:disabled)').click());
    await voit(hote, '.qz-serie', 12000); await voit(C, '.judge-btns', 6000); if (!tour) { await shot(C, '09-arbitre-sorti'); await shot(hote, '09-serie'); }
    // Alice 0, Bruno 1, David 2 : Alice sort
    for (let k = 0; k < { Alice: 0, Bruno: 1, David: 2 }[qui[0]]; k++) {
      await C.waitForFunction(() => { const x = document.querySelector('.judge-btns button'); return x && !x.disabled; }, { timeout: 8000, polling: 50 });
      const q = await hote.$eval('.qz-serie .qz-question', (e) => e.textContent); await C.evaluate(() => document.querySelector('.judge-btns button').click());
      await hote.waitForFunction((x) => document.querySelector('.qz-serie .qz-question')?.textContent !== x, { timeout: 6000, polling: 50 }, q);
    }
    await clic(hote, 'Finir ce tour'); await attends(hote, '\\+\\d+ point|0 point'); await clic(hote, 'Suivant');
  }
  verif(joue.sort().join() === 'Alice,Bruno,David', `seules les personnes en course jouent, vu ${joue}`);
  etape = 'verdict 2'; await attends(hote, '2 places pour la suite'); await attends(A, 'tournoi s.arrête ici'); await shot(hote, '10-verdict-2'); await clic(hote, 'Suivant');
  etape = 'finale'; await attends(hote, 'La finale'); await attends(hote, 'contre'); await shot(hote, '11-finale'); await shot(B, '11-finale-tel'); await clic(hote, 'Suivant');
  await voit(B, '.phase-listen .buzzer', 20000); await voit(D, '.phase-listen .buzzer'); verif(!(await A.$('.buzzer')) && !(await C.$('.buzzer')), 'seuls les deux finalistes ont un buzzer'); await shot(hote, '12-finale-question');
  await trouve(B);
  for (let i = 0; i < 80 && !/Fin du tournoi/.test(await texte(hote)); i++) { await clic(hote, 'Révéler|Suivant').catch(() => {}); await sleep(150); }
  etape = 'fin'; await attends(hote, 'Fin du tournoi'); await attends(B, 'Tu gagnes le tournoi'); await attends(D, 'En finale'); await sleep(4200); await shot(hote, '13-podium'); await shot(B, '13-podium-tel'); await shot(C, '13-fin-sorti');
  verif(/Bruno[\s\S]*Victoire/.test(await texte(hote)), 'Bruno doit gagner');
  await clic(hote, 'Rejouer'); await attends(hote, 'Lancer le tournoi'); await clic(hote, 'Lancer le tournoi'); await attends(hote, '4 en course'); await attends(C, '4 en course');
  console.log('Tournoi QuizzBuzz : OK');
} catch (e) {
  if (e.message === 'FIN-CAP') { console.log('Cap de points : OK'); await b.close(); if (errors.length) { console.log(errors.join('\n')); process.exit(1); } console.log('aucune erreur'); process.exit(0); }
  errors.push(`${etape} : ${e.message} ${(e.stack ?? '').match(/e2e-tournoi\.mjs:\d+/)?.[0] ?? ''}`);
  for (const [i, p] of (await b.pages()).entries()) { console.log('   écran :', (await texte(p).catch(() => '?')).replace(/\s+/g, ' ').slice(0, 260)); await p.screenshot({ path: `.tmp/shots/tournoi-err${i}.png` }).catch(() => {}); }
}
await b.close();
if (errors.length) { console.log(`ERREURS (${new Set(errors).size})`); [...new Set(errors)].forEach((e) => console.log(' -', e)); process.exit(1); }
console.log('aucune erreur');
