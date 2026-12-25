import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Msg, PubState } from '../net/protocol';
import type { BlindTest, GameSettings } from '../types';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() }; };
vi.stubGlobal('localStorage', mem()); vi.stubGlobal('sessionStorage', mem());
vi.stubGlobal('window', globalThis); vi.stubGlobal('navigator', {});
vi.stubGlobal('fetch', () => Promise.reject(new Error('pas de réseau')));
const { HostGame } = await import('./engine');
const { construireQuizz, REGLAGES_QUIZZ } = await import('../quizz');
const { debuts } = await import('./epreuves');

const quizz = construireQuizz(
  [{ nom: 'F', emoji: 'F', themes: [{ id: 'th', nom: 'Thème', emoji: 'T', q: Array.from({ length: 12 }, (_, i) => [`Question courte ${i} ?`, `Rep ${i}`, ((i % 3) + 1) as 1 | 2 | 3] as [string, string, 1 | 2 | 3]) }] }],
  Array.from({ length: 6 }, (_, i) => ['th', [`Premier indice ${i} assez long pour durer.`, 'Deuxième indice du portrait.', 'Troisième indice du portrait.', 'Quatrième indice. Qui suis-je ?'], `Longue ${i}`] as [string, string[], string]),
  Array.from({ length: 8 }, (_, t) => [`Mini ${t}`, 'M', Array.from({ length: 14 }, (_, i) => [`Mini ${t} question ${i} ?`, `R${t}-${i}`, [1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4][i]] as [string, string, number])] as [string, string, [string, string, number][]]),
);

let recus: Msg[] = [], parler: (m: Msg) => void = () => {};
const canal = () => ({ send: (m: Msg) => { recus.push(structuredClone(m)); }, onMessage: (cb: (m: Msg) => void) => { parler = cb; }, onStatus: (cb: (s: 'online') => void) => cb('online'), close: () => {} });
const partie = (reglages: Partial<GameSettings>, noms = ['a', 'b', 'c'], nBuzz = 2) => {
  const test: BlindTest = { id: 't', name: 'Test', trackIds: quizz.tracks.slice(0, nBuzz).map((t) => t.id), settings: { ...REGLAGES_QUIZZ, gages: false, ...reglages }, createdAt: 0, updatedAt: 0 };
  const g = new HostGame(test, quizz.byId, quizz.tracks, { pin: '123456', local: true, trackIds: test.trackIds, transport: canal(), quizz });
  for (const n of noms) parler({ t: 'hello', pid: n, name: n, emoji: 'x' });
  return g;
};
const pub = (g: InstanceType<typeof HostGame>) => g.pub();
let presents: string[] = [];
/** avance le temps en gardant les téléphones connectés */
const avancer = async (ms: number) => { for (let t = 0; t < ms; t += 3000) { for (const p of presents) parler({ t: 'ping', pid: p, name: p, emoji: 'x' }); await vi.advanceTimersByTimeAsync(Math.min(3000, ms - t)); } };
const jusqua = async (g: InstanceType<typeof HostGame>, ph: PubState['phase'], max = 120) => { for (let i = 0; i < max && pub(g).phase !== ph; i++) await avancer(500); expect(pub(g).phase).toBe(ph); };

describe('QuizzBuzz : les trois épreuves', () => {
  let g: InstanceType<typeof HostGame>;
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); recus = []; presents = ['a', 'b', 'c']; });
  afterEach(() => { g?.destroy(); vi.useRealTimers(); });

  it('partie complète : buzz, 4 à la suite, face à face, fin', async () => {
    g = partie({ duelQuestions: 2 });
    g.start();
    expect(pub(g)).toMatchObject({ phase: 'epreuve', epreuve: { id: 'buzz', k: 0, n: 3 }, total: 2 });
    for (let q = 0; q < 2; q++) {
      await jusqua(g, 'listen');
      parler({ t: 'buzz', pid: 'a' }); g.judge('a', true);
      expect(pub(g).phase).toBe('reveal');
      if (q === 0) await jusqua(g, 'intro');
    }
    await jusqua(g, 'scores'); await jusqua(g, 'epreuve');
    expect(pub(g).epreuve).toMatchObject({ id: 'suite', k: 1 });
    // trois tours : la grille a 4 thèmes, b commence (0 point, arrivé avant c)
    const ordre: string[] = [];
    for (let tour = 0; tour < 3; tour++) {
      await jusqua(g, 'grille');
      const gr = pub(g).grille!; ordre.push(gr.pid);
      expect(gr.themes).toHaveLength(4); expect(gr.themes.filter((t) => t.pris)).toHaveLength(tour); expect(gr.arbitre).not.toBe(gr.pid);
      const libre = gr.themes.findIndex((t) => !t.pris);
      parler({ t: 'theme', pid: gr.arbitre!, i: libre }); expect(pub(g).grille!.choix).toBeUndefined(); // pas à cette personne de choisir
      parler({ t: 'theme', pid: gr.pid, i: libre }); expect(pub(g).grille!.choix).toBe(libre);
      await jusqua(g, 'serie');
      if (tour === 0) {
        for (let k = 0; k < 4; k++) {
          const se = pub(g).serie!; expect(se.niveau).toBe(k + 1);
          const carte = recus.filter((m) => m.t === 'answer').at(-1) as Extract<Msg, { t: 'answer' }>;
          expect(carte).toMatchObject({ to: se.arbitre, n: se.n, card: { question: se.q } });
          parler({ t: 'juge', pid: se.arbitre!, ok: true, n: se.n }); parler({ t: 'juge', pid: se.arbitre!, ok: true, n: se.n }); // le doublon est ignoré
        }
        expect(pub(g)).toMatchObject({ phase: 'bilan', serie: { mieux: 4, pts: 10 } });
      } else {
        const v = (ok: boolean) => { const se = pub(g).serie!; parler({ t: 'juge', pid: se.arbitre!, ok, n: se.n }); };
        v(true); v(true); v(false); expect(pub(g).serie).toMatchObject({ suite: 0, mieux: 2, niveau: 1, dernier: { ok: false } }); v(true);
        await jusqua(g, 'bilan', 140); expect(pub(g).serie!.pts).toBe(3);
      }
    }
    expect(ordre).toEqual(['b', 'c', 'a']);
    await jusqua(g, 'scores'); await jusqua(g, 'epreuve');
    // a : 1 + 2 + 3 = 6, b : 10, c : 3 -> duel entre a et b
    expect(pub(g)).toMatchObject({ epreuve: { id: 'duel', k: 2 }, duel: ['a', 'b'], total: 2, idx: 0 });
    await jusqua(g, 'listen');
    parler({ t: 'buzz', pid: 'c' }); expect(pub(g).phase).toBe('listen'); // c regarde
    expect(pub(g).lecture!.indices).toHaveLength(1); expect(pub(g).rules.pointsRight).toBe(4);
    const d = debuts(g.track()!.indices!);
    await vi.advanceTimersByTimeAsync(d[1] + 600);
    expect(pub(g).lecture!.points).toBe(3);
    parler({ t: 'buzz', pid: 'a' }); g.judge('a', false); // faux : la lecture reprend pour b
    expect(pub(g)).toMatchObject({ phase: 'listen', blocked: ['a'] }); expect(pub(g).lecture!.points).toBe(3);
    parler({ t: 'buzz', pid: 'b' }); g.judge('b', true);
    expect(pub(g).players.find((p) => p.pid === 'b')!.score).toBe(13);
    await jusqua(g, 'listen'); expect(pub(g).idx).toBe(1);
    await jusqua(g, 'end', 200);
    expect(pub(g).trophies!.some((t) => t.id === 'quatre' && t.pid === 'b')).toBe(true);
    // rejouer : on retrouve la salle d'attente, puis une partie neuve
    g.backToLobby(); expect(pub(g).phase).toBe('lobby'); expect(pub(g).epreuve).toBeUndefined(); g.start(); expect(pub(g)).toMatchObject({ phase: 'epreuve', total: 2 });
  });

  it('la question longue ne part que petit à petit, jamais les indices suivants', async () => {
    g = partie({ epreuves: ['duel'], duelQuestions: 1 });
    g.start(); expect(pub(g).duel).toBeUndefined(); // face à face seul : tout le monde joue
    await jusqua(g, 'listen');
    const l = g.track()!.indices!;
    expect(JSON.stringify(recus.filter((m) => m.t === 'state'))).not.toContain(l[1]);
    await vi.advanceTimersByTimeAsync(debuts(l)[1] + 200);
    const txt = JSON.stringify(recus.filter((m) => m.t === 'state')); expect(txt).toContain(l[1]); expect(txt).not.toContain(l[2]);
    g.togglePause(); const avant = pub(g).lecture!.ecoule; await avancer(9000); expect(pub(g).lecture!.ecoule).toBe(avant); g.togglePause();
    await jusqua(g, 'reveal', 100); expect(pub(g).card).toMatchObject({ title: g.track()!.title });
  });

  it('4 à la suite : personne ne choisit -> thème au hasard ; quelqu\'un part -> au suivant ; l\'arbitre part -> remplacé', async () => {
    g = partie({ epreuves: ['suite'] });
    g.start(); await jusqua(g, 'grille'); await avancer(31_000);
    expect(pub(g).grille?.choix ?? pub(g).phase).not.toBeUndefined();
    await jusqua(g, 'serie');
    const { arbitre, pid } = pub(g).serie!;
    presents = presents.filter((p) => p !== arbitre); await avancer(16_000);
    expect(pub(g).serie!.arbitre).not.toBe(arbitre); expect(pub(g).serie!.arbitre).not.toBe(pid);
    g.kick(pid); presents = presents.filter((p) => p !== pid); await avancer(400);
    expect(pub(g).phase).toBe('grille'); expect(pub(g).grille!.pid).not.toBe(pid);
  });

  it('en solo : on valide soi-même, la réponse n\'arrive que sur demande', async () => {
    presents = ['a']; g = partie({ epreuves: ['suite'] }, ['a']);
    g.start(); await jusqua(g, 'grille'); expect(pub(g).grille!.themes).toHaveLength(2);
    parler({ t: 'theme', pid: 'a', i: 1 }); await jusqua(g, 'serie');
    expect(recus.some((m) => m.t === 'answer')).toBe(false);
    parler({ t: 'peek', pid: 'a' }); expect(recus.at(-1)).toMatchObject({ t: 'answer', to: 'a' });
    parler({ t: 'juge', pid: 'a', ok: true, n: pub(g).serie!.n }); expect(pub(g).serie!.suite).toBe(1);
  });

  it('partie rechargée au milieu d\'un tour : tout est retrouvé, en pause', async () => {
    g = partie({ epreuves: ['suite', 'duel'] }); g.start(); await jusqua(g, 'grille');
    parler({ t: 'theme', pid: 'a', i: 0 }); await jusqua(g, 'serie'); await avancer(500);
    const avant = pub(g).serie!; const s = HostGame.saved('t')!; g.destroy();
    g = new HostGame(g.test, quizz.byId, quizz.tracks, { pin: '123456', local: true, trackIds: s.trackIds, restore: s, transport: canal(), quizz });
    expect(g.paused).toBe(true); expect(pub(g).serie).toEqual(avant);
    g.togglePause(); g.jugerSuite(true, avant.n); expect(pub(g).serie!.suite).toBe(1);
  });

  it('télécommande : voit la réponse et valide pendant le 4 à la suite, sans doubler un appui', async () => {
    g = partie({ epreuves: ['suite'] }); g.start(); await jusqua(g, 'grille');
    const key = HostGame.saved('t')!.remoteKey!;
    parler({ t: 'remote', key: 'faux', cmd: 'skip' }); expect(pub(g).phase).toBe('grille'); // mauvaise clé
    parler({ t: 'remote-hello', key, rid: 'r1' });
    parler({ t: 'theme', pid: 'a', i: 0 }); await jusqua(g, 'serie');
    const q = pub(g).serie!.q;
    const info = recus.filter((m) => m.t === 'remote-info').at(-1) as Extract<Msg, { t: 'remote-info' }>;
    expect(info.to).toBe('r1'); expect(quizz.suites.flatMap((t) => t.questions).find((x) => x.question === q)!.reponse).toBe(info.title);
    parler({ t: 'remote', key, cmd: 'ok' }); parler({ t: 'remote', key, cmd: 'ok' }); expect(pub(g).serie!.suite).toBe(1);
    await vi.advanceTimersByTimeAsync(800); parler({ t: 'remote', key, cmd: 'no' }); expect(pub(g).serie).toMatchObject({ suite: 0, mieux: 1 });
    parler({ t: 'remote', key, cmd: 'skip' }); expect(pub(g)).toMatchObject({ phase: 'bilan', serie: { pts: 1 } });
  });

  it('sans fin : seulement le buzz, comme avant', () => {
    g = partie({}); g.test = { ...g.test, infinite: { categories: ['quizz'], difficulties: [], keywords: [] } };
    g.start(); expect(pub(g)).toMatchObject({ phase: 'intro', total: 0 });
  });
});

describe('QuizzBuzz : tournoi', () => {
  let g: InstanceType<typeof HostGame>;
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); recus = []; });
  afterEach(() => { g?.destroy(); vi.useRealTimers(); });
  const tournoi = (noms: string[], r: Partial<GameSettings> = {}, nBuzz = 2) => { presents = [...noms]; g = partie({ tournoi: true, duelQuestions: 1, ...r }, noms, nBuzz); g.start(); };
  const trouve = async (pid: string) => { await jusqua(g, 'listen'); parler({ t: 'buzz', pid }); g.judge(pid, true); expect(pub(g).phase).toBe('reveal'); };
  const score = (pid: string) => pub(g).players.find((p) => p.pid === pid)!.score;
  /** un tour de « 4 à la suite » : `n` bonnes réponses puis on arrête */
  const tour = async (reussites: Record<string, number>) => {
    await jusqua(g, 'grille');
    const { pid, arbitre } = pub(g).grille!;
    parler({ t: 'theme', pid, i: pub(g).grille!.themes.findIndex((t) => !t.pris) }); await jusqua(g, 'serie');
    for (let i = 0; i < reussites[pid]; i++) g.jugerSuite(true, pub(g).serie!.n);
    if (pub(g).phase === 'serie') g.skip();
    expect(pub(g).phase).toBe('bilan'); g.skip();
    return { pid, arbitre };
  };

  it('5 joueurs : 5 -> 4 -> 2 -> 1, compteurs à zéro, les sortis arbitrent et ne buzzent plus', async () => {
    tournoi(['a', 'b', 'c', 'd', 'e'], {}, 4);
    expect(pub(g)).toMatchObject({ phase: 'epreuve', epreuve: { id: 'buzz', n: 3 }, tournoi: { places: 4, elimines: [] } });
    for (const p of ['a', 'b', 'c', 'd']) { await trouve(p); g.skip(); }
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { sortis: ['e'], elimines: [{ pid: 'e', k: 0 }] } });
    expect(score('a')).toBeGreaterThan(0); expect(pub(g).players.at(-1)!.pid).toBe('e');
    await jusqua(g, 'epreuve');
    expect(score('a')).toBe(0); expect(pub(g)).toMatchObject({ epreuve: { id: 'suite' }, tournoi: { places: 2 }, duel: undefined }); expect(pub(g).tournoi!.enCourse).toHaveLength(4);
    const vus: string[] = [];
    for (let i = 0; i < 4; i++) { const t = await tour({ a: 4, b: 1, c: 3, d: 0 }); vus.push(t.pid); expect(t.arbitre).toBe('e'); }
    expect(vus.sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(pub(g)).toMatchObject({ phase: 'verdict' }); expect(pub(g).tournoi!.sortis!.sort()).toEqual(['b', 'd']);
    expect(pub(g).players.map((p) => p.pid)).toEqual(['a', 'c', 'b', 'd', 'e']);
    await jusqua(g, 'listen'); expect(pub(g)).toMatchObject({ epreuve: { id: 'duel' }, duel: ['a', 'c'] });
    parler({ t: 'buzz', pid: 'b' }); expect(pub(g).phase).toBe('listen');
    parler({ t: 'buzz', pid: 'c' }); g.judge('c', true); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'end', tournoi: { enCourse: ['c'] } });
    expect(pub(g).players.map((p) => [p.pid, p.rank])).toEqual([['c', 1], ['a', 2], ['b', 3], ['d', 4], ['e', 5]]);
    const soiree = JSON.parse(localStorage.getItem('buzzik.soiree')!).players as { name: string; points: number }[];
    expect(soiree.map((p) => [p.name, p.points])).toEqual([['c', 10], ['a', 7], ['b', 5], ['d', 3], ['e', 1]]);
    expect(pub(g).trophies!.some((t) => t.id === 'touriste')).toBe(false);
    g.backToLobby(); expect(pub(g)).toMatchObject({ phase: 'lobby', tournoi: { elimines: [] } }); expect(pub(g).players.every((p) => p.rank === 1)).toBe(true);
    g.start(); expect(pub(g).tournoi!.enCourse).toHaveLength(5);
  });

  it('égalité à la limite : barrage au buzz entre ces personnes, question jamais posée, sans fin impossible', async () => {
    tournoi(['a', 'b', 'c', 'd'], {}, 2);
    await trouve('a'); g.skip(); await trouve('b'); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { barrage: { pids: ['c', 'd'], places: 1, n: 0 } } }); expect(pub(g).tournoi!.sortis).toBeUndefined();
    await jusqua(g, 'listen');
    expect(pub(g)).toMatchObject({ duel: ['c', 'd'], idx: 0, total: 0, rules: { pointsRight: 1 } }); expect(g.state.trackIds).not.toContain(g.track()!.id);
    parler({ t: 'buzz', pid: 'a' }); expect(pub(g).phase).toBe('listen');
    const q1 = g.track()!.id; parler({ t: 'buzz', pid: 'c' }); g.judge('c', false); parler({ t: 'buzz', pid: 'd' }); g.judge('d', false);
    await jusqua(g, 'reveal'); await jusqua(g, 'listen'); expect(g.track()!.id).not.toBe(q1); expect(pub(g).idx).toBe(1);
    parler({ t: 'buzz', pid: 'd' }); g.judge('d', true); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { sortis: ['c'], barrage: undefined } });
    // deuxième épreuve : trois scores nuls -> barrage pour deux places, personne ne trouve jamais
    for (let i = 0; i < 3; i++) await tour({ a: 0, b: 0, d: 0 });
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { barrage: { places: 2 } } });
    for (let i = 0; i < 30 && !(pub(g).phase === 'verdict' && !pub(g).tournoi!.barrage); i++) { g.skip(); expect(i).toBeLessThan(25); }
    expect(pub(g).tournoi!.enCourse).toHaveLength(2); expect(pub(g).tournoi!.elimines).toHaveLength(2);
    // finale sans bonne réponse : barrage avec une question longue
    g.skip(); expect(pub(g).epreuve!.id).toBe('duel'); await jusqua(g, 'listen'); g.skip(); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { barrage: { places: 1 } } });
    await jusqua(g, 'listen'); expect(pub(g).lecture).toBeDefined(); const [x] = pub(g).duel!;
    parler({ t: 'buzz', pid: x }); g.judge(x, true); g.skip(); expect(pub(g)).toMatchObject({ phase: 'end', tournoi: { enCourse: [x] } });
  });

  it('3 joueurs : personne ne sort après le buzz, les points sont gardés ; 2 joueurs : idem jusqu\'à la finale', async () => {
    tournoi(['a', 'b', 'c'], {}, 1);
    await trouve('b'); const pts = score('b'); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { sortis: [], places: 3 } }); g.skip(); expect(score('b')).toBe(pts);
    g.destroy(); tournoi(['a', 'b'], {}, 1); await trouve('a'); g.skip(); g.skip(); await tour({ a: 0, b: 1 }); await tour({ a: 0, b: 1 });
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { sortis: [] } }); g.skip(); expect(pub(g).epreuve!.id).toBe('duel'); expect(score('a')).toBeGreaterThan(0);
  });

  it('cap de points : place assurée, plus de buzz, et l\'épreuve s\'arrête quand les places sont prises', async () => {
    tournoi(['a', 'b', 'c', 'd'], { capTournoi: 3 }, 9);
    expect(pub(g).tournoi).toMatchObject({ places: 3, cap: 3, qualifies: [] });
    // niveaux 1, 2, 3, 1, 2, 3… : a = 1 + 2 = 3 points
    await trouve('a'); expect(pub(g).tournoi!.qualifies).toEqual([]); g.skip(); await trouve('a');
    expect(pub(g).tournoi!.qualifies).toEqual(['a']); g.skip(); await jusqua(g, 'listen');
    parler({ t: 'buzz', pid: 'a' }); expect(pub(g).phase).toBe('listen'); // a ne buzze plus
    // tous les autres se trompent : la question s'arrête sans attendre a
    for (const x of ['b', 'c', 'd']) { parler({ t: 'buzz', pid: x }); g.judge(x, false); }
    expect(pub(g).phase).toBe('reveal'); g.skip();
    presents = ['b', 'c', 'd']; await avancer(50_000); // a pose son téléphone : sa place reste gagnée
    while (pub(g).phase !== 'intro') g.skip();
    g.adjust('b', 3); expect(pub(g).tournoi!.qualifies).toEqual(['a', 'b']);
    await trouve('c'); g.adjust('c', 3); expect(pub(g).idx).toBeLessThan(8); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { sortis: ['d'], barrage: undefined } });
    g.skip(); expect(pub(g)).toMatchObject({ epreuve: { id: 'suite' } }); expect(pub(g).tournoi).toMatchObject({ enCourse: ['a', 'b', 'c'], cap: undefined, qualifies: undefined });
  });

  it('cap : 9 par défaut, 0 = sans cap ; les places restantes vont aux meilleurs scores ; un départ n\'enlève pas une place gagnée', async () => {
    tournoi(['a', 'b', 'c', 'd'], { capTournoi: undefined }, 3); expect(pub(g).tournoi!.cap).toBe(9); g.destroy();
    tournoi(['a', 'b', 'c', 'd'], { capTournoi: 0 }, 3); expect(pub(g).tournoi!.cap).toBeUndefined(); g.adjust('a', 50); await trouve('a'); g.destroy();
    tournoi(['a', 'b', 'c', 'd'], { capTournoi: 9 }, 2);
    g.adjust('a', 9); g.adjust('b', 4); g.adjust('c', 2); await trouve('b'); g.skip(); await jusqua(g, 'listen'); g.skip(); g.skip();
    expect(pub(g).tournoi).toMatchObject({ sortis: ['d'] }); g.destroy();
    tournoi(['a', 'b', 'c', 'd', 'e', 'f'], { capTournoi: 9 }, 4); expect(pub(g).tournoi!.places).toBe(4);
    for (const x of ['a', 'b', 'c']) g.adjust(x, 9);
    g.kick('d'); g.kick('e'); presents = ['a', 'b', 'c', 'f']; expect(pub(g).tournoi!.places).toBe(3);
    await trouve('f'); g.adjust('f', 9); g.skip();
    expect(pub(g)).toMatchObject({ phase: 'verdict', tournoi: { sortis: [], barrage: undefined } });
  });

  it('seul en salle : pas de tournoi ; les autres partent : la dernière personne gagne', async () => {
    tournoi(['a']); expect(pub(g).phase).toBe('lobby'); g.destroy();
    tournoi(['a', 'b', 'c', 'd']); await jusqua(g, 'listen');
    for (const p of ['b', 'c', 'd']) { presents = ['a']; parler({ t: 'leave', pid: p }); }
    await avancer(500); expect(pub(g)).toMatchObject({ phase: 'end', tournoi: { enCourse: ['a'] } });
  });

  it('téléphone éteint depuis longtemps : ne prend pas une place ; arrivée tardive : regarde', async () => {
    tournoi(['a', 'b', 'c', 'd', 'e'], { listenTime: 60 }, 2);
    await trouve('e'); presents = ['a', 'b', 'c', 'd']; g.skip(); await jusqua(g, 'listen'); await avancer(50_000);
    parler({ t: 'buzz', pid: 'a' }); g.judge('a', true); g.skip(); // e a des points mais n'est plus là : 4 présents, 3 places
    expect(pub(g).tournoi!.barrage).toMatchObject({ pids: ['b', 'c', 'd'], places: 2, surs: ['a'] });
    for (const p of ['b', 'c']) { await jusqua(g, 'listen'); parler({ t: 'buzz', pid: p }); g.judge(p, true); g.skip(); }
    expect(pub(g).tournoi!.sortis!.sort()).toEqual(['d', 'e']);
    parler({ t: 'hello', pid: 'z', name: 'z', emoji: 'x' }); await avancer(200);
    expect(pub(g).tournoi!.enCourse).not.toContain('z'); expect(pub(g).players.at(-1)!.pid).toBe('z');
  });

  it('partie rechargée en plein barrage : même question, mêmes personnes ; les équipes et le sans fin ne se mélangent pas au tournoi', async () => {
    tournoi(['a', 'b', 'c', 'd'], { teams: 2 }, 1); expect(pub(g).teams).toBe(0);
    await trouve('a'); g.skip(); expect(pub(g).tournoi!.barrage!.pids).toEqual(['b', 'c', 'd']); await jusqua(g, 'listen'); await avancer(300);
    const q = g.track()!.id, s = HostGame.saved('t')!; g.destroy();
    g = new HostGame(g.test, quizz.byId, quizz.tracks, { pin: '123456', local: true, trackIds: s.trackIds, restore: s, transport: canal(), quizz });
    expect(g.track()!.id).toBe(q); expect(pub(g).duel).toEqual(['b', 'c', 'd']); g.togglePause(); await trouve('c'); expect(pub(g).found[0].pid).toBe('c');
    g.destroy(); g = partie({ tournoi: true }); g.test = { ...g.test, infinite: { categories: ['quizz'], difficulties: [], keywords: [] } };
    g.start(); expect(pub(g)).toMatchObject({ phase: 'intro', tournoi: undefined });
  });
});
