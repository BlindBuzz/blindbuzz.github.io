import { reserveAvant } from './jeux/logic';
import { describe, expect, it } from 'vitest';
import { matches, parseRequest, pickTracks, workKey } from './generate';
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
    const r = parseRequest('dessins animés sans fin', bank);
    expect(r.infinite).toBe(true);
    expect(r.filters.exclude).toBeUndefined();
  });
});

describe('exclusions et sous-genres', () => {
  const big: Track[] = [
    T('roi-lion', { category: 'dessin-anime', franchise: 'Disney', tags: ['disney', 'film d\'animation', 'américain'] }),
    T('shrek', { category: 'dessin-anime', tags: ['dreamworks', 'film d\'animation', 'américain'] }),
    T('toy-story', { category: 'dessin-anime', tags: ['pixar', 'disney', 'film d\'animation'] }),
    T('asterix', { category: 'dessin-anime', tags: ['français', 'film d\'animation'] }),
    T('booba', { category: 'chanson', artist: 'Booba', tags: ['rap', 'rap français', 'en français', 'français'] }),
    T('eminem', { category: 'chanson', artist: 'Eminem', tags: ['rap', 'en anglais', 'américain'] }),
    T('queen', { category: 'chanson', artist: 'Queen', tags: ['rock', 'britannique', 'en anglais'] }),
    T('mario', { category: 'jeu-video', tags: ['nintendo', 'plateforme'] }),
  ];
  const ids = (q: string) => big.filter((t) => matches(t, parseRequest(q, big).filters)).map((t) => t.id);

  it('« Dessins animés mais sans Disney »', () => {
    const r = parseRequest('Dessins animés mais sans Disney', big);
    expect(r.filters.categories).toEqual(['dessin-anime']);
    expect(r.filters.exclude).toEqual(['disney']);
    expect(ids('Dessins animés mais sans Disney')).toEqual(['shrek', 'asterix']);
  });
  it('« tout sauf les jeux vidéo »', () => {
    expect(ids('tout sauf les jeux vidéo')).not.toContain('mario');
    expect(ids('tout sauf les jeux vidéo')).toHaveLength(7);
  });
  it('« Pixar et DreamWorks » = l\'un ou l\'autre', () => {
    expect(ids('dessins animés Pixar et DreamWorks')).toEqual(['shrek', 'toy-story']);
  });
  it('« rap français » = les deux à la fois', () => {
    expect(ids('rap français')).toEqual(['booba']);
  });
  it('« chansons sans rap ni rock »', () => {
    expect(ids('chansons sans rap ni rock')).toEqual([]);
    expect(ids('chansons pas de rap')).toEqual(['queen']);
  });
  it('« sans Disney » garde les années', () => {
    const r = parseRequest('dessins animés sans Disney et années 90', big);
    expect(r.filters.exclude).toEqual(['disney']);
    expect(r.filters.yearFrom).toBe(1990);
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

describe('jamais deux fois la même œuvre', () => {
  it('thème général : une seule musique par film, même avec plusieurs morceaux', () => {
    const bank = [
      T('a1', { title: 'Titanic', song: 'My Heart Will Go On' }), T('a2', { title: 'Titanic', song: 'Thème' }),
      T('b1', { title: 'Rocky' }), T('b2', { title: 'Rocky', song: 'Gonna Fly Now' }), T('c', { title: 'Alien' }),
    ];
    for (let i = 0; i < 20; i++) {
      const got = pickTracks(bank, { categories: [], difficulties: [], keywords: [] } as never, 5).tracks.map((t) => t.title);
      expect(new Set(got).size).toBe(got.length);
      expect(got.length).toBe(3);
    }
  });
  it('saga précise (Pokémon) : les répétitions sont permises s\'il le faut', () => {
    const bank = [
      T('p1', { title: 'Pokémon Rouge', franchise: 'Pokémon', category: 'jeu-video' }),
      T('p2', { title: 'Pokémon Rouge', franchise: 'Pokémon', category: 'jeu-video', song: 'Combat' }),
      T('p3', { title: 'Pokémon Or', franchise: 'Pokémon', category: 'jeu-video' }),
    ];
    const got = pickTracks(bank, { categories: [], difficulties: [], keywords: [] } as never, 3).tracks;
    expect(got.length).toBe(3);
    expect(new Set(got.map((t) => t.title)).size).toBe(2);
  });
  it('les œuvres déjà dans la partie (exclues) ne reviennent pas', () => {
    const bank = [T('a1', { title: 'Titanic' }), T('a2', { title: 'Titanic', song: 'x' }), T('c', { title: 'Alien' })];
    const got = pickTracks(bank, { categories: [], difficulties: [], keywords: [] } as never, 5, new Set(['a1'])).tracks.map((t) => t.id);
    expect(got).toEqual(['c']);
  });
});

describe('objets & monuments (TimeBuzz seulement)', () => {
  const O = (id: string, tag: string, difficulty: 1 | 2 | 3, year: number): Track => ({ id, title: `Objet ${id}`, category: 'objet', difficulty, year, tags: [tag], audio: undefined });
  const ob: Track[] = [O('eiffel', 'monuments', 3, 1889), O('louvre', 'monuments', 1, 1793), O('stylo', 'quotidien', 3, 1938), O('puce', 'technologie', 3, 1971), O('vapeur', 'sciences', 2, 1712), O('velo', 'transports', 2, 1817), O('lego', 'loisirs', 1, 1949), O('jean', 'mode', 1, 1873), O('coca', 'marques', 1, 1886)];
  const mixed = [...ob, ...bank];
  const none = { categories: [], difficulties: [], keywords: [] };
  it('BlindBuzz ne voit jamais un objet, même en le demandant', () => {
    expect(matches(ob[0], none)).toBe(false);
    expect(matches(ob[0], { ...none, categories: ['objet'] })).toBe(false);
    expect(pickTracks(mixed, none, 50).tracks.some((t) => t.category === 'objet')).toBe(false);
  });
  it('TimeBuzz (needYear) les voit, avec le reste', () => {
    expect(matches(ob[0], { ...none, needYear: true })).toBe(true);
    expect(matches(ob[0], { ...none, categories: ['objet'], needYear: true })).toBe(true);
    expect(matches(bank[0], { ...none, categories: ['objet'], needYear: true })).toBe(false);
    expect(pickTracks(mixed, { ...none, needYear: true }, 50).tracks.some((t) => t.category === 'objet')).toBe(true);
  });
  it('« monuments difficile » : seulement les monuments difficiles', () => {
    const r = parseRequest('monuments difficile', mixed);
    expect(r.filters.difficulties).toEqual([3]);
    const got = mixed.filter((t) => matches(t, { ...r.filters, needYear: true }));
    expect(got.map((t) => t.id)).toEqual(['eiffel']);
    expect(mixed.filter((t) => matches(t, r.filters))).toEqual([]); // BlindBuzz : rien
  });
  it('« objets » et « timeline » = toute la catégorie', () => {
    for (const q of ['objets', 'une timeline de 5 questions']) {
      const r = parseRequest(q, mixed);
      expect(r.filters.categories).toEqual(['objet']);
      expect(mixed.filter((t) => matches(t, { ...r.filters, needYear: true }))).toHaveLength(ob.length);
    }
  });
  it('« inventions » = quotidien + technologie + sciences', () => {
    const r = parseRequest('inventions', mixed);
    expect(mixed.filter((t) => matches(t, { ...r.filters, needYear: true })).map((t) => t.id).sort()).toEqual(['puce', 'stylo', 'vapeur']);
  });
  it('mots-thèmes : transports, marques, loisirs / jouets / sports, mode, sciences et découvertes', () => {
    const ids = (q: string) => mixed.filter((t) => matches(t, { ...parseRequest(q, mixed).filters, needYear: true })).map((t) => t.id).sort();
    expect(ids('transports')).toEqual(['velo']);
    expect(ids('marques')).toEqual(['coca']);
    expect(ids('loisirs')).toEqual(['lego']);
    expect(ids('jouets')).toEqual(['lego']);
    expect(ids('sports')).toEqual(['lego']);
    expect(ids('mode')).toEqual(['jean']);
    expect(ids('découvertes')).toEqual(['vapeur']);
    expect(ids('sciences')).toEqual(['vapeur']);
    expect(ids('technologie')).toEqual(['puce']);
    expect(ids('quotidien')).toEqual(['stylo']);
  });
});

describe('needYear (TimeBuzz)', () => {
  it('une année incertaine ne sort jamais dans les jeux d\'années, mais reste dans BlindBuzz', () => {
    const t = { ...bank[0], year: 1994, yearDoubt: true }, f = { categories: [], difficulties: [], keywords: [] };
    expect(matches(t, f)).toBe(true);
    expect(matches(t, { ...f, needYear: true })).toBe(false);
    expect(reserveAvant([t, { ...t, id: 'sure', yearDoubt: undefined }], 'tout').map((x) => x.id)).toEqual(['sure']);
  });
  const yb: Track[] = [T('avec1', { year: 1994 }), T('avec2', { title: 'avec2', year: 2001 }), T('sans', { title: 'sans' })];
  const f = { categories: [], difficulties: [], keywords: [] };
  it('matches écarte une musique sans année seulement avec needYear', () => {
    expect(matches(yb[2], f)).toBe(true);
    expect(matches(yb[2], { ...f, needYear: true })).toBe(false);
    expect(matches(yb[0], { ...f, needYear: true })).toBe(true);
  });
  it('needYear aussi avec une demande en groupes', () => {
    expect(matches(yb[2], { ...f, groups: [['sans']], needYear: true })).toBe(false);
  });
  it('pickTracks ne tire jamais une musique sans année', () => {
    for (let i = 0; i < 10; i++) {
      const got = pickTracks(yb, { ...f, needYear: true }, 3).tracks.map((t) => t.id);
      expect(got).not.toContain('sans');
      expect(got).toHaveLength(2);
    }
  });
});

describe('sous-genres avec une lettre (k-pop)', () => {
  const kb: Track[] = [
    T('bts', { category: 'chanson', artist: 'BTS', tags: ['k-pop', 'pop', 'coréen'] }),
    T('aqua', { category: 'chanson', artist: 'Aqua', tags: ['pop', 'eurodance'] }),
  ];
  it('« 20 k-pop » ne prend pas toute la pop', () => {
    const r = parseRequest('20 k-pop', kb);
    expect(kb.filter((t) => matches(t, r.filters)).map((t) => t.id)).toEqual(['bts']);
  });
});

describe('même œuvre sous deux titres', () => {
  const f = (id: string, title: string, work?: string): Track => ({ id, title, work, category: 'film', difficulty: 2, audio: '' });
  it('« Jeu d\'enfant » marqué comme « Chucky » = la même œuvre', () => {
    expect(workKey(f('a', 'Jeu d\'enfant', 'Chucky'))).toBe(workKey(f('b', 'Chucky')));
    const pick = pickTracks([f('a', 'Jeu d\'enfant', 'Chucky'), f('b', 'Chucky')], { categories: [], difficulties: [], keywords: [] }, 2);
    expect(pick.tracks.length).toBe(1);
  });
  it('chiffres romains, « & » / « and », espaces', () => {
    expect(workKey(f('a', 'Red Dead Redemption II'))).toBe(workKey(f('b', 'Red Dead Redemption 2')));
    expect(workKey(f('a', 'Fast & Furious 7'))).toBe(workKey(f('b', 'Fast and Furious 7')));
    expect(workKey(f('a', 'Baby Sitting'))).toBe(workKey(f('b', 'Babysitting')));
    expect(workKey(f('a', 'Rocky'))).not.toBe(workKey(f('b', 'Rocky III')));
  });
});
