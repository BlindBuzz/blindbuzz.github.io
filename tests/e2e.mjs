// Partie complète automatisée : un grand écran + 2 téléphones, en mode test local (BroadcastChannel) ou Supabase.
// Usage : node tests/e2e.mjs [url] [--supabase]     (serveur de dev lancé : entrée « buzzik » du launch.json, port 5230)
// Joue 3 musiques en mode buzzer (bonne réponse, mauvaise puis bonne, personne) puis 3 en mode écrit.
// Captures dans .tmp/shots/
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = (process.argv.slice(2).find((a) => !a.startsWith('--')) || 'http://localhost:5230/').replace(/#.*$/, '');
const LOCAL = !process.argv.includes('--supabase');
const OUT = '.tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const wf = (p, fn, opts = {}, ...a) => p.waitForFunction(fn, { polling: 150, timeout: 20000, ...opts }, ...a);
const phase = (p) => p.evaluate(() => document.querySelector('.app')?.dataset.phase);
const waitPhase = (p, ph, timeout = 20000) => wf(p, (ph) => document.querySelector('.app')?.dataset.phase === ph, { timeout }, ph);
async function clickText(p, text, sel = 'button') {
  const ok = await p.evaluate((text, sel) => {
    const el = [...document.querySelectorAll(sel)].find((b) => b.textContent.includes(text) && !b.disabled);
    if (el) { el.click(); return true; }
    return false;
  }, text, sel);
  if (!ok) throw new Error(`Bouton introuvable : ${text}`);
}
const shot = async (p, name) => { await p.bringToFront(); await sleep(500); await p.screenshot({ path: `${OUT}/${name}.png` }); };

const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
const watch = (p, who) => {
  p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(`${who} console: ${m.text()}`); });
};

async function game(mode) {
  const ctx = await browser.createBrowserContext();
  const host = await ctx.newPage();
  watch(host, `écran(${mode})`);
  await host.setViewport({ width: 1366, height: 768 });
  await host.goto(`${BASE}#/host`, { waitUntil: 'networkidle0' });
  const bank = await host.evaluate(async () => (await (await fetch('bank/bank.json')).json()).tracks);
  const ids = bank.slice(0, 3).map((t) => t.id);
  const id = `e2e-${mode}`;
  await host.evaluate((id, ids, mode) => {
    const now = Date.now();
    localStorage.setItem('buzzik.tests', JSON.stringify([{ id, name: `Test ${mode}`, trackIds: ids, createdAt: now, updatedAt: now,
      settings: { mode, listenTime: mode === 'buzzer' ? 8 : 6, revealTime: 2, answerTime: 3, pointsRight: 2, pointsWrong: 0, typedScoring: 'rapidite', maxPoints: 10, showWrong: true, scoresEvery: 2, volume: 0.5 } }]));
  }, id, ids, mode);
  await host.goto(`${BASE}#/run/${id}`, { waitUntil: 'networkidle0' });
  await wf(host, () => document.body.innerText.includes('Options de la partie'));
  if (LOCAL) await host.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Mode test'))?.querySelector('input')?.click());
  await clickText(host, 'Ouvrir la salle');
  await host.waitForSelector('.lobby-pin b');
  const pin = await host.$eval('.lobby-pin b', (e) => e.textContent);
  console.log(`[${mode}] PIN ${pin}`);

  const players = [];
  for (const name of ['Alice', 'Bob']) {
    const p = await ctx.newPage();
    watch(p, name);
    await p.setViewport({ width: 390, height: 800 });
    await p.goto(`${BASE}#/j/${pin}${LOCAL ? '?l=1' : ''}`, { waitUntil: 'networkidle0' });
    await p.waitForSelector('.name-input');
    await p.focus('.name-input');
    await p.keyboard.down('Control'); await p.keyboard.press('KeyA'); await p.keyboard.up('Control');
    await p.keyboard.press('Backspace');
    await p.type('.name-input', name);
    await clickText(p, "C'est parti");
    players.push(p);
  }
  await wf(host, () => document.querySelectorAll('.lobby-player').length === 2);
  await shot(host, `${mode}-0-salle`);
  await shot(players[0], `${mode}-0-tel-salle`);
  await host.bringToFront();
  await clickText(host, 'Lancer le blind test');
  const [A, B] = players;

  if (mode === 'buzzer') {
    // musique 1 : Alice buzze et a bon
    await waitPhase(A, 'listen');
    await shot(host, 'buzzer-1-ecoute');
    await shot(A, 'buzzer-1-tel-buzzer');
    await A.evaluate(() => document.querySelector('.buzzer').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await waitPhase(host, 'buzz');
    await shot(host, 'buzzer-2-buzz');
    await wf(A, () => document.body.innerText.includes('voir la réponse'));
    await shot(A, 'buzzer-2-tel-parle');
    await shot(B, 'buzzer-2-tel-autre');
    await clickText(A, 'voir la réponse');
    await wf(A, () => document.body.innerText.includes('Tu avais bon'));
    await shot(A, 'buzzer-3-tel-reponse');
    await clickText(A, 'Oui');
    await waitPhase(host, 'reveal');
    await shot(host, 'buzzer-4-fiche');
    // musique 2 : Bob buzze, a faux, puis Alice trouve
    await waitPhase(B, 'listen');
    await B.evaluate(() => document.querySelector('.buzzer').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await waitPhase(B, 'buzz');
    await clickText(B, 'voir la réponse');
    await wf(B, () => document.body.innerText.includes('Tu avais bon'));
    await clickText(B, 'Non');
    await waitPhase(B, 'listen');
    await wf(B, () => document.body.innerText.includes('Bloqué'));
    await shot(B, 'buzzer-5-tel-bloque');
    await A.evaluate(() => document.querySelector('.buzzer').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await waitPhase(host, 'buzz');
    await host.bringToFront();
    await clickText(host, 'Bonne réponse'); // l'animateur valide à la place du joueur
    await waitPhase(host, 'reveal');
    // classement toutes les 2 musiques
    await waitPhase(host, 'scores');
    await shot(host, 'buzzer-6-classement');
    // musique 3 : personne ne buzze
    await waitPhase(host, 'reveal', 30000);
    await waitPhase(host, 'end', 15000);
    await shot(host, 'buzzer-7-fin');
    await shot(A, 'buzzer-7-tel-fin');
    const scores = await host.evaluate(() => [...document.querySelectorAll('.podium-col')].map((c) => c.innerText.replace(/\n/g, ' ')));
    console.log('[buzzer] podium', scores);
    if (!scores.some((s) => s.includes('Alice') && s.includes('4 pts'))) throw new Error('Alice devrait avoir 4 pts');
  } else {
    const t1 = bank[0];
    await waitPhase(A, 'listen');
    // Bob se trompe (affiché à l'écran), Alice trouve avec une faute, Bob trouve ensuite
    await B.type('.type-input', 'Une mauvaise réponse');
    await B.keyboard.press('Enter');
    await sleep(900);
    await A.type('.type-input', t1.title.toLowerCase().replace(/e/, 'é'));
    await A.keyboard.press('Enter');
    await wf(A, () => document.body.innerText.includes('Trouvé'));
    await shot(host, 'ecrit-1-ecoute');
    await shot(A, 'ecrit-1-tel-trouve');
    await shot(B, 'ecrit-1-tel-faux');
    await B.type('.type-input', t1.title);
    await B.keyboard.press('Enter');
    await waitPhase(host, 'reveal'); // tout le monde a trouvé -> révélation tout de suite
    await shot(host, 'ecrit-2-fiche');
    await waitPhase(host, 'end', 40000);
    await shot(host, 'ecrit-3-fin');
    const scores = await host.evaluate(() => [...document.querySelectorAll('.podium-col')].map((c) => c.innerText.replace(/\n/g, ' ')));
    console.log('[ecrit] podium', scores);
  }
  await ctx.close();
}

try {
  await game('buzzer');
  await game('ecrit');
} catch (e) {
  console.error('ÉCHEC', e.message);
  process.exitCode = 1;
} finally {
  if (errors.length) { console.log('Erreurs :'); errors.forEach((e) => console.log(' -', e)); process.exitCode = 1; }
  await browser.close();
}
