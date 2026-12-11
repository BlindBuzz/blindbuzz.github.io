import { describe, expect, it } from 'vitest';
import { matches, pickTracks } from './generate';
import { THEMES, themeCount } from './themes';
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
