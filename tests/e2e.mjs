// Partie complète automatisée : un grand écran + 2 téléphones, en mode test local (BroadcastChannel) ou Supabase.
// Usage : node tests/e2e.mjs [url] [--supabase]     (serveur de dev lancé : entrée « buzzik » du launch.json, port 5230)
// Joue 3 musiques en mode buzzer (bonne réponse, mauvaise puis bonne, personne) puis 3 en mode écrit,
// puis une partie en équipes pilotée par la télécommande (trophées, gage, réactions, classement de la soirée).
// Les manches spéciales sont désactivées (specials:false) pour que la partie reste déterministe.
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
const wf = (p, fn, opts = {}, ...a) => p.waitForFunction(fn, { polling: 150, timeout: 20000, ...opts }, ...a).catch((e) => { throw new Error(`${e.message} : ${String(fn).replace(/\s+/g, ' ').slice(0, 140)}`); });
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
  host.on('dialog', (d) => d.accept());
  await host.setViewport({ width: 1366, height: 768 });
  await host.goto(`${BASE}#/host`, { waitUntil: 'networkidle0' });
  const bank = await host.evaluate(async () => (await (await fetch('bank/bank.json')).json()).tracks);
  const ids = bank.slice(0, 3).map((t) => t.id);
  const id = `e2e-${mode}`;
  await host.evaluate((id, ids, mode) => {
    const now = Date.now();
    localStorage.setItem('buzzik.tests', JSON.stringify([{ id, name: `Test ${mode}`, trackIds: ids, createdAt: now, updatedAt: now,
      gen: { filters: { categories: [], difficulties: [], keywords: [] }, count: 3 },
      settings: { mode, listenTime: mode === 'buzzer' ? 8 : 6, revealTime: 2, answerTime: 3, pointsRight: 2, pointsWrong: 0, typedScoring: 'rapidite', maxPoints: 10, showWrong: true, scoresEvery: 2, volume: 0.5, teams: 0, specials: false, finalTriple: true, gages: true } }]));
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

    // ----- rejouer : mêmes joueurs, NOUVELLES musiques (le blind test a des critères de tirage `gen`) -----
    await clickText(host, 'Rejouer avec les mêmes joueurs');
    await waitPhase(host, 'lobby');
    await wf(host, () => document.querySelectorAll('.lobby-player').length === 2);
    await wf(A, () => document.body.innerText.includes('Tu es dans la partie'));
    await shot(host, 'buzzer-8-rejouer-salle');
    await clickText(host, 'Lancer le blind test');
    await waitPhase(host, 'listen');
    const again = await host.evaluate(() => JSON.parse(localStorage.getItem('buzzik.game')).s.trackIds);
    if (again.length !== 3 || again.some((x) => ids.includes(x))) throw new Error(`Rejouer devrait tirer 3 autres musiques : ${again} / ${ids}`);
    console.log('[buzzer] rejouer : nouvelles musiques', again.join(', '));
    await clickText(host, 'Terminer');
    await waitPhase(host, 'end');

    // ----- changer de thème depuis l'écran de fin : joueurs gardés, nom du thème, même adresse de partie -----
    const hashBefore = await host.evaluate(() => location.hash);
    await clickText(host, 'Changer de thème');
    await wf(host, () => !!document.querySelector('.modal .theme-main'));
    await shot(host, 'buzzer-9-changer-theme');
    await clickText(host, 'Tout mélangé', '.modal .theme-main');
    await waitPhase(host, 'lobby');
    await wf(host, () => document.querySelectorAll('.lobby-player').length === 2 && document.querySelector('.stage-title')?.textContent === 'Tout mélangé');
    if ((await host.evaluate(() => location.hash)) !== hashBefore) throw new Error("L'adresse de la partie ne doit pas changer");
    await wf(A, () => document.body.innerText.includes('Tu es dans la partie'));
    

    // ----- depuis la salle d'attente, en partie sans fin : l'étiquette « ce qu'on cherche » (catégories mélangées) -----
    await clickText(host, 'Changer de thème');
    await clickText(host, '∞', '.modal .seg-btn');
    await clickText(host, 'Tout mélangé', '.modal .theme-main');
    await wf(host, () => document.querySelectorAll('.lobby-player').length === 2 && document.querySelector('.stage-title')?.textContent === 'Tout mélangé');
    await clickText(host, 'Lancer le blind test');
    await waitPhase(host, 'listen');
    await wf(host, () => !!document.querySelector('.stage-main .hint-pill'));
    await wf(A, () => !!document.querySelector('.phone-main .hint-pill'));
    await shot(host, 'buzzer-10-etiquette');
    await shot(A, 'buzzer-10-tel-etiquette');
    console.log('[buzzer] étiquette :', await host.$eval('.stage-main .hint-pill', (e) => e.textContent));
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


// ---------- équipes + télécommande + trophées + gage + réactions ----------
async function teamsGame() {
  const mode = 'equipes';
  const ctx = await browser.createBrowserContext();
  const host = await ctx.newPage();
  watch(host, 'écran(équipes)');
  host.on('dialog', (d) => d.accept());
  await host.setViewport({ width: 1366, height: 768 });
  await host.goto(`${BASE}#/host`, { waitUntil: 'networkidle0' });
  const bank = await host.evaluate(async () => (await (await fetch('bank/bank.json')).json()).tracks);
  const ids = bank.slice(0, 3).map((t) => t.id);
  await host.evaluate((id, ids) => {
    const now = Date.now();
    localStorage.removeItem('buzzik.soiree');
    localStorage.setItem('buzzik.tests', JSON.stringify([{ id, name: 'Test équipes', trackIds: ids, createdAt: now, updatedAt: now,
      settings: { mode: 'buzzer', listenTime: 8, revealTime: 2, answerTime: 3, pointsRight: 2, pointsWrong: 0, scoresEvery: 0, volume: 0.5, teams: 2, specials: false, finalTriple: true, gages: true } }]));
  }, 'e2e-equipes', ids);
  await host.goto(`${BASE}#/run/e2e-equipes`, { waitUntil: 'networkidle0' });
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
  const [A, B] = players;
  await wf(host, () => document.querySelectorAll('.team-col .lobby-player').length === 2);
  // Bob choisit l'équipe Rouge (comme Alice), puis l'animateur mélange : une équipe chacun
  await wf(B, () => document.querySelectorAll('.team-btn').length === 2);
  await shot(B, 'equipes-0-tel-choix');
  await B.evaluate(() => document.querySelectorAll('.team-btn')[0].click());
  await wf(host, () => [...document.querySelectorAll('.team-col')][0]?.querySelectorAll('.lobby-player').length === 2);
  await clickText(host, 'Mélanger les équipes');
  await wf(host, () => [...document.querySelectorAll('.team-col')].every((c) => c.querySelectorAll('.lobby-player').length === 1));
  await shot(host, 'equipes-0-salle');
  // réaction emoji d'un téléphone
  await A.evaluate(() => document.querySelector('.react-bar button').click());
  await wf(host, () => document.querySelectorAll('.react-float').length === 1);
  await shot(host, 'equipes-0-reaction');

  // la télécommande (adresse donnée par la fenêtre de l'écran)
  await clickText(host, 'Télécommande');
  await host.waitForSelector('.modal a[href*="#/r/"]');
  const remoteHref = await host.$eval('.modal a[href*="#/r/"]', (a) => a.href);
  const remoteUrl = BASE + remoteHref.slice(remoteHref.indexOf('#')); // l'adresse du QR peut être celle du Wi-Fi : autre origine, pas de BroadcastChannel
  if (!/#\/r\/\d{6}\?k=[a-z0-9]{16}&l=1$/.test(remoteUrl)) throw new Error(`Adresse de télécommande inattendue : ${remoteUrl}`);
  await host.keyboard.press('Escape');
  await host.evaluate(() => [...document.querySelectorAll('.modal button')].find((b) => b.textContent.includes('Fermer'))?.click());
  const R = await ctx.newPage();
  watch(R, 'télécommande');
  R.on('dialog', (d) => d.accept());
  await R.setViewport({ width: 390, height: 800 });
  await R.goto(remoteUrl, { waitUntil: 'networkidle0' });
  await wf(R, () => document.body.innerText.includes('Lancer'));
  await shot(R, 'equipes-1-remote-salle');
  await clickText(R, 'Lancer');
  for (let i = 0; i < 2; i++) {
    await waitPhase(A, 'listen');
    await wf(R, (t) => document.querySelector('.remote-answer')?.textContent.includes(t), {}, bank[i].title);
    if (i === 0) await shot(R, 'equipes-2-remote-ecoute');
    await A.evaluate(() => document.querySelector('.buzzer').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await wf(R, () => document.body.innerText.includes('a buzzé'));
    if (i === 0) await shot(R, 'equipes-3-remote-buzz');
    await clickText(R, 'Bonne réponse');
    await waitPhase(host, 'reveal');
    if (i === 0) {
      await clickText(host, 'Erreur');
      await wf(host, () => !!document.querySelector('.modal textarea'));
      await shot(host, 'equipes-4-erreur');
      await clickText(host, 'Mauvais titre');
      await clickText(host, 'Envoyer');
      await wf(host, () => document.body.innerText.includes("c'est noté"));
      await wf(host, () => !document.querySelector('.modal-back'), { timeout: 5000 });
    }
  }
  // dernière musique d'une partie finie : « Finale : points ×3 » annoncée en grand
  await waitPhase(host, 'intro');
  await wf(host, () => document.querySelector('.special-banner')?.textContent.includes('Finale'));
  await shot(host, 'equipes-4b-finale');
  await shot(A, 'equipes-4b-tel-finale');
  await waitPhase(A, 'listen');
  await wf(A, () => document.querySelector('.special-badge')?.textContent.includes('Finale'));
  await clickText(R, 'Terminer');
  await waitPhase(host, 'end');
  await wf(host, () => document.querySelectorAll('.podium-col').length >= 1 && document.querySelectorAll('.team-row').length === 2);
  await shot(host, 'equipes-5-fin');
  await shot(A, 'equipes-5-tel-fin');
  await clickText(host, 'Les trophées');
  await wf(host, () => document.querySelectorAll('.trophy-card').length >= 2);
  await host.bringToFront(); // les animations des onglets en arrière-plan sont à l'arrêt
  await sleep(4000);
  await shot(host, 'equipes-6-trophees');
  await clickText(host, 'Le gage');
  await wf(host, () => document.querySelector('.slot.done'), { timeout: 8000 });
  await shot(host, 'equipes-7-gage');
  const gage1 = await host.$eval('.slot-row.mid', (e) => e.textContent);
  await clickText(host, 'Autre gage');
  await wf(host, (g) => document.querySelector('.slot.done')?.querySelector('.slot-row.mid')?.textContent !== g, { timeout: 8000 }, gage1);
  await clickText(host, 'Classement de la soirée');
  await wf(host, () => document.querySelector('.modal')?.textContent.includes('1 partie'));
  await shot(host, 'equipes-8-soiree');
  await ctx.close();
}

// ---------- TimeBuzz : l'œuvre est affichée, chacun tape UNE année ----------
async function timeGame() {
  const ctx = await browser.createBrowserContext();
  const host = await ctx.newPage();
  watch(host, 'écran(time)');
  host.on('dialog', (d) => d.accept());
  await host.setViewport({ width: 1366, height: 768 });
  await host.goto(`${BASE}#/host`, { waitUntil: 'networkidle0' });
  const bank = await host.evaluate(async () => (await (await fetch('bank/bank.json')).json()).tracks);
  const withYear = bank.filter((t) => t.year);
  const ids = withYear.slice(0, 3).map((t) => t.id);
  const t1 = withYear[0];
  await host.evaluate((id, ids) => {
    const now = Date.now();
    localStorage.setItem('buzzik.tests', JSON.stringify([{ id, name: 'Test TimeBuzz', trackIds: ids, createdAt: now, updatedAt: now,
      settings: { target: 'annee', mode: 'ecrit', listenTime: 8, revealTime: 8, answerTime: 3, pointsRight: 2, pointsWrong: 0, typedScoring: 'rapidite', maxPoints: 10, showWrong: true, scoresEvery: 0, volume: 0.5, teams: 0, specials: false, finalTriple: true, gages: true } }]));
  }, 'e2e-time', ids);
  await host.goto(`${BASE}#/run/e2e-time`, { waitUntil: 'networkidle0' });
  await wf(host, () => document.body.innerText.includes('Options de la partie'));
  if (LOCAL) await host.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Mode test'))?.querySelector('input')?.click());
  await clickText(host, 'Ouvrir la salle');
  await host.waitForSelector('.lobby-pin b');
  const pin = await host.$eval('.lobby-pin b', (e) => e.textContent);
  console.log(`[time] PIN ${pin}`);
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
  const [A, B] = players;
  await wf(host, () => document.querySelectorAll('.lobby-player').length === 2);
  await shot(host, 'time-0-salle');
  await host.bringToFront();
  await clickText(host, 'Lancer le blind test');

  // musique 1 : l'œuvre est visible dès l'écoute, sans l'année
  await waitPhase(A, 'listen');
  await wf(host, () => !!document.querySelector('.shown-zone .work-title'));
  await wf(A, () => !!document.querySelector('.shown-row .work-title') && !!document.querySelector('.type-input'));
  if ((await host.$eval('.stage-top .logo', (e) => e.textContent)) !== 'TimeBuzz') throw new Error('Le logo devrait être TimeBuzz');
  if (await host.evaluate(() => !!document.querySelector('.shown-zone .work-year'))) throw new Error("L'année ne doit pas être affichée pendant l'écoute");
  const attrs = await A.$eval('.type-input', (e) => [e.getAttribute('inputmode'), e.getAttribute('maxlength'), e.getAttribute('placeholder')]);
  if (attrs[0] !== 'numeric' || attrs[1] !== '4') throw new Error(`Champ année inattendu : ${attrs}`);
  await new Promise((r) => setTimeout(r, 2200)); // animations du titre
  await shot(host, 'time-1-ecoute');
  await shot(A, 'time-1-tel-ecoute');

  // Alice : l'année exacte ; Bob : un an de plus. Une seule réponse chacun.
  await A.type('.type-input', String(t1.year));
  await A.keyboard.press('Enter');
  await wf(A, () => document.body.innerText.includes('Réponse enregistrée'));
  if (await A.evaluate(() => !!document.querySelector('.type-input'))) throw new Error('Alice ne doit plus pouvoir changer sa réponse');
  await wf(host, () => document.querySelector('.answered-count')?.textContent.includes('1 / 2'));
  if (await host.evaluate(() => document.querySelectorAll('.wrong').length)) throw new Error("Les années tapées ne doivent pas s'afficher en bulles");
  await shot(host, 'time-2-un-a-repondu');
  await shot(A, 'time-2-tel-enregistre');
  await B.type('.type-input', String(t1.year + 1));
  await B.keyboard.press('Enter');
  await waitPhase(host, 'reveal'); // tout le monde a répondu -> révélation rapide
  await wf(host, () => document.querySelectorAll('.year-row').length === 2);
  await host.bringToFront(); // une page en arrière-plan ne joue pas les animations
  await new Promise((r) => setTimeout(r, 2200)); // animations du titre
  await shot(host, 'time-3-fiche');
  await wf(A, () => !!document.querySelector('.year-mine'));
  await shot(A, 'time-3-tel-fiche');
  const hostYear = await host.$eval('.reveal .work-year', (e) => e.textContent);
  if (hostYear !== String(t1.year)) throw new Error(`La fiche devrait montrer ${t1.year}, pas ${hostYear}`);
  const pts = await host.$$eval('.year-row .yr-pts', (els) => els.map((e) => Number(e.textContent.replace('+', ''))));
  console.log('[time] points (Alice, Bob)', pts);
  if (!(pts[0] > pts[1] && pts[1] > 0)) throw new Error(`Alice (année exacte) devrait avoir plus que Bob, tous deux > 0 : ${pts}`);

  await clickText(host, 'Terminer');
  await waitPhase(host, 'end');
  await shot(host, 'time-4-fin');
  const scores = await host.evaluate(() => [...document.querySelectorAll('.podium-col')].map((c) => c.innerText.replace(/\n/g, ' ')));
  console.log('[time] podium', scores);
  if (!scores.some((s) => s.includes('Alice') && s.includes(`${pts[0]} pts`))) throw new Error(`Alice devrait avoir ${pts[0]} pts`);
  if (!scores.some((s) => s.includes('Bob') && s.includes(`${pts[1]} pts`))) throw new Error(`Bob devrait avoir ${pts[1]} pts`);
  await ctx.close();
}

// ---------- TimeBuzz : objets & monuments (pas de musique) ----------
async function timeObjectsGame() {
  const ctx = await browser.createBrowserContext();
  const host = await ctx.newPage();
  watch(host, 'écran(objets)');
  host.on('dialog', (d) => d.accept());
  await host.setViewport({ width: 1366, height: 768 });
  await host.goto(`${BASE}#/host`, { waitUntil: 'networkidle0' });
  const bank = await host.evaluate(async () => (await (await fetch('bank/bank.json')).json()).tracks);
  const objets = bank.filter((t) => t.category === 'objet' && t.year > 0);
  if (objets.length < 2) {
    console.log('[objets] SAUTÉ : pas encore d\'objets (category « objet ») dans la banque locale public/bank/bank.json');
    await ctx.close();
    return;
  }
  const ids = objets.slice(0, 2).map((t) => t.id);
  const t1 = objets[0];
  await host.evaluate((id, ids) => {
    const now = Date.now();
    localStorage.setItem('buzzik.tests', JSON.stringify([{ id, name: 'Test objets', trackIds: ids, createdAt: now, updatedAt: now,
      settings: { target: 'annee', mode: 'ecrit', listenTime: 8, revealTime: 3, answerTime: 3, pointsRight: 2, pointsWrong: 0, typedScoring: 'rapidite', maxPoints: 10, showWrong: true, scoresEvery: 0, volume: 0.5, teams: 0, specials: false, finalTriple: true, gages: true } }]));
  }, 'e2e-objets', ids);
  await host.goto(`${BASE}#/run/e2e-objets`, { waitUntil: 'networkidle0' });
  await wf(host, () => document.body.innerText.includes('Options de la partie'));
  if (LOCAL) await host.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Mode test'))?.querySelector('input')?.click());
  await clickText(host, 'Ouvrir la salle');
  await host.waitForSelector('.lobby-pin b');
  const pin = await host.$eval('.lobby-pin b', (e) => e.textContent);
  console.log(`[objets] PIN ${pin}`);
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
  const [A, B] = players;
  await wf(host, () => document.querySelectorAll('.lobby-player').length === 2);
  await host.bringToFront();
  await clickText(host, 'Lancer le blind test');
  await wf(host, () => document.querySelector('.stage-count')?.textContent.includes('Question'));
  await waitPhase(A, 'listen');
  await wf(host, () => !!document.querySelector('.shown-zone .work-title'));
  await wf(A, () => !!document.querySelector('.type-input') && !!document.querySelector('.bc-toggle'));
  if (await host.evaluate(() => document.body.innerText.includes('audio introuvable') || document.body.innerText.includes('Ça charge'))) throw new Error("Pas d'audio : aucun message de chargement ni d'erreur attendu");
  await host.bringToFront(); await new Promise((r) => setTimeout(r, 2200));
  await shot(host, 'time-objets-1-ecoute');
  await shot(A, 'time-objets-1-tel-ecoute');
  await A.type('.type-input', String(t1.year));
  await A.keyboard.press('Enter');
  await wf(A, () => document.body.innerText.includes('Réponse enregistrée'));
  await B.type('.type-input', String(t1.year + 5));
  await B.keyboard.press('Enter');
  await waitPhase(host, 'reveal');
  await wf(host, () => document.querySelectorAll('.year-row').length === 2);
  await host.bringToFront(); await new Promise((r) => setTimeout(r, 2200));
  await shot(host, 'time-objets-2-fiche');
  const pts = await host.$$eval('.year-row .yr-pts', (els) => els.map((e) => Number(e.textContent.replace('+', ''))));
  console.log('[objets] points (Alice, Bob)', pts);
  if (!(pts[0] > pts[1] && pts[1] > 0)) throw new Error(`Alice (année exacte) devrait avoir plus que Bob (+5 ans), tous deux > 0 : ${pts}`);
  await ctx.close();
}

try {
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  if (!only || only === 'buzzer') await game('buzzer');
  if (!only || only === 'ecrit') await game('ecrit');
  if (!only || only === 'equipes') await teamsGame();
  if (!only || only === 'time') await timeGame();
  if (!only || only === 'time' || only === 'objets') await timeObjectsGame();
} catch (e) {
  console.error('ÉCHEC', e.message);
  process.exitCode = 1;
} finally {
  if (errors.length) { console.log('Erreurs :'); errors.forEach((e) => console.log(' -', e)); process.exitCode = 1; }
  await browser.close();
}
