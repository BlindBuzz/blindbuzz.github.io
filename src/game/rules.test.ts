import { describe, expect, it } from 'vitest';
import { artistParts, balanceTeams, bonusPoints, leastFilledTeam, pickSpecial, scaled, specialMult, teamTotals } from './rules';

/** générateur « au hasard » prévisible */
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const base = { idx: 5, total: 20, prevSpecial: false, hasArtist: true, specials: true, finalTriple: true };

describe('multiplicateurs', () => {
  it('double et éclair ×2, finale ×3, le reste ×1', () => {
    expect(specialMult('double')).toBe(2);
    expect(specialMult('flash')).toBe(2);
    expect(specialMult('final')).toBe(3);
    expect(specialMult('rapide')).toBe(1);
    expect(specialMult('bonus')).toBe(1);
    expect(specialMult(undefined)).toBe(1);
  });
  it('le multiplicateur s\'applique aux points perdus aussi', () => {
    expect(scaled(2, 'double')).toBe(4);
    expect(scaled(-1, 'final')).toBe(-3);
    expect(scaled(-2, 'flash')).toBe(-4);
    expect(scaled(2 + 1, 'bonus')).toBe(3); // « ✅ + artiste » : pointsRight + 1
  });
  it('bonus artiste = +50 % des points max, arrondi', () => {
    expect(bonusPoints(10)).toBe(5);
    expect(bonusPoints(5)).toBe(3);
    expect(bonusPoints(1)).toBe(1);
  });
});

describe('pickSpecial', () => {
  it('jamais sur les 2 premières musiques', () => {
    expect(pickSpecial({ ...base, idx: 0, rng: () => 0 })).toBeUndefined();
    expect(pickSpecial({ ...base, idx: 1, rng: () => 0 })).toBeUndefined();
    expect(pickSpecial({ ...base, idx: 2, rng: () => 0 })).toBe('double');
  });
  it('jamais deux d\'affilée', () => {
    expect(pickSpecial({ ...base, prevSpecial: true, rng: () => 0 })).toBeUndefined();
  });
  it('environ 25 % de chance', () => {
    expect(pickSpecial({ ...base, rng: seq(0.24, 0) })).toBe('double');
    expect(pickSpecial({ ...base, rng: seq(0.26, 0) })).toBeUndefined();
  });
  it('désactivées : aucune', () => {
    expect(pickSpecial({ ...base, specials: false, rng: () => 0 })).toBeUndefined();
  });
  it('bonus artiste seulement si la piste a un artiste', () => {
    expect(pickSpecial({ ...base, rng: seq(0, 0.99) })).toBe('bonus');
    expect(pickSpecial({ ...base, hasArtist: false, rng: seq(0, 0.99) })).toBe('flash');
  });
  it('la dernière musique d\'une partie finie : finale ×3, jamais une autre manche', () => {
    expect(pickSpecial({ ...base, idx: 19, rng: () => 0 })).toBe('final');
    expect(pickSpecial({ ...base, idx: 19, prevSpecial: true, rng: () => 0 })).toBe('final');
    expect(pickSpecial({ ...base, idx: 19, finalTriple: false, rng: () => 0 })).toBeUndefined();
  });
  it('partie sans fin : pas de finale', () => {
    expect(pickSpecial({ ...base, total: 0, idx: 19, finalTriple: true, rng: () => 0.99 })).toBeUndefined();
  });
});

describe('équipes', () => {
  it('la moins remplie, la première en cas d\'égalité', () => {
    expect(leastFilledTeam([2, 1, 3])).toBe(1);
    expect(leastFilledTeam([1, 1, 1])).toBe(0);
    expect(leastFilledTeam([0, 0])).toBe(0);
  });
  it('mélange équilibré : tailles à un joueur près, tout le monde placé une fois', () => {
    for (const [n, teams] of [[7, 2], [8, 3], [5, 4], [1, 2], [12, 4]] as const) {
      const pids = Array.from({ length: n }, (_, i) => `p${i}`);
      const m = balanceTeams(pids, teams);
      expect(Object.keys(m).sort()).toEqual([...pids].sort());
      const counts = Array.from({ length: teams }, (_, t) => pids.filter((p) => m[p] === t).length);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });
  it('score d\'équipe = somme des scores, classées', () => {
    const t = teamTotals([{ team: 0, score: 3 }, { team: 1, score: 10 }, { team: 0, score: 4 }, { team: 2, score: 7 }], 3);
    expect(t.map((x) => [x.team, x.score, x.members, x.rank])).toEqual([[1, 10, 1, 1], [0, 7, 2, 2], [2, 7, 1, 2]]);
  });
});

describe('artiste', () => {
  it('accepte chaque artiste d\'un duo', () => {
    expect(artistParts('Daft Punk & Pharrell Williams')).toEqual(['Daft Punk & Pharrell Williams', 'Daft Punk', 'Pharrell Williams']);
    expect(artistParts('Hans Zimmer')).toEqual(['Hans Zimmer', 'Hans Zimmer']);
  });
});
