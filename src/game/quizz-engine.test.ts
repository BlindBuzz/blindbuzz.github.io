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
