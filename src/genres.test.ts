import { describe, expect, it } from 'vitest';
import { genresOf } from './genres';

describe('genres', () => {
  it('regroupe les sous-genres par type de catégorie', () => {
    expect(genresOf({ category: 'film', tags: ['américain', 'épouvante', 'slasher'] })).toEqual(['Horreur']);
    expect(genresOf({ category: 'jeu-video', tags: ['jrpg', 'zombies'] })).toEqual(['RPG', 'Horreur']);
    expect(genresOf({ category: 'chanson', tags: ['rap français'] })).toEqual(['Rap / hip-hop']);
  });
  it('rien pour les catégories sans genres ou sans sous-genres', () => {
    expect(genresOf({ category: 'anime', tags: ['horreur'] })).toEqual([]);
    expect(genresOf({ category: 'film' })).toEqual([]);
  });
});
