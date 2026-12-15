import { describe, expect, it } from 'vitest';
import { matches, pickTracks } from './generate';
import { THEMES, themeCount, TIME_THEMES } from './themes';
import type { Category, Track } from './types';

const CATS: Category[] = ['film', 'serie', 'dessin-anime', 'anime', 'jeu-video', 'chanson', 'tv', 'autre'];
// petite banque factice : toutes les catégories, difficultés, décennies et quelques sagas
const bank: Track[] = [];
let n = 0;
for (const category of CATS) {
  for (const difficulty of [1, 2, 3] as const) {
    for (const year of [1975, 1985, 1995, 2003, 2012, 2020, undefined]) {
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
      expect(f.categories.length + f.difficulties.length + f.keywords.length + (f.yearFrom ? 1 : 0) + (f.yearTo ? 1 : 0)).toBeGreaterThan(0);
    }
  });

  for (const theme of THEMES) {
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
