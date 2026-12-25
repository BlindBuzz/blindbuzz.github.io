import { describe, expect, it } from 'vitest';
import { matches, pickTracks } from './generate';
import { FAMILIES, familiesFor, THEMES, themeCount, TIME_THEMES } from './themes';
import type { Category, Track } from './types';

const CATS: Category[] = ['film', 'serie', 'dessin-anime', 'anime', 'jeu-video', 'chanson', 'tv', 'autre'];
// petite banque factice : toutes les catégories, difficultés, décennies et quelques sagas
const bank: Track[] = [];
let n = 0;
for (const category of CATS) {
  for (const difficulty of [1, 2, 3] as const) {
    for (const year of [1965, 1975, 1985, 1995, 2003, 2012, 2020, 2026, undefined]) {
      const franchise = ['Disney', 'Pokémon', 'Mario', 'Star Wars', undefined][n % 5];
      bank.push({ id: `t${n++}`, title: `Titre ${n}`, category, difficulty, year, franchise, audio: '' });
    }
  }
}

describe('thèmes TimeBuzz (objets & monuments)', () => {
  const obj: Track[] = ['quotidien', 'technologie', 'monuments', 'transports', 'sciences', 'marques', 'loisirs', 'mode'].flatMap((tag, i) => [1, 2, 3].map((d) => (
    { id: `o-${tag}-${d}`, title: `Objet ${tag} ${d}`, category: 'objet' as Category, difficulty: d as 1 | 2 | 3, year: 1800 + i * 10 + d, tags: [tag], audio: undefined }
  )));
  it('ids uniques, aussi différents de ceux de BlindBuzz', () => {
    const ids = [...THEMES, ...TIME_THEMES].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  for (const theme of TIME_THEMES) {
    it(`${theme.name} : des objets avec needYear, jamais sans`, () => {
      const f = { ...theme.filters, needYear: true };
      expect(pickTracks(obj, f, 20).tracks.length).toBeGreaterThan(0);
      expect(themeCount({ ...theme, filters: f }, obj)).toBeGreaterThan(0);
      expect(themeCount(theme, obj)).toBe(0);
    });
  }
  it('chaque thème par tag ne prend que son tag', () => {
    const t = TIME_THEMES.find((x) => x.id === 'objets-monuments')!;
    expect(pickTracks(obj, { ...t.filters, needYear: true }, 20).tracks.every((x) => x.tags![0] === 'monuments')).toBe(true);
  });
  it('les thèmes de BlindBuzz ne contiennent jamais d\'objet', () => {
    for (const th of THEMES) expect(pickTracks([...obj, ...bank], th.filters, 50).tracks.some((x) => x.category === 'objet')).toBe(false);
  });
});

describe('thèmes', () => {
  it('ids uniques et filtres non vides', () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      const f = t.filters;
      expect(f.categories.length + f.difficulties.length + f.keywords.length + (f.tags?.length ?? 0) + (f.yearFrom ? 1 : 0) + (f.yearTo ? 1 : 0)).toBeGreaterThan(0);
    }
  });

  // la banque factice n'a pas de sous-genres : les thèmes par sous-genre sont testés plus bas
  for (const theme of THEMES.filter((t) => !t.filters.tags)) {
    it(`${theme.name} : seulement des pistes qui respectent les filtres`, () => {
      const pick = pickTracks(bank, theme.filters, 20);
      expect(pick.tracks.length).toBeGreaterThan(0);
      for (const t of pick.tracks) {
        expect(matches(t, theme.filters)).toBe(true);
        const f = theme.filters;
        if (f.categories.length) expect(f.categories).toContain(t.category);
        if (f.difficulties.length) expect(f.difficulties).toContain(t.difficulty);
        if (f.yearFrom) expect(t.year!).toBeGreaterThanOrEqual(f.yearFrom);
        if (f.yearTo) expect(t.year!).toBeLessThanOrEqual(f.yearTo);
      }
      expect(themeCount(theme, bank)).toBeGreaterThan(0);
    });
  }
});

describe('thèmes par sous-genre (tags)', () => {
  const mk = (id: string, category: Category, tags: string[]): Track => ({ id, title: id, category, difficulty: 2, year: 2000, tags, audio: '' });
  const tb = [mk('r1', 'chanson', ['Rock']), mk('r2', 'chanson', ['hard rock']), mk('p1', 'chanson', ['pop']), mk('f1', 'film', ['rock']), mk('dc', 'chanson', ['pop', 'dance'])];
  const th = (id: string) => THEMES.find((t) => t.id === id)!;
  it('le sous-genre doit être exact (pas « dance » dans le titre « Dancing Queen »)', () => {
    const dq = { ...mk('dq', 'chanson', ['disco']), title: 'Dancing Queen' };
    expect(matches(dq, th('dance').filters)).toBe(false);
    expect(matches(tb[4], th('dance').filters)).toBe(true);
  });
  it('Rock = tous les sous-genres du genre Rock, seulement des chansons', () => {
    expect(tb.filter((t) => matches(t, th('rock').filters)).map((t) => t.id)).toEqual(['r1', 'r2']);
  });
  it('familles : ids uniques, aucun thème vide', () => {
    expect(FAMILIES.every((f) => f.themes.length > 0)).toBe(true);
    expect(new Set(FAMILIES.map((f) => f.id)).size).toBe(FAMILIES.length);
    expect(familiesFor(true)[0].themes).toBe(TIME_THEMES);
  });
  it('année à part : seulement cette année, jamais en TimeBuzz', () => {
    const f = th('annee-chansons');
    expect(f.min).toBe(20);
    expect(matches({ ...mk('n', 'chanson', []), year: 2026 }, f.filters)).toBe(true);
    for (const year of [2025, 2027, undefined]) expect(matches({ ...mk('v', 'chanson', []), year }, f.filters)).toBe(false);
    expect(familiesFor(false).some((x) => x.id === 'annee')).toBe(true);
    expect(familiesFor(true).some((x) => x.id === 'annee')).toBe(false);
    // et en tête de l'onglet « Chansons »
    const chansons = (time: boolean) => familiesFor(time).find((x) => x.id === 'chansons')!.themes[0].id;
    expect(chansons(false)).toBe('chansons-annee');
    expect(chansons(true)).toBe('chansons');
  });
});
