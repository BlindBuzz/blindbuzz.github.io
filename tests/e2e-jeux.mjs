// Joue en entier Avant ou après, BluffBuzz, DrawBuzz, MimeBuzz, GéoBuzz ou PopBuzz avec 4 téléphones (salle de test). Captures : .tmp/shots/jeux-<jeu>-*.png
// Usage : node tests/e2e-jeux.mjs --only=avant|bluff|draw|mime|geo|drapeaux|pop   [--ecrit] [--online] (--ecrit = DrawBuzz en réponse écrite ; --online = vrai réseau Supabase ; --cloud = en plus, banque privée en ligne avec le code de .tmp/code-buzzik.txt ; serveur de dev lancé, depuis PowerShell ; à lancer en parallèle)
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const JEU = process.argv.find((a) => a.startsWith('--only='))?.slice(7) ?? 'bluff', PAGE = JEU === 'drapeaux' ? 'geo' : JEU, CLOUD = process.argv.includes('--cloud'), ECRIT = process.argv.includes('--ecrit'), ONLINE = CLOUD || process.argv.includes('--online'), Q = ONLINE ? '' : '?l=1';
const BASE = 'http://localhost:5230/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('.tmp/shots', { recursive: true });
const errors = []; let etape = 'ouverture';
const b = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const surveille = (p, nom) => {
  p.on('pageerror', (e) => errors.push(`${etape} ${nom} : ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load/.test(m.text())) errors.push(`${etape} ${nom} : ${m.text().slice(0, 300)}`); });
  p.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push(`${etape} ${nom} : ${r.status()} ${r.url()}`); });
  p.on('dialog', (d) => d.accept());
};
const texte = (p) => p.evaluate(() => document.body.innerText);
const attends = (p, re, t = 12000) => p.waitForFunction((r) => new RegExp(r, 'i').test(document.body.innerText), { timeout: t, polling: 80 }, re).catch(async () => { throw new Error(`${etape} : « ${re} » jamais vu. Écran : ${(await texte(p)).slice(0, 500)}`); });
const voit = (p, sel, t = 12000) => p.waitForFunction((s) => !!document.querySelector(s), { timeout: t, polling: 80 }, sel).catch(async () => { throw new Error(`${etape} : ${sel} jamais vu. Écran : ${(await texte(p)).slice(0, 500)}`); });
const clic = async (p, re, sel = 'button') => {
  await p.waitForFunction((r, s) => [...document.querySelectorAll(s)].some((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)), { timeout: 12000, polling: 80 }, re, sel).catch(async () => { throw new Error(`${etape} : bouton « ${re} » introuvable. Écran : ${(await texte(p)).slice(0, 500)}`); });
  await p.evaluate((r, s) => [...document.querySelectorAll(s)].find((x) => !x.disabled && new RegExp(r, 'i').test(x.textContent)).click(), re, sel);
};
const shot = async (p, nom) => { await p.bringToFront(); await sleep(700); await p.screenshot({ path: `.tmp/shots/jeux-${JEU}${ECRIT ? '-ecrit' : ''}-${nom}.png` }); };
const verif = (ok, quoi) => { if (!ok) errors.push(`${etape} : ${quoi}`); };
/** pas de barre de défilement horizontale, et tout tient en hauteur sur le grand écran */
const tient = async (p, nom) => { const d = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]); verif(d[0] <= 1, `${nom} déborde en largeur de ${d[0]}`); return d[1]; };

try {
  const hote = (await b.pages())[0]; surveille(hote, 'écran'); await hote.setViewport({ width: 1366, height: 768 });
  if (CLOUD) await hote.evaluateOnNewDocument((c) => localStorage.setItem('buzzik.code', c), fs.readFileSync('.tmp/code-buzzik.txt', 'utf8').trim());
  await hote.goto(`${BASE}${CLOUD ? '?cloud' : ''}#/${PAGE}${Q}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const banque = await hote.evaluate(async () => { const x = await (await fetch('bank/bank.json')).json(); return { tracks: x.tracks.map((t) => ({ title: t.title, year: t.year })), jeux: x.jeux }; });
  await clic(hote, 'Ouvrir la salle', '.jx-salle button'); await voit(hote, '.salle-pin b');
  const pin = await hote.$eval('.salle-pin b', (e) => e.textContent);
  const tels = [];
  const entrer = async (nom) => {
    const p = await (ONLINE ? await b.createBrowserContext() : b).newPage(); surveille(p, nom); await p.setViewport({ width: 390, height: 800, hasTouch: true, isMobile: true });
    await p.goto(`${BASE}#/j/${pin}${Q}`, { waitUntil: 'domcontentloaded' }); await voit(p, '.name-input');
    await p.$eval('.name-input', (e) => e.select()); await p.type('.name-input', nom); await clic(p, 'parti');
    tels.push(p); return p;
  };
  for (const n of ['Alice', 'Bruno', 'Chloé', 'David']) await entrer(n);
  const NOMS = ['Alice', 'Bruno', 'Chloé', 'David'];
  await hote.waitForFunction(() => document.querySelectorAll('.jx-config .ap-att').length === 4, { timeout: 12000, polling: 100 }).catch(async () => { throw new Error(`joueurs absents. Écran : ${(await texte(hote)).slice(0, 700)} // Téléphone : ${(await texte(tels[3])).slice(0, 300)}`); });
  const tous = (f) => Promise.all(tels.map(f));
  await shot(hote, '0-reglages'); await tient(hote, 'réglages');
  const etiquette = (p) => p.evaluate(() => document.querySelector('.salle-tel')?.dataset.q ?? '');
  const phase = (re) => attends(hote, re, 20000);

  if (JEU === 'avant') {
    await clic(hote, 'Lancer la partie');
    for (let m = 1; m <= 30; m++) {
      etape = `manche ${m}`;
      await phase(`Manche ${m}\\b`); await voit(hote, '.jx-oeuvre');
      const [x, y] = await hote.$$eval('.jx-oeuvre h2', (l) => l.map((e) => e.textContent));
      verif(!(await hote.$('.jx-annee')), 'année visible avant la réponse');
      const vivants = []; for (const p of tels) { await p.waitForFunction((a) => document.querySelector('.salle-tel')?.dataset.q === 'choix' && (document.body.innerText.includes(a) || /hors course/i.test(document.body.innerText)), { timeout: 8000, polling: 80 }, x).catch(async () => { throw new Error(`${etape} : téléphone sans « ${x} » : ${await texte(p)}`); }); if ((await p.$$('.tel-choix button')).length === 2) vivants.push(p); }
      if (m === 1) { await sleep(500); await shot(hote, '1-question'); await shot(tels[0], '1-tel'); verif((await tient(hote, 'question')) <= 1, 'la question déborde en hauteur'); }
      const an = (z) => banque.tracks.filter((t) => t.title === z && t.year !== undefined).map((t) => t.year);
      const bon = Math.min(...an(x)) < Math.min(...an(y)) ? 0 : 1;
      // manche 2 : tout le monde se trompe (personne ne sort) ; ensuite une personne de moins à chaque manche
      await Promise.all(vivants.map((p, i) => p.evaluate((k) => document.querySelectorAll('.tel-choix button')[k].click(), m === 2 || (m > 2 && i === 0) ? 1 - bon : bon)));
      await voit(hote, '.jx-annee');
      if (m === 1) { await shot(hote, '2-reponse'); await shot(tels[0], '2-tel'); verif((await tient(hote, 'réponse')) <= 1, 'la réponse déborde en hauteur'); }
      if (m === 2) { const q = await texte(hote); if (!/personne ne sort/.test(q)) console.log('  (titre en double dans la banque, manche 2 non concluante)'); }
      if (/Voir le résultat/.test(await texte(hote))) { await clic(hote, 'Voir le résultat'); break; }
      await clic(m % 2 ? hote : tels[0], 'Suivante');
    }
  }

  if (JEU === 'bluff') {
    await clic(hote, '^5$', '.seg-btn'); await clic(hote, 'Lancer la partie');
    for (let m = 1; m <= 5; m++) {
      etape = `question ${m}`; await phase(`Manche ${m} / 5`); await tous((p) => voit(p, '.tel-saisie input'));
      const q = await hote.$eval('.jx-bluff-q', (e) => e.innerText.replace(/\s+/g, ' ').trim());
      const n = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
      const L = banque.jeux.bluff.find((x) => n(q) === n(x[1])); verif(!!L, `question inconnue ${q}`);
      if (m === 1) { await shot(hote, '1-ecrire'); await shot(tels[1], '1-tel'); }
      const ecrit = [m === 2 ? L[2] : 'un trombone doré', 'des chaussettes en laine de yak', 'des chaussettes en laine de yak !', m === 3 ? null : 'le maire de Bourges et son accordéon à piston'];
      if (m === 4) { etape = 'arrivée en cours'; const e = await entrer('Emma'); NOMS.push('Emma'); await voit(e, '.tel-saisie input'); ecrit.push('un cinquième bluff'); etape = `question ${m}`; }
      if (m === 5) ecrit.push('un cinquième bluff');
      for (const [i, p] of tels.entries()) if (ecrit[i]) { await p.type('.tel-saisie input', ecrit[i]); await clic(p, 'Envoyer'); }
      if (m === 3) { await hote.waitForFunction(() => document.querySelectorAll('.ap-attente .ap-att.ok').length === 3, { timeout: 12000, polling: 80 }); await clic(hote, 'Passer au vote'); }
      await attends(hote, 'Quelle est la vraie réponse');
      const reponses = await hote.$$eval('.jx-reponse b', (l) => l.map((e) => e.textContent));
      verif(reponses.length >= 4 && new Set(reponses).size === reponses.length, `réponses : ${reponses}`); verif(reponses.includes(L[2]), 'vraie réponse absente');
      if (m === 1) { await shot(hote, '2-vote'); await shot(tels[1], '2-tel'); }
      for (const [i, p] of tels.entries()) {
        if (m === 2 && i === 0) { await attends(p, 'Tu as écrit la vraie réponse'); verif(!(await p.$('.tel-choix')), 'vote proposé à qui a trouvé'); continue; }
        await voit(p, '.tel-choix button');
        const c = await p.$$eval('.tel-choix button', (l) => l.map((e) => e.textContent.trim()));
        if (ecrit[i]) verif(!c.some((x) => x.toLowerCase().startsWith(ecrit[i].replace(' !', '').toLowerCase())) || ecrit[i] === L[2], `son propre bluff proposé : ${c}`);
        const cible = i === 0 ? c.findIndex((x) => /yak/i.test(x)) : i === 3 ? c.findIndex((x) => /yak/i.test(x)) : c.indexOf(L[2]);
        await p.evaluate((k) => document.querySelectorAll('.tel-choix button')[k].click(), Math.max(0, cible));
      }
      await attends(hote, 'Révéler la suite|Question suivante|Voir le podium');
      if (m === 1) await shot(hote, '3-bluff');
      for (let k = 0; k < 8 && !/Question suivante|Voir le podium/.test(await texte(hote)); k++) { await clic(hote, 'Révéler la suite').catch(() => {}); await sleep(250); }
      if (m === 1) { await shot(hote, '4-verite'); await shot(tels[1], '4-tel'); verif(/\+4/.test(await texte(tels[1])), 'Bruno devrait avoir 2 + 2 personnes piégées'); verif((await tient(hote, 'vérité')) <= 1, 'la révélation déborde en hauteur'); }
      if (m === 5) verif(/points doublés/i.test(await texte(hote)), 'dernière question pas doublée');
      await clic(m === 3 ? tels[0] : hote, 'Question suivante|Voir le podium');
    }
  }

  if (JEU === 'draw') {
    await clic(hote, ECRIT ? 'Réponse écrite' : 'Au buzzer', '.seg-btn'); if (ECRIT) await shot(hote, '0-reglages'); await clic(hote, '^1$', '.seg-btn'); await clic(hote, 'Lancer la partie');
    for (let m = 1; m <= 4; m++) {
      etape = `dessin ${m}`; await phase(`Manche ${m} / 4`); await attends(hote, 'choisit son mot');
      const nom = NOMS.find((x) => new RegExp(`${x} choisit`).test('')) ?? (await hote.$eval('.jx-question b', (e) => e.textContent)), A = tels[NOMS.indexOf(nom)], autres = tels.filter((p) => p !== A);
      await voit(A, '.tel-choix button'); if (m === 1) await shot(A, '1-tel-choix');
      await A.evaluate((k) => document.querySelectorAll('.tel-choix button')[k].click(), m % 3);
      await voit(A, '.jx-atelier canvas'); await tous((p) => attends(p, `${nom} dessine|Fais deviner`));
      const mot = await A.$eval('.tel-prive b', (e) => e.textContent);
      for (const p of [hote, ...autres]) verif(!(await texte(p)).replace(/t.l.phones?|dessine?/gi, '').includes(mot), `le mot « ${mot} » est visible ailleurs`);
      await A.bringToFront();
      const r = await A.$eval('.jx-atelier canvas', (e) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.bottom, innerHeight]; });
      const trait = async (pts) => { await A.mouse.move(r[0] + pts[0][0] * r[2], r[1] + pts[0][1] * r[2]); await A.mouse.down(); for (const [x, y] of pts.slice(1)) { await A.mouse.move(r[0] + x * r[2], r[1] + y * r[2], { steps: 6 }); } await A.mouse.up(); };
      await trait([[0.2, 0.8], [0.2, 0.4], [0.5, 0.15], [0.8, 0.4], [0.8, 0.8], [0.2, 0.8]]);
      await clic(A, '', 'button[aria-label="Couleur #e03131"]'); await clic(A, '', 'button[aria-label="Trait épais"]'); await trait([[0.45, 0.8], [0.45, 0.6], [0.58, 0.6], [0.58, 0.8]]);
      await trait([[0.1, 0.1], [0.9, 0.9]]); await clic(A, '', 'button[aria-label="Annuler le dernier trait"]');
      const encre = (p, s) => p.$eval(s, (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] < 128) n++; return n; });
      await sleep(900); await hote.bringToFront(); await sleep(900);
      const [e1, e2] = [await encre(A, '.jx-atelier canvas'), await encre(hote, '.jx-dessin > canvas')];
      verif(e1 > 3000 && Math.abs(e1 - e2) < 80, `dessin différent : téléphone ${e1}, écran ${e2}`);
      if (m === 1) { await shot(hote, '2-dessin'); await shot(A, '2-tel-artiste'); await shot(autres[0], '2-tel-buzz'); verif((await tient(hote, 'dessin')) <= 1, 'le dessin déborde'); }
      if (m === 2) {
        etape = 'écran rechargé en plein dessin'; await hote.reload({ waitUntil: 'domcontentloaded' }); await clic(hote, 'Reprendre la partie'); await voit(hote, '.jx-dessin > canvas');
        await sleep(2500); await hote.bringToFront(); await sleep(1200); const e3 = await encre(hote, '.jx-dessin > canvas'); verif(Math.abs(e1 - e3) < 80, `dessin perdu après rechargement : ${e3} au lieu de ${e1}`); etape = `dessin ${m}`;
      }
      if (ECRIT) {
        const ecrire = async (p, v) => { await p.$eval('.tel-saisie input', (e) => e.select()); await p.type('.tel-saisie input', v); await clic(p, 'Envoyer'); };
        verif(!(await A.$('.tel-saisie')), "l'artiste peut répondre"); verif(!(await autres[0].$('.tel-buzz')), 'le buzzer est resté');
        await ecrire(autres[0], 'xylophage'); await attends(autres[0], 'Pas « xylophage »'); await attends(hote, 'xylophage');
        if (m === 1) { await shot(hote, '3-rate'); await shot(autres[0], '3-tel-rate'); }
        if (m === 3) { await clic(hote, 'Personne ne trouve'); await attends(hote, "Personne n'a trouvé"); }
        else {
          const niv = [0, 0, 2, 4][m % 3 + 1];
          await ecrire(autres[1], mot); await attends(autres[1], `\\+${10 + niv}`); await attends(hote, `\\+${10 + niv}`);
          verif(!(await texte(hote)).includes(mot), 'la réponse est visible avant la fin');
          await sleep(3300); await ecrire(autres[0], mot); await attends(autres[0], '\\+\\d'); const g = Number((await texte(autres[0])).match(/\+(\d+)/)[1]); verif(g < 10 + niv, `le deuxième gagne ${g}`);
          if (m === 1) { await shot(hote, '3-trouve'); await shot(autres[1], '3-tel-trouve'); verif((await tient(hote, 'réponses')) <= 1, 'les réponses débordent'); }
          if (m === 2) await clic(hote, 'Montrer la réponse'); else await ecrire(autres[2], mot);
          await attends(hote, m === 2 ? '2 personnes ont trouvé' : '3 personnes ont trouvé'); await attends(A, `Ton dessin[\\s\\S]*\\+${(m === 2 ? 7 : 10) + niv} points`);
        }
        verif((await texte(hote)).includes(mot), "le mot n'est pas révélé");
        if (m === 1) { await shot(hote, '4-fin'); await shot(A, '4-tel'); await shot(autres[1], '4-tel-gain'); verif((await tient(hote, 'fin')) <= 1, 'la fin déborde'); }
        await clic(hote, 'Dessin suivant|Voir le podium');
        continue;
      }
      const buzz = (p) => p.evaluate(() => document.querySelector('.tel-buzz').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
      await autres[0].waitForFunction(() => { const x = document.querySelector('.tel-buzz'); return x && !x.disabled; }, { timeout: 8000 });
      await buzz(autres[0]); await sleep(ONLINE ? 700 : 0); await buzz(autres[1]); await voit(hote, '.jx-parole'); await attends(autres[0], 'À toi'); await voit(A, '.jx-verdict');
      if (m === 1) { await shot(A, '3-tel-juge'); await shot(hote, '3-parole'); }
      await clic(A, 'Faux'); await attends(autres[0], 'Raté'); await buzz(autres[1]); await voit(A, '.jx-verdict');
      if (m === 3) { await clic(A, 'Faux'); await clic(hote, 'Personne ne trouve'); } else await clic(A, 'Bon');
      await attends(hote, m === 3 ? "Personne n'a trouvé" : 'a trouvé'); verif((await texte(hote)).includes(mot), 'le mot n\'est pas révélé');
      if (m === 1) { await shot(hote, '4-fin'); await shot(A, '4-tel'); }
      await clic(hote, 'Dessin suivant|Voir le podium');
    }
  }

  if (JEU === 'mime') {
    await clic(hote, 'Lancer la partie'); await attends(hote, 'Les équipes'); await tous((p) => attends(p, 'Ton équipe')); await shot(hote, '1-equipes'); await clic(hote, "C'est parti");
    const cartes = new Set(); let fini = false;
    for (let tour = 1; tour <= 40 && !fini; tour++) {
      etape = `tour ${tour}`; await attends(hote, 'fait deviner');
      const nom = await hote.$eval('.jx-question b', (e) => e.textContent), A = tels[NOMS.indexOf(nom)]; await attends(A, 'À toi');
      if (tour === 1) { await shot(hote, '2-regle'); await shot(A, '2-tel'); }
      await clic(A, "C'est parti, chrono"); await voit(hote, '.ring');
      const max = 7;
      for (let k = 0; k < max; k++) {
        await A.waitForFunction(() => /Trouvé !/.test(document.body.innerText) || document.querySelector('.salle-tel').dataset.q === 'info', { timeout: 8000, polling: 40 });
        if (await etiquette(A) === 'info') break;
        const c = await A.$eval('.tel-prive b', (e) => e.textContent); cartes.add(c);
        if (k === 0) { for (const p of [hote, ...tels.filter((x) => x !== A)]) verif(!(await texte(p)).includes(c), `la carte « ${c} » est visible ailleurs`); if (tour === 1) { await shot(A, '3-tel-carte'); await shot(hote, '3-jeu'); } }
        await clic(A, k === 1 && tour === 1 ? 'Passer' : 'Trouvé');
        await A.waitForFunction((x) => document.querySelector('.salle-tel').dataset.q === 'info' || (document.querySelector('.tel-choix') && document.querySelector('.tel-prive b')?.textContent !== x), { timeout: 8000, polling: 40 }, c);
      }
      if (!/carte.* pour l'équipe/.test(await texte(hote))) {
        // fin du chrono : on avance l'horloge du grand écran plutôt que d'attendre 40 s
        await hote.evaluate(() => { const g = JSON.parse(localStorage.getItem('buzzik.jeu.etat')); g.s.fin = Date.now() + 600; localStorage.setItem('buzzik.jeu.etat', JSON.stringify(g)); });
        await hote.reload({ waitUntil: 'domcontentloaded' }); await clic(hote, 'Reprendre la partie'); await attends(hote, "carte.* pour l'équipe", 8000);
      }
      if (tour === 1) { await clic(hote, '✅', '.jx-cartes button'); await shot(hote, '4-bilan'); }
      fini = /Voir le podium/.test(await texte(hote));
      await clic(tour % 2 ? hote : tels.find((p) => p) , 'Équipe suivante|Manche suivante|Voir le podium|Suite');
    }
    verif(cartes.size === 20, `${cartes.size} cartes différentes au lieu de 20`);
  }

  if (PAGE === 'geo') {
    const dr = JEU === 'drapeaux';
    await clic(hote, dr ? 'Drapeaux' : 'Sur la carte', '.seg-btn'); if (dr) await clic(hote, 'Écrite', '.seg-btn');
    await clic(hote, 'Lancer la partie');
    for (let m = 1; m <= 10; m++) {
      etape = `question ${m}`; await phase(`Manche ${m} / 10`);
      if (dr) {
        await tous((p) => voit(p, '.tel-saisie input')); await hote.waitForFunction(() => { const e = document.querySelector('.jx-drapeau img'); return e?.complete && e.naturalWidth; }, { timeout: 8000, polling: 50 }); const code = await hote.$eval('.jx-drapeau img', (e) => { const c = /(\w\w)\.svg/.exec(e.src)[1]; return e.complete && e.naturalWidth ? c : `pas chargé ${c}`; });
        if (m === 1) { await shot(hote, '1-question'); await shot(tels[0], '1-tel'); }
        const noms = await hote.evaluate(async () => (await import('/src/jeux/pays.ts')).PAYS), nom = noms.find((p) => p[0] === code)?.[1]; verif(!!nom, `drapeau ${code}`);
        for (const [i, p] of tels.entries()) { await p.type('.tel-saisie input', i === 1 ? 'Atlantide' : nom ?? 'x'); await clic(p, 'Envoyer'); await sleep(60); }
        await attends(hote, `Suivante|Voir le podium`); if (m === 1) { await shot(hote, '2-reponse'); await shot(tels[0], '2-tel'); }
        const t = await texte(hote); verif(/Alice ✅\s*\+10/.test(t.replace(/\n/g, ' ')) && /Chloé ✅\s*\+8/.test(t.replace(/\n/g, ' ')) && !/Bruno ✅/.test(t), `points des drapeaux : ${t.slice(0, 300)}`);
      } else {
        await tous((p) => voit(p, '.jx-carte-cadre canvas')); await sleep(m === 1 ? 900 : 250);
        for (const [i, p] of tels.entries()) {
          await p.bringToFront(); const r = await p.$eval('.jx-carte-cadre canvas', (e) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height]; });
          await p.mouse.click(r[0] + r[2] * (0.35 + 0.1 * i), r[1] + r[3] * 0.45);
          if (i === 0 && m === 1) { await clic(p, '', 'button[aria-label="Zoomer"]'); await clic(p, '', 'button[aria-label="Zoomer"]'); await shot(p, '1-tel-carte'); await p.mouse.move(r[0] + 100, r[1] + 100); await p.mouse.down(); await p.mouse.move(r[0] + 180, r[1] + 160, { steps: 5 }); await p.mouse.up(); await shot(p, '1-tel-carte-bougee'); verif((await tient(p, 'carte du téléphone')) <= 1, 'la carte du téléphone déborde en hauteur'); }
          await clic(p, 'Valider');
        }
        if (m === 1) await shot(hote, '1-question');
        await attends(hote, 'Suivante|Voir le podium'); if (m <= 2) { await hote.bringToFront(); await sleep(1700); await shot(hote, `2-reponse${m}`); await shot(tels[0], `2-tel${m}`); verif((await tient(hote, 'réponse')) <= 1, 'la réponse déborde en hauteur'); }
      }
      await clic(m % 3 ? hote : tels[0], 'Suivante|Voir le podium');
    }
  }

  if (JEU === 'pop') {
    const PAYS = await hote.evaluate(async () => (await import('/src/jeux/pays.ts')).PAYS), vues = new Set(), themes = [];
    await clic(hote, 'Expert', '.seg-btn'); await clic(hote, '^50 points', '.seg-btn'); await clic(hote, '^15 s', '.seg-btn'); await clic(hote, 'Aussi sur', '.seg-btn');
    await clic(hote, 'Lancer la partie');
    const essai = async (p, v) => { await p.type('.tel-saisie input', v); await clic(p, 'Envoyer'); };
    let fini = false;
    for (let m = 1; m <= 25 && !fini; m++) {
      etape = `question ${m}`; await phase(`Question ${m}\\b`); await voit(hote, '.jx-pop-chrono .ring');
      const { src, x } = await hote.evaluate(() => { const i = document.querySelector('.jx-pop-scene img'); return { src: i?.complete && i.naturalWidth ? i.src : i ? 'pas chargée' : '', x: document.querySelector('.jx-pop-scene p')?.textContent }; });
      const h = /pop-([a-z0-9]+)\.jpg/.exec(src)?.[1], dr = /drapeaux\/(\w\w)\.svg/.exec(src)?.[1];
      const L = dr ? { t: 'pays', r: PAYS.find((q) => q[0] === dr)[1] } : banque.jeux.pop.find((q) => (h ? q.i?.includes(h) : q.x === x));
      if (!L) throw new Error(`${etape} : question inconnue ${src} ${x}`);
      verif(!vues.has(L.r), `« ${L.r} » deux fois`); vues.add(L.r); themes.push(L.t);
      await tous((p) => p.waitForFunction((s, y) => document.querySelector('.tel-pop')?.dataset.pop === 'q' && (s ? document.querySelector('.tel-pop img')?.src === s : document.body.innerText.includes(y)), { timeout: 9000, polling: 50 }, src, x ?? '').catch(async () => { throw new Error(`${etape} : téléphone en retard : ${await texte(p)}`); }));
      if (m === 1) { await shot(hote, '1-question'); await shot(tels[0], '1-tel'); verif((await tient(hote, 'question')) <= 1, 'la question déborde en hauteur'); }
      if (m === 3) { etape = 'arrivée en cours'; const e = await entrer('Emma'); NOMS.push('Emma'); await voit(e, '.tel-pop input'); etape = `question ${m}`; }
      if (m === 4) {
        etape = 'écran rechargé'; await hote.reload({ waitUntil: 'domcontentloaded' }); await clic(hote, 'Reprendre la partie'); await voit(hote, '.jx-pop-scene'); await sleep(ONLINE ? 2500 : 300); await tous((p) => voit(p, '.tel-pop[data-pop="q"] input')); etape = `question ${m}`;
      }
      if (m === 2) { // personne ne trouve
        await essai(tels[1], 'zzzz blabla'); await attends(tels[1], 'Pas « zzzz blabla »'); await attends(hote, 'zzzz blabla'); await clic(hote, 'Montrer la réponse');
        await attends(hote, "Personne n'a trouvé"); await tous((p) => attends(p, 'Pas trouvé cette fois'));
      } else {
        await essai(tels[1], 'qqqq raté'); await attends(tels[1], 'Pas « qqqq raté »');
        for (const p of tels) { await essai(p, L.r); await voit(p, '.tel-pop[data-pop="ok"], .tel-pop[data-pop="r"]').catch(() => { throw new Error(`${etape} : « ${L.r} » refusé`); }); }
        await attends(hote, 'Alice a trouvé en'); verif((await texte(hote)).includes(L.r), 'réponse non affichée');
        const pts = await Promise.all(tels.map(async (p) => Number(/\+(\d+)/.exec(await texte(p))?.[1]))); verif(pts[0] === 10 && pts.every((v, i) => !i || (v >= 1 && v <= Math.min(9, pts[i - 1]))), `points : ${pts}`);
      }
      if (m === 1) { await shot(hote, '2-reponse'); await shot(tels[0], '2-tel'); verif((await tient(hote, 'réponse')) <= 1, 'la réponse déborde en hauteur'); }
      if (m > 1 && m < 6) await shot(hote, `3-exemple${m}`);
      fini = /Voir le podium/.test(await texte(hote)); await clic(m % 2 ? hote : tels[0], 'Suivante|Voir le podium').catch(() => {}); // passe aussi tout seul
    }
    verif(fini, 'personne n\'atteint 50 points'); verif(themes.every((t, i) => !i || t !== themes[i - 1]), `même thème de suite : ${themes}`); console.log(`  thèmes tirés : ${themes}`);
  }

  if (CLOUD) verif((await hote.evaluate(() => performance.getEntriesByType('resource').filter((r) => /\/sign\/.*\/pop-/.test(r.name)).length)) > 0, 'aucune image venue de l\'espace privé');
  etape = 'podium'; await attends(hote, 'Fin de la partie'); await tous((p) => attends(p, 'Ton résultat'));
  await sleep(1800); await shot(hote, '9-podium'); await shot(tels[0], '9-tel'); await tient(hote, 'podium');
  const s = await hote.evaluate(() => JSON.parse(localStorage.getItem('buzzik.soiree'))); verif(s?.games === 1 && s.players.length === tels.length, `classement de la soirée : ${JSON.stringify(s)}`);
  etape = 'rejouer'; await clic(tels[0], 'Rejouer'); await attends(hote, JEU === 'mime' ? 'Les équipes' : JEU === 'pop' ? 'Question 1\\b' : 'Manche 1\\b');
  await clic(hote, 'Quitter'); await attends(hote, 'Reprendre la partie'); await tous((p) => attends(p, 'Tout se passe sur le grand écran'));
} catch (e) { errors.push(e.message.startsWith(etape) ? e.message : `${etape} : ${e.message}`); }
await b.close();
console.log(errors.length ? `ÉCHEC (${JEU})\n- ${[...new Set(errors)].slice(0, 12).join('\n- ')}` : `OK : ${JEU} joué jusqu'au podium`);
process.exit(errors.length ? 1 : 0);
