import { describe, expect, it } from 'vitest';
import { addToSoiree, emptySoiree, isStale, placePoints, SOIREE_GAP_MS } from './soiree';

const T0 = 1_700_000_000_000;

describe('points de soirée', () => {
  it('1er 10, 2e 7, 3e 5, 4e 3, ensuite 1', () => {
    expect([1, 2, 3, 4, 5, 9].map(placePoints)).toEqual([10, 7, 5, 3, 1, 1]);
  });
});

describe('classement de la soirée', () => {
  const g1 = [{ name: 'Alice', score: 10 }, { name: 'Bob', score: 7 }, { name: 'Chloé', score: 3 }];
  it('ajoute les points selon la place', () => {
    const s = addToSoiree(null, g1, T0);
    expect(s.games).toBe(1);
    expect(s.players.map((p) => [p.name, p.points])).toEqual([['Alice', 10], ['Bob', 7], ['Chloé', 5]]);
  });
  it('reconnaît les joueurs par pseudo (casse, accents) et cumule', () => {
    let s = addToSoiree(null, g1, T0);
    s = addToSoiree(s, [{ name: 'chloe', score: 9 }, { name: 'ALICE', score: 4 }, { name: 'Bob', score: 1 }], T0 + 3600_000);
    expect(s.games).toBe(2);
    expect(s.players.find((p) => p.key === 'chloe')!.points).toBe(15);
    expect(s.players.find((p) => p.name === 'ALICE')!.points).toBe(17);
    expect(s.players.find((p) => p.key === 'alice')!.wins).toBe(1);
    expect(s.players).toHaveLength(3);
  });
  it('égalité : même place', () => {
    const s = addToSoiree(null, [{ name: 'A', score: 5 }, { name: 'B', score: 5 }, { name: 'C', score: 1 }], T0);
    expect(s.players.map((p) => p.points).sort((a, b) => b - a)).toEqual([10, 10, 5]);
  });
  it('remise à zéro après 12 h sans partie', () => {
    const s = addToSoiree(null, g1, T0);
    expect(isStale(s, T0 + SOIREE_GAP_MS)).toBe(false);
    expect(isStale(s, T0 + SOIREE_GAP_MS + 1)).toBe(true);
    const next = addToSoiree(s, [{ name: 'Zoé', score: 1 }], T0 + SOIREE_GAP_MS + 1000);
    expect(next.games).toBe(1);
    expect(next.players.map((p) => p.name)).toEqual(['Zoé']);
    expect(next.startedAt).toBe(T0 + SOIREE_GAP_MS + 1000);
  });
  it('pas de remise à zéro avant 12 h', () => {
    const s = addToSoiree(null, g1, T0);
    expect(addToSoiree(s, g1, T0 + 11 * 3600_000).games).toBe(2);
  });
  it('soirée vide', () => {
    expect(emptySoiree(T0).games).toBe(0);
  });
});
