import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Msg } from '../net/protocol';
import { DEFAULT_SETTINGS, type BlindTest, type GameSettings, type Track } from '../types';

// Le réseau et le cloud sont remplacés : on teste le moteur TimeBuzz seul.
const sent: Msg[] = [];
let incoming: (m: Msg) => void = () => {};
vi.mock('../net/transport', () => ({
  openTransport: () => ({
    send: (m: Msg) => { sent.push(m); },
    onMessage: (cb: (m: Msg) => void) => { incoming = cb; },
    onStatus: () => {},
    close: () => {},
  }),
}));
vi.mock('../cloud', () => ({ pushResult: vi.fn(), reportTrack: vi.fn(), pushPlayed: vi.fn() }));

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear() };
};
let HostGame: typeof import('./engine').HostGame;
beforeAll(async () => {
  Object.assign(globalThis, { window: globalThis, localStorage: mem(), sessionStorage: mem() });
  HostGame = (await import('./engine')).HostGame;
});

const T = (id: string, year: number | undefined, difficulty: 1 | 2 | 3 = 1): Track => ({ id, title: id, category: 'film', difficulty, audio: '', year });
const tracks = [T('a', 1994), T('b', undefined), T('c', 2001, 3)];

function make(settings: Partial<GameSettings> = {}) {
  const test: BlindTest = {
    id: 't', name: 'x', trackIds: tracks.map((t) => t.id), createdAt: 0, updatedAt: 0,
    settings: { ...DEFAULT_SETTINGS, target: 'annee', mode: 'buzzer', specials: false, finalTriple: false, maxPoints: 10, ...settings },
  };
  const g = new HostGame(test, new Map(tracks.map((t) => [t.id, t])), tracks, { pin: '123456', local: true, trackIds: test.trackIds });
  for (const pid of ['p1', 'p2']) incoming({ t: 'hello', pid, name: pid, emoji: '🦊' });
  return g;
}
const guess = (pid: string, text: string, gid = 1) => incoming({ t: 'guess', pid, text, gid });
const verdicts = (pid: string) => sent.filter((m): m is Extract<Msg, { t: 'verdict' }> => m.t === 'verdict' && m.to === pid);
const toListen = (g: InstanceType<typeof HostGame>) => { g.start(); g.skip(); };
const games: InstanceType<typeof HostGame>[] = [];
afterEach(() => { games.splice(0).forEach((g) => g.destroy()); sent.length = 0; });

describe('moteur TimeBuzz', () => {
  it('toute partie « annee » est jouée en réponse écrite, même si le mode vaut buzzer', () => {
    const g = make(); games.push(g);
    expect(g.pub().mode).toBe('ecrit');
    expect(g.pub().target).toBe('annee');
  });

  it('une musique sans année est sautée', () => {
    const g = make(); games.push(g);
    g.start();
    expect(g.state.trackIds).toEqual(['a', 'c']);
  });

  it('l\'écoute montre l\'œuvre sans l\'année ni la difficulté', () => {
    const g = make(); games.push(g);
    toListen(g);
    const p = g.pub();
    expect(p.phase).toBe('listen');
    expect(p.shown?.title).toBe('a');
    expect(p.shown).not.toHaveProperty('year');
    expect(p.diff).toBeUndefined();
    expect(p.card).toBeUndefined();
  });

  it('une seule réponse par joueur, rien de révélé (simple accusé), pas de bulle', () => {
    const g = make(); games.push(g);
    toListen(g);
    guess('p1', '1994', 1);
    expect(verdicts('p1').at(-1)).toMatchObject({ v: 'ok', pts: undefined });
    guess('p1', '2000', 2);
    expect(verdicts('p1').at(-1)?.v).toBe('deja');
    expect(g.state.guesses).toHaveLength(1);
    expect(g.state.guesses?.[0].year).toBe(1994);
    expect(g.pub().wrongs).toEqual([]);
    expect(g.pub().answered).toEqual(['p1']);
    expect(g.state.players.find((p) => p.pid === 'p1')?.score).toBe(0); // points seulement à la révélation
  });

  it('un texte qui n\'est pas une année à 4 chiffres n\'est pas enregistré', () => {
    const g = make(); games.push(g);
    toListen(g);
    guess('p1', 'Le Roi Lion');
    expect(verdicts('p1').at(-1)?.v).toBe('non');
    expect(g.state.guesses ?? []).toHaveLength(0);
  });

  it('révélation : points selon l\'écart (facile, fenêtre 6), classés du plus proche au plus loin', () => {
    const g = make(); games.push(g);
    toListen(g);
    guess('p1', '1995', 1); // écart 1 → 8
    guess('p2', '1994', 1); // exact → 10
    g.skip(); // révéler
    const pub = g.pub();
    expect(pub.phase).toBe('reveal');
    expect(pub.card?.year).toBe(1994);
    expect(pub.yearRes?.map((r) => [r.pid, r.pts, r.gap])).toEqual([['p2', 10, 0], ['p1', 8, 1]]);
    expect(g.state.players.find((p) => p.pid === 'p2')?.score).toBe(10);
    expect(g.state.players.find((p) => p.pid === 'p1')?.score).toBe(8);
    expect(pub.found.map((f) => f.pid)).toEqual(['p2', 'p1']);
  });

  it('trop loin = 0 point et pas « trouvé »', () => {
    const g = make(); games.push(g);
    toListen(g);
    guess('p1', '1980', 1);
    g.skip();
    expect(g.pub().yearRes?.[0]).toMatchObject({ pid: 'p1', pts: 0, gap: 14 });
    expect(g.pub().found).toEqual([]);
  });

  it('personne ne reçoit de points avant la révélation, et tous répondu = révélation rapide', () => {
    const g = make(); games.push(g);
    toListen(g);
    const before = g.state.deadline;
    guess('p1', '1990', 1);
    guess('p2', '1991', 1);
    expect(g.state.deadline).toBeLessThanOrEqual(Date.now() + 1300);
    expect(g.state.deadline).toBeLessThan(before);
  });
});

describe('moteur TimeBuzz : objets & monuments (sans musique)', () => {
  const objet: Track = { id: 'pyramide', title: 'Pyramide de Khéops', detail: 'fin de construction', category: 'objet', difficulty: 1, year: -2560, credit: 'Pyramide.jpg' };
  const eiffel: Track = { id: 'eiffel', title: 'Tour Eiffel', detail: 'fin de construction', category: 'objet', difficulty: 1, year: 1889 };
  function makeObj(list: Track[]) {
    const test: BlindTest = {
      id: 't2', name: 'objets', trackIds: list.map((t) => t.id), createdAt: 0, updatedAt: 0,
      settings: { ...DEFAULT_SETTINGS, target: 'annee', mode: 'ecrit', specials: false, finalTriple: false, maxPoints: 10 },
    };
    const g = new HostGame(test, new Map(list.map((t) => [t.id, t])), list, { pin: '654321', local: true, trackIds: test.trackIds });
    for (const pid of ['p1', 'p2']) incoming({ t: 'hello', pid, name: pid, emoji: '🦊' });
    return g;
  }

  it('la question passe de l\'intro à l\'écoute sans audio, avec le détail et sans l\'année', () => {
    const g = makeObj([eiffel, objet]); games.push(g);
    g.start();
    expect(g.pub().phase).toBe('intro');
    expect(g.pub().shown?.detail).toBe('fin de construction');
    g.skip();
    const p = g.pub();
    expect(p.phase).toBe('listen');
    expect(p.shown?.title).toBe('Tour Eiffel');
    expect(p.shown).not.toHaveProperty('year');
    g.skip();
    expect(g.pub().phase).toBe('reveal');
    expect(g.pub().card?.year).toBe(1889);
    expect(g.pub().encore).toBeUndefined(); // pas de « Encore ! » sans musique
  });

  it('année négative acceptée, fenêtre élargie : Khéops à 300 ans près marque encore', () => {
    const g = makeObj([objet]); games.push(g);
    toListen(g);
    guess('p1', '-2560', 1);
    guess('p2', '2260 av. J.-C.', 1);
    g.skip();
    const res = g.pub().yearRes!;
    expect(res.map((r) => [r.pid, r.guess, r.gap])).toEqual([['p1', -2560, 0], ['p2', -2260, 300]]);
    expect(res[0].pts).toBe(10);
    expect(res[1].pts).toBeGreaterThan(5);
  });

  it('Tour Eiffel : 10 ans d\'écart marquent, alors qu\'une musique facile à 10 ans ne marque pas', () => {
    const g = makeObj([eiffel]); games.push(g);
    toListen(g);
    guess('p1', '1899', 1);
    g.skip();
    expect(g.pub().yearRes?.[0].pts).toBe(5);
  });
});
