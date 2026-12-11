import { describe, expect, it } from 'vitest';
import { computeTrophies, type RoundRecord } from './trophies';

const players = [
  { pid: 'a', name: 'Alice', emoji: '🦊' },
  { pid: 'b', name: 'Bob', emoji: '🐼' },
  { pid: 'c', name: 'Chloé', emoji: '🐸' },
];
const round = (over: Partial<RoundRecord> = {}): RoundRecord => ({ category: 'film', found: [], missed: [], wrongs: [], ...over });
const ids = (r: RoundRecord[], p = players) => computeTrophies(r, p, () => 0).map((t) => `${t.id}:${t.pid}`);

describe('trophées', () => {
  it('rien sans donnée', () => {
    expect(computeTrophies([], players)).toEqual([]);
    expect(computeTrophies([round()], [])).toEqual([]);
    expect(ids([round()])).toEqual([]);
  });

  it('Éclair : le plus rapide en moyenne, au moins 2 trouvailles', () => {
    const r = [
      round({ found: [{ pid: 'a', ms: 5000, pts: 2 }, { pid: 'b', ms: 1000, pts: 2 }] }),
      round({ found: [{ pid: 'a', ms: 3000, pts: 2 }] }),
    ];
    expect(ids(r)).toContain('eclair:a'); // Bob n'a qu'une trouvaille : pas éligible
    const t = computeTrophies(r, players).find((x) => x.id === 'eclair')!;
    expect(t.detail).toBe('4 s en moyenne');
  });

  it('Éclair : pas de trophée avec une seule trouvaille chacun', () => {
    expect(ids([round({ found: [{ pid: 'a', ms: 1000, pts: 2 }] }), round({ found: [{ pid: 'b', ms: 1000, pts: 2 }] })])).not.toContain('eclair:a');
  });

  it('Sniper : meilleur taux de réussite', () => {
    const r = [
      round({ found: [{ pid: 'a', ms: 1000, pts: 2 }, { pid: 'b', ms: 2000, pts: 2 }], missed: ['c'] }),
      round({ found: [{ pid: 'a', ms: 1000, pts: 2 }, { pid: 'b', ms: 2000, pts: 2 }], missed: ['b'] }),
    ];
    // Alice 2/2 ; Bob 2/3
    expect(ids(r)).toContain('sniper:a');
  });

  it('Roi / Reine : le plus de points dans une catégorie, au moins 2 trouvailles', () => {
    const r = [
      round({ category: 'serie', found: [{ pid: 'b', ms: 1, pts: 5 }] }),
      round({ category: 'serie', found: [{ pid: 'b', ms: 1, pts: 5 }] }),
      round({ category: 'film', found: [{ pid: 'a', ms: 1, pts: 20 }] }),
    ];
    const t = computeTrophies(r, players).find((x) => x.id === 'roi')!;
    expect(t.pid).toBe('b');
    expect(t.title).toBe('Roi / Reine des séries');
  });

  it('Buzz de l\'enfer : le plus de buzz ratés', () => {
    const r = [round({ missed: ['c', 'a'] }), round({ missed: ['c'] })];
    expect(ids(r)).toContain('buzz:c');
    expect(computeTrophies([round()], players).some((t) => t.id === 'buzz')).toBe(false);
  });

  it('Réponse WTF : jamais une réponse « presque »', () => {
    const r = [round({ wrongs: [{ pid: 'a', text: 'Presque', close: true }, { pid: 'b', text: 'Banane', close: false }] })];
    const t = computeTrophies(r, players, () => 0).find((x) => x.id === 'wtf')!;
    expect(t.pid).toBe('b');
    expect(t.detail).toContain('Banane');
    expect(computeTrophies([round({ wrongs: [{ pid: 'a', text: 'Presque', close: true }] })], players).some((x) => x.id === 'wtf')).toBe(false);
  });

  it('Touriste : le moins de trouvailles, seulement à 3 joueurs ou plus', () => {
    const r = [round({ found: [{ pid: 'a', ms: 1, pts: 1 }, { pid: 'b', ms: 1, pts: 1 }] }), round({ found: [{ pid: 'a', ms: 1, pts: 1 }] })];
    expect(ids(r)).toContain('touriste:c');
    expect(ids(r, players.slice(0, 2))).not.toContain('touriste:c');
  });

  it('Touriste : personne si tout le monde est à égalité', () => {
    const r = [round({ found: [{ pid: 'a', ms: 1, pts: 1 }, { pid: 'b', ms: 1, pts: 1 }, { pid: 'c', ms: 1, pts: 1 }] })];
    expect(ids(r).some((x) => x.startsWith('touriste'))).toBe(false);
  });

  it('une partie complète donne jusqu\'à 6 trophées', () => {
    const r = [
      round({ found: [{ pid: 'a', ms: 1000, pts: 2 }, { pid: 'b', ms: 4000, pts: 2 }], missed: ['b'], wrongs: [{ pid: 'c', text: 'Truc', close: false }] }),
      round({ found: [{ pid: 'a', ms: 2000, pts: 2 }, { pid: 'b', ms: 3000, pts: 2 }] }),
    ];
    const t = computeTrophies(r, players, () => 0);
    expect(t.map((x) => x.id)).toEqual(['eclair', 'sniper', 'roi', 'buzz', 'wtf', 'touriste']);
  });
});
