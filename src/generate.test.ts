import { describe, expect, it } from 'vitest';
import { parseRequest, pickTracks } from './generate';
import type { Track } from './types';

const T = (id: string, extra: Partial<Track>): Track => ({ id, title: id, category: 'film', difficulty: 2, audio: '', ...extra });
const bank: Track[] = [
  T('roi-lion', { category: 'dessin-anime', difficulty: 1, franchise: 'Disney', year: 1994 }),
  T('aladdin', { category: 'dessin-anime', difficulty: 1, franchise: 'Disney', year: 1992 }),
  T('breaking-bad', { category: 'serie', difficulty: 2, year: 2008 }),
  T('dune', { category: 'film', difficulty: 3, year: 2021 }),
  T('zelda', { category: 'jeu-video', difficulty: 2, franchise: 'Zelda', year: 1998 }),
];

describe('parseRequest', () => {
  it('films et séries difficile', () => {
    const r = parseRequest('Je veux un blind test film et série difficile', bank);
    expect(r.filters.categories).toEqual(['film', 'serie']);
    expect(r.filters.difficulties).toEqual([3]);
    expect(r.count).toBe(20);
  });
  it('nombre, années, jeux vidéo', () => {
    const r = parseRequest('15 musiques de jeux vidéo années 90', bank);
    expect(r.filters.categories).toEqual(['jeu-video']);
    expect(r.count).toBe(15);
    expect([r.filters.yearFrom, r.filters.yearTo]).toEqual([1990, 1999]);
  });
  it('« jeu vidéo » au singulier et facile', () => {
    const r = parseRequest('blind test jeu vidéo facile', bank);
    expect(r.filters.categories).toEqual(['jeu-video']);
    expect(r.filters.difficulties).toEqual([1]);
  });
  it('mots-clés de la banque (saga)', () => {
    const r = parseRequest('un blind test Zelda', bank);
    expect(r.filters.keywords).toEqual(['zelda']);
  });
  it('partie infinie', () => {
    expect(parseRequest('dessins animés sans fin', bank).infinite).toBe(true);
  });
});

describe('pickTracks', () => {
  it('complète avec un autre niveau et prévient', () => {
    const r = pickTracks(bank, { categories: ['dessin-anime'], difficulties: [3], keywords: [] }, 2);
    expect(r.tracks).toHaveLength(2);
    expect(r.warning).toMatch(/autre niveau/);
  });
  it('sépare les extraits de la même saga quand c\'est possible', () => {
    const r = pickTracks(bank, { categories: [], difficulties: [], keywords: [] }, 5);
    for (let i = 1; i < r.tracks.length; i++) {
      if (r.tracks[i].franchise === 'Disney') expect(r.tracks[i - 1].franchise).not.toBe('Disney');
    }
  });
});
