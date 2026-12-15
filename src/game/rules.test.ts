import { describe, expect, it } from 'vitest';
import { artistParts, balanceTeams, bonusPoints, ageFactor, fmtYear, parseYear, yearPoints, drawIds, gameMix, hintParts, leastFilledTeam, pickSpecial, encoreState, replayIds, scaled, specialMult, teamTotals, toggleVote, trackHint } from './rules';
import type { Filters } from '../types';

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
  it('TimeBuzz : seulement « points doublés », jamais rapide / éclair / bonus', () => {
    for (const r of [0, 0.3, 0.6, 0.99]) expect(pickSpecial({ ...base, yearGame: true, rng: seq(0, r) })).toBe('double');
    expect(pickSpecial({ ...base, yearGame: true, rng: () => 0.99 })).toBeUndefined();
    expect(pickSpecial({ ...base, yearGame: true, specials: false, rng: () => 0 })).toBeUndefined();
  });
  it('TimeBuzz : la finale ×3 reste', () => {
    expect(pickSpecial({ ...base, yearGame: true, idx: 19, rng: () => 0 })).toBe('final');
  });
  it('partie sans fin : pas de finale', () => {
    expect(pickSpecial({ ...base, total: 0, idx: 19, finalTriple: true, rng: () => 0.99 })).toBeUndefined();
  });
});

describe('TimeBuzz : parseYear', () => {
  it('4 chiffres exactement (espaces autour tolérés)', () => {
    expect(parseYear('1994')).toBe(1994);
    expect(parseYear('  1994 ')).toBe(1994);
  });
  it('1 à 4 chiffres acceptés', () => {
    expect(parseYear('94')).toBe(94);
    expect(parseYear('199')).toBe(199);
    expect(parseYear('7')).toBe(7);
  });
  it('avant J.-C. : « - » devant ou « av » derrière', () => {
    expect(parseYear('-2560')).toBe(-2560);
    expect(parseYear('- 776')).toBe(-776);
    expect(parseYear('2560 av')).toBe(-2560);
    expect(parseYear('2560 av.')).toBe(-2560);
    expect(parseYear('2560 av. J.-C.')).toBe(-2560);
    expect(parseYear('2560 Av JC')).toBe(-2560);
    expect(parseYear('480 avant JC')).toBe(-480);
    expect(parseYear('480 avant J.-C.')).toBe(-480);
  });
  it('texte non numérique, 5 chiffres, zéro ou vide = rien', () => {
    for (const t of ['Le Roi Lion', '19944', '19 94', '', 'mil neuf cent', '1994a', '0', '-0', '0 av', '-', 'av', '2560 apres']) expect(parseYear(t)).toBeUndefined();
  });
});

describe('TimeBuzz : fmtYear', () => {
  it('« av. J.-C. » si négatif', () => {
    expect(fmtYear(1889)).toBe('1889');
    expect(fmtYear(-2560)).toBe('2560 av. J.-C.');
    expect(fmtYear(-44)).toBe('44 av. J.-C.');
  });
});

describe('TimeBuzz : objets anciens (facteur d\'ancienneté)', () => {
  it('âge / 40 ans, au moins 1', () => {
    expect(ageFactor(1889, 2026)).toBeCloseTo(3.425, 3);
    expect(ageFactor(-2560, 2026)).toBeCloseTo(114.65, 2);
    expect(ageFactor(2010, 2026)).toBe(1);
    expect(ageFactor(2026, 2026)).toBe(1);
  });
  it('la fenêtre s\'élargit : Tour Eiffel (facile, ×3,4) pardonne 10 ans', () => {
    const f = ageFactor(1889, 2026);
    expect(yearPoints(1899, 1889, 1, 10)).toBe(0); // sans facteur : fenêtre de 6 ans dépassée
    expect(yearPoints(1899, 1889, 1, 10, f)).toBe(5); // fenêtre 20,5 ans : 10 × (1 − 10 / 20,55)
    expect(yearPoints(1889, 1889, 1, 10, f)).toBe(10);
  });
  it('pyramide (−2560) : à 300 ans près, il reste des points', () => {
    const f = ageFactor(-2560, 2026);
    expect(yearPoints(-2260, -2560, 1, 10, f)).toBeGreaterThan(5);
    expect(yearPoints(-2560, -2560, 3, 10, f)).toBe(10);
  });
  it('facteur 1 = comportement des musiques', () => {
    expect(yearPoints(1995, 1994, 1, 10, 1)).toBe(8);
  });
});

describe('TimeBuzz : yearPoints', () => {
  it('année exacte = max, quelle que soit la difficulté', () => {
    for (const d of [1, 2, 3] as const) expect(yearPoints(1994, 1994, d, 10)).toBe(10);
    expect(yearPoints(1994, 1994, 1, 7)).toBe(7);
  });
  it('facile (fenêtre 6) : écart 1 → 8, écart 3 → 5, écart 6 → 0', () => {
    expect(yearPoints(1995, 1994, 1, 10)).toBe(8);
    expect(yearPoints(1991, 1994, 1, 10)).toBe(5);
    expect(yearPoints(2000, 1994, 1, 10)).toBe(0);
    expect(yearPoints(1988, 1994, 1, 10)).toBe(0);
  });
  it('difficile (fenêtre 12) : écart 3 → 8, écart 6 → 5, écart 12 → 0', () => {
    expect(yearPoints(1997, 1994, 3, 10)).toBe(8);
    expect(yearPoints(1988, 1994, 3, 10)).toBe(5);
    expect(yearPoints(2006, 1994, 3, 10)).toBe(0);
  });
  it('moyen (fenêtre 9) : écart 3 → 7, écart 9 → 0 ; plus la musique est dure, plus on pardonne', () => {
    expect(yearPoints(1991, 1994, 2, 10)).toBe(7);
    expect(yearPoints(2003, 1994, 2, 10)).toBe(0);
    expect(yearPoints(1991, 1994, 3, 10)).toBeGreaterThan(yearPoints(1991, 1994, 1, 10));
  });
  it('la manche spéciale multiplie ensuite', () => {
    expect(scaled(yearPoints(1995, 1994, 1, 10), 'double')).toBe(16);
    expect(scaled(yearPoints(1994, 1994, 2, 10), 'final')).toBe(30);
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

// ---------- rejouer ----------
const F: Filters = { categories: [], difficulties: [], keywords: [] };
const ids = (n: number) => Array.from({ length: n }, (_, i) => 't' + i);
/** banque factice : tire les premiers identifiants hors exclusion */
const bankPick = (all: string[]) => (_f: Filters, n: number, ex: Set<string>) => all.filter((id) => !ex.has(id)).slice(0, n);
const rev = <T,>(a: T[]) => [...a].reverse();

describe('rejouer : nouvelle liste', () => {
  it('drawIds évite ce qui vient d\'être joué quand la banque le permet', () => {
    const all = ids(10);
    const out = drawIds((ex) => all.filter((i) => !ex.has(i)).slice(0, 4), 4, new Set(['t0', 't1']));
    expect(out).toEqual(['t2', 't3', 't4', 't5']);
  });
  it('drawIds complète sans exclusion quand il en manque (les nouveaux d\'abord, sans doublon)', () => {
    const all = ids(5);
    const out = drawIds((ex) => all.filter((i) => !ex.has(i)).slice(0, 4), 4, new Set(['t0', 't1', 't2']));
    expect(out).toEqual(['t3', 't4', 't0', 't1']);
  });
  it('partie tirée au sort : nouveau tirage sans les extraits joués', () => {
    const all = ids(40);
    const out = replayIds({ trackIds: all.slice(0, 10), infinite: false, gen: { filters: F, count: 10 }, played: all.slice(0, 10), pick: bankPick(all), shuffle: rev });
    expect(out).toEqual(all.slice(10, 20));
  });
  it('banque trop petite : on retombe sur les mêmes extraits plutôt que de ne rien jouer', () => {
    const all = ids(10);
    const out = replayIds({ trackIds: all, infinite: false, gen: { filters: F, count: 10 }, played: all, pick: bankPick(all), shuffle: rev });
    expect(out.sort()).toEqual([...all].sort());
  });
  it('blind test fait à la main : même liste, autre ordre', () => {
    const list = ids(5);
    const out = replayIds({ trackIds: list, infinite: false, played: list, pick: bankPick(list), shuffle: rev });
    expect(out).toEqual(rev(list));
    expect(list).toEqual(ids(5));
  });
  it('partie infinie : liste vide (le moteur la remplit)', () => {
    expect(replayIds({ trackIds: ids(3), infinite: true, played: ids(3), pick: bankPick([]), shuffle: rev })).toEqual([]);
  });
});

// ---------- étiquette « ce qu'on cherche » ----------
describe('étiquette de la musique', () => {
  const film = { category: 'film' as const };
  const filmRep = { category: 'film' as const, kind: 'replique' as const };
  const jeu = { category: 'jeu-video' as const };

  it('gameMix : plusieurs catégories ou une réplique', () => {
    expect(gameMix([film, film])).toEqual({ multiCat: false, hasReplique: false });
    expect(gameMix([film, jeu])).toEqual({ multiCat: true, hasReplique: false });
    expect(gameMix([film, filmRep])).toEqual({ multiCat: false, hasReplique: true });
  });
  it('gameMix en partie infinie : déduit des critères (aucune ou plusieurs catégories = mélange)', () => {
    expect(gameMix([film], { ...F, categories: ['film'] }).multiCat).toBe(false);
    expect(gameMix([film], { ...F, categories: [] }).multiCat).toBe(true);
    expect(gameMix([film], { ...F, categories: ['film', 'serie'] }).multiCat).toBe(true);
  });
  it('une seule catégorie sans réplique : rien à afficher', () => {
    expect(trackHint(film, gameMix([film, film]))).toBeUndefined();
  });
  it('catégorie seulement si plusieurs catégories ; « Musique » pour un film dans un mélange', () => {
    const h = trackHint(film, gameMix([film, jeu]))!;
    expect(hintParts(h)).toEqual([{ cat: 'film' }, { kind: 'musique' }]);
    expect(hintParts(trackHint(jeu, gameMix([film, jeu]))!)).toEqual([{ cat: 'jeu-video' }]);
  });
  it('une réplique est toujours signalée, même dans une partie d\'une seule catégorie', () => {
    const mix = gameMix([film, filmRep]);
    expect(hintParts(trackHint(filmRep, mix)!)).toEqual([{ kind: 'replique' }]);
    expect(hintParts(trackHint(film, mix)!)).toEqual([{ kind: 'musique' }]);
    expect(hintParts(trackHint(filmRep, gameMix([filmRep]))!)).toEqual([{ kind: 'replique' }]);
  });
  it('mélange avec réplique : « Film · Réplique » et « Film · Musique »', () => {
    const mix = gameMix([film, filmRep, jeu]);
    expect(hintParts(trackHint(filmRep, mix)!)).toEqual([{ cat: 'film' }, { kind: 'replique' }]);
    expect(hintParts(trackHint(film, mix)!)).toEqual([{ cat: 'film' }, { kind: 'musique' }]);
  });
  it('pas de piste : pas d\'étiquette', () => {
    expect(trackHint(undefined, gameMix([]))).toBeUndefined();
  });
});

// ---------- vote « Encore ! » ----------
describe('vote Encore !', () => {
  it('un clic vote, un second clic annule', () => {
    expect(toggleVote([], 'a')).toEqual(['a']);
    expect(toggleVote(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('majorité stricte des joueurs connectés', () => {
    expect(encoreState([], ['a', 'b', 'c', 'd'])).toEqual({ count: 0, need: 3, reached: false });
    expect(encoreState(['a', 'b'], ['a', 'b', 'c', 'd']).reached).toBe(false); // 2 sur 4 : pas plus de la moitié
    expect(encoreState(['a', 'b', 'c'], ['a', 'b', 'c', 'd']).reached).toBe(true);
    expect(encoreState(['a'], ['a', 'b', 'c']).need).toBe(2);
    expect(encoreState(['a'], ['a']).reached).toBe(true); // un seul joueur
  });
  it('les votes de joueurs partis ne comptent pas, ni les doublons ; personne de connecté = jamais', () => {
    expect(encoreState(['a', 'z', 'a'], ['a', 'b', 'c'])).toEqual({ count: 1, need: 2, reached: false });
    expect(encoreState(['a'], []).reached).toBe(false);
  });
});
