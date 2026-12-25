import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Track } from '../types';
import { reponseValide } from '../room';
import { distance, fmtKm, lirePoint, pointsCarte, versLat, versLon, versX, versY } from './carte';
import type { LigneBluff, LignePop } from './contenu';
import { comparer, recevoirTrait } from './DessinTel';
import { formesDessin, jugerDessin, pointsArtiste, pointsDessin, aide, aTrouve, bilanAvant, bilanCarte, choisirPaire, choixDrapeau, drapeauJuste, ecartReel, equipesDe, habiller, motsDeLaBanque, nbCartes, ordreRevelation, places, pointsBluff, pointsRapidite, preparerVote, reserveAvant } from './logic';
import { FAMILLES_DRAPEAUX, PAYS } from './pays';
import { clePop, filtrerPop, formesPop, jugerPop, pointsPop, reservePop, secondes, themeSuivant, THEMES_POP } from './popRegles';

const t = (id: string, year: number, plus: Partial<Track> = {}): Track => ({ id, title: `Titre ${id}`, category: 'film', difficulty: 1, year, ...plus });

describe('PopBuzz', () => {
  const l: LignePop[] = [{ t: 'film', n: 1, r: 'Rocky III', a: ["Rocky 3 : L'Œil du tigre"] }, { t: 'film', n: 1, r: 'Rocky II' }, { t: 'film', n: 2, r: 'Le Dîner de cons' }, { t: 'pays', n: 1, r: 'Iran', x: '?' }, { t: 'pays', n: 3, r: 'Irak', x: '?' }, { t: 'jeu', n: 1, r: 'Super Mario Bros.', a: ['Mario'] }];
  const f = formesPop(l), juge = (i: number, d: string) => jugerPop(l[i], d, f.get(l[i].t));
  it('tolère les fautes, les accents, les espaces, les chiffres romains', () => {
    for (const d of ['rocky 3', 'Rocky III', 'rocky iii', 'rocki 3']) expect(juge(0, d), d).toBe('ok');
    for (const d of ['diner de con', 'le diner de cons', 'dinerdecons', 'dinner de cons']) expect(juge(2, d), d).toBe('ok');
    for (const d of ['mario', 'supermario bros', 'super mario bros']) expect(juge(5, d), d).toBe('ok');
  });
  it('ne confond pas deux réponses voisines', () => {
    expect(juge(0, 'Rocky 2')).toBe('non');
    expect(juge(1, 'rocky 3')).toBe('non');
    expect(juge(3, 'irak')).toBe('non');
    expect(juge(4, 'iran')).toBe('non');
    expect(juge(3, 'iran')).toBe('ok');
    expect(juge(2, '')).toBe('non');
  });
  it('points : 10 au plus rapide, puis de moins en moins, jamais zéro', () => {
    expect([undefined, 0, 900, 1100, 8500, 30000].map((e) => pointsPop(2000 + (e ?? 0), e === undefined ? undefined : 2000, false))).toEqual([10, 9, 9, 8, 1, 1]);
    expect(pointsPop(9000, 1000, true)).toBe(10);
    expect(secondes(2345)).toBe('2,3 s');
  });
  it('thèmes et niveaux : drapeaux compris, jamais deux fois le même thème de suite', () => {
    const tout = reservePop(l);
    expect(tout).toHaveLength(l.length + 197);
    expect(filtrerPop(tout, ['film'], 1).map((x) => x.r)).toEqual(['Rocky III', 'Rocky II']);
    expect(filtrerPop(tout, [], 3)).toHaveLength(tout.length);
    for (let i = 0; i < 200; i++) expect(themeSuivant(tout, 'film')).not.toBe('film');
    expect(themeSuivant(l.slice(0, 2), 'film')).toBe('film');
    expect(themeSuivant([], 'film')).toBeNull();
    expect(clePop(l[0])).toBe(clePop({ t: 'jeu', n: 1, r: 'rocky 3' }));
  });
  it('la vraie banque : chaque réponse est acceptée, et aucune autre du même thème', () => {
    if (!existsSync('public/bank/bank.json')) return;
    const b = JSON.parse(readFileSync('public/bank/bank.json', 'utf8')).jeux?.pop as LignePop[] | undefined;
    if (!b) return;
    const formes = formesPop(b), ids = THEMES_POP.map((x) => x.id as string);
    for (const x of b) {
      expect(ids, x.r).toContain(x.t);
      expect([1, 2, 3], x.r).toContain(x.n);
      for (const d of [x.r, ...(x.a ?? [])]) expect(jugerPop(x, d, formes.get(x.t)), `${x.t} ${x.r} <- ${d}`).toBe('ok');
      for (const h of x.i ?? []) if (!existsSync(`public/bank/covers/pop-${h}.jpg`)) throw new Error(`image absente : ${x.r}`);
    }
  });
});

describe('Avant ou après', () => {
  const films = Array.from({ length: 80 }, (_, i) => t(`f${i}x`, 1940 + i, { title: `Film ${String.fromCharCode(65 + (i % 26))}${'z'.repeat(i / 26)}` }));
  it('l\'écart se resserre, jamais la même année ni deux fois la même œuvre', () => {
    for (const [n, max] of [[1, 60], [5, 14], [12, 4]]) for (let k = 0; k < 30; k++) {
      const p = choisirPaire(films, n, new Set())!;
      expect(p[0].year).not.toBe(p[1].year);
      expect(ecartReel(p[0].year!, p[1].year!)).toBeLessThanOrEqual(max);
    }
    expect(choisirPaire(films.slice(0, 1), 1, new Set())).toBeNull();
  });
  it('écarte les titres qui donnent l\'année, les questions, et trie par famille', () => {
    const l = [t('a', 1984, { title: 'Wonder Woman 1984' }), t('b', 1990), t('c', 1950, { category: 'objet' }), t('d', 1980, { category: 'chanson' })];
    expect(reserveAvant(l, 'tout').map((x) => x.id)).toEqual(['b', 'c', 'd']);
    expect(reserveAvant(l, 'ecrans').map((x) => x.id)).toEqual(['b']);
  });
  it('une erreur ou un silence coûte une vie ; si tout le monde se trompe, personne ne sort', () => {
    expect(bilanAvant({ x: 1, y: 1, z: 0 }, { x: 'a' }, 'a')).toEqual({ vies: { x: 1, y: 0, z: 0 }, rates: ['y'], sauves: false });
    expect(bilanAvant({ x: 1, y: 1 }, { x: 'b' }, 'a')).toMatchObject({ vies: { x: 1, y: 1 }, sauves: true });
    expect(bilanAvant({ x: 2, y: 1 }, {}, 'a').vies).toEqual({ x: 1, y: 0 });
  });
});

describe('BluffBuzz', () => {
  const q: LigneBluff = ['🐧', 'Il lui offre…', 'un caillou', ['une algue', 'un poisson', 'une plume'], ['une pierre']];
  it('mélange la vraie réponse, les bluffs regroupés et des leurres', () => {
    const v = preparerVote(q, { a: 'Une chaussette', b: 'une chaussette !', c: 'UNE PIERRE', d: '  ' });
    expect(v.trouve).toEqual(['c']);
    expect(v.reponses).toHaveLength(4);
    expect(v.reponses.filter((r) => r.vraie)).toHaveLength(1);
    expect(v.reponses.find((r) => r.t === 'une chaussette')?.auteurs).toEqual(['a', 'b']);
  });
  it('un bluff identique à un leurre ne crée pas de doublon', () => {
    const v = preparerVote(q, { a: 'Un poisson' });
    expect(new Set(v.reponses.map((r) => r.t)).size).toBe(4);
  });
  it('points : 2 pour la vérité, 1 par personne piégée, rien pour soi-même', () => {
    const r = [{ t: 'v', auteurs: [], vraie: true }, { t: 'x', auteurs: ['a', 'b'] }, { t: 'l', auteurs: [] }];
    expect(pointsBluff(r, { a: 0, c: 1, d: 1, b: 2 }, ['e'])).toEqual({ e: 2, a: 4, b: 2 });
    expect(pointsBluff(r, { c: 0 }, [], 2)).toEqual({ c: 4 });
    expect(ordreRevelation(r, { a: 0, c: 1, d: 1, b: 2 })).toEqual([2, 1, 0]);
    expect(ordreRevelation(r, {})).toEqual([0]);
  });
  it('l\'écriture ne trahit rien', () => {
    expect(habiller('  Une   PIZZA. ', 'un caillou')).toBe('une PIZZA');
    expect(habiller('NAPOLÉON', 'Mozart')).toBe('Napoléon');
    expect(aTrouve(q, 'caillou')).toBe(true);
    expect(aTrouve(q, 'un chien')).toBe(false);
  });
});

describe('DrawBuzz', () => {
  it('assemble les morceaux d\'un trait, ignore ce qui arrive trop tôt et demande ce qui manque', () => {
    const c = '#1b1b1b';
    let l = recevoirTrait([], { k: 'trait', i: 0, o: 0, c, w: 8, p: [1, 2, 3, 4] })!;
    expect(recevoirTrait(l, { k: 'trait', i: 0, o: 6, c, w: 8, p: [9, 9] })).toBeNull();
    l = recevoirTrait(l, { k: 'trait', i: 0, o: 4, c, w: 8, p: [5, 5000] })!;
    expect(l[0].p).toEqual([1, 2, 3, 4, 5, 1000]);
    l = recevoirTrait(l, { k: 'trait', i: 2, o: 0, c, w: 8, p: [7, 7] })!;
    expect(comparer(l, [6, 4, 2])).toMatchObject({ manque: [1] });
    expect(comparer(l, []).traits).toEqual([]);
    expect(recevoirTrait([], { k: 'trait', i: 0, o: 0, c: 'url(x)', w: 8, p: [1, 1] })).toBeNull();
  });
  it('réponse écrite : ce qui passe, ce qui ne passe pas', () => {
    const f = formesDessin([['gâteau', 'x', 1], ['bateau', 'x', 1], ['chat', 'x', 1]]), j = (mot: string, dit: string, alias?: string[]) => jugerDessin([mot, 'x', 1, alias], dit, f);
    for (const [m, d] of [['éléphant', 'un elefant'], ['faire du vélo', 'vélo'], ['chat', "c'est un chat"], ['nœud papillon', 'Noeud papillon'], ["gâteau d'anniversaire", 'gateau anniversaire'], ['pop-corn', 'popcorn'], ['Ça', 'ça']]) expect([m, d, j(m, d)]).toEqual([m, d, 'ok']);
    expect(j('Les Dents de la mer', 'jaws', ['Jaws'])).toBe('ok');
    expect(j('gâteau', 'bateau')).toBe('non');
    expect(j('Toy Story 3', 'toy story 2')).toBe('presque');
    expect(j('feu tricolore', 'feu')).toBe('presque');
    expect(j('manger une glace', 'glace')).toBe('presque');
    expect(j('chat', 'maison')).toBe('non');
    expect(j('chat', '  ')).toBe('non');
  });
  it('réponse écrite : plus on est rapide, plus on gagne', () => {
    expect(pointsDessin(5000, undefined, 90, 1)).toBe(10);
    expect([0, 3000, 12000, 80000].map((d) => pointsDessin(5000 + d, 5000, 90, 1))).toEqual([9, 8, 5, 1]);
    expect([1, 2, 3].map((n) => pointsDessin(5000, undefined, 90, n))).toEqual([10, 12, 14]);
    expect(pointsArtiste(0, 3, 3)).toBe(0);
    expect(pointsArtiste(3, 3, 1)).toBe(10);
    expect(pointsArtiste(1, 2, 2)).toBe(7);
    expect(pointsArtiste(2, 1, 1)).toBe(10);
  });
  it('aide et titres de la banque', () => {
    expect(aide("Tour Eiffel")).toBe('T _ _ _   E _ _ _ _ _');
    expect(motsDeLaBanque([t('a', 1990, { title: 'Jaws' }), t('b', 1990, { title: 'Jaws' }), t('c', 1990, { category: 'chanson' }), t('d', 1990, { difficulty: 3 })])).toEqual([['Jaws', 'film', 2]]);
  });
});

describe('MimeBuzz', () => {
  it('répartit tout le monde', () => {
    const e = equipesDe(['a', 'b', 'c', 'd', 'e'], 2);
    expect(e.map((x) => x.length)).toEqual([3, 2]);
    expect(nbCartes(4)).toBe(20);
    expect(nbCartes(20)).toBe(40);
  });
});

describe('GéoBuzz', () => {
  it('projection dans les deux sens, distances et points', () => {
    for (const [lat, lon] of [[48.85, 2.35], [-54.8, -68.3], [64.1, -21.9]]) { expect(versLat(versY(lat))).toBeCloseTo(lat, 5); expect(versLon(versX(lon))).toBeCloseTo(lon, 5); }
    expect(versLon(versX(170) + 1000)).toBeCloseTo(-154, 5);
    expect(distance(48.857, 2.352, 40.713, -74.006)).toBeGreaterThan(5800);
    expect(distance(48.857, 2.352, 40.713, -74.006)).toBeLessThan(5880);
    expect(distance(0, 179, 0, -179)).toBeLessThan(230);
    expect([0, 450, 1100, 2300, 5000].map(pointsCarte)).toEqual([10, 7, 4, 1, 0]);
    expect(fmtKm(4)).toBe('pile dessus');
  });
  it('points de la carte avec le bonus du plus proche', () => {
    const r = bilanCarte(48.857, 2.352, [{ pid: 'loin', p: [-33, 151] }, { pid: 'pile', p: [48.8, 2.3] }]);
    expect(r.map((x) => [x.pid, x.pts])).toEqual([['pile', 12], ['loin', 0]]);
    expect(bilanCarte(48.857, 2.352, [{ pid: 'seul', p: [48.8, 2.3] }])[0].pts).toBe(10);
  });
  it('refuse un point mal écrit', () => {
    expect(lirePoint('48.85,2.35')).toEqual([48.85, 2.35]);
    for (const v of ['', '91,2', '4,200', 'a,b', '1;2']) expect(lirePoint(v)).toBeNull();
    expect(reponseValide({ k: 'carte', titre: '' }, 'x', '12.5,-3')).toBe('12.5,-3');
    expect(reponseValide({ k: 'carte', titre: '' }, 'x', 'Paris')).toBeNull();
    expect(reponseValide({ k: 'dessin', titre: '' }, 'x', 'Paris')).toBeNull();
    expect(reponseValide({ k: 'texte', titre: '', max: 45 }, 'x', 'a'.repeat(60))).toHaveLength(45);
  });
  it('drapeaux : un fichier par pays, noms uniques, quatre choix sans sosie', () => {
    expect(PAYS).toHaveLength(197);
    expect(new Set(PAYS.map((p) => p[0])).size).toBe(197);
    expect(new Set(PAYS.map((p) => p[1])).size).toBe(197);
    for (const [c] of PAYS) expect(existsSync(`public/geo/drapeaux/${c}.svg`), c).toBe(true);
    for (const c of FAMILLES_DRAPEAUX.flat()) expect(PAYS.some((p) => p[0] === c), c).toBe(true);
    for (const [c] of PAYS) for (let i = 0; i < 5; i++) {
      const l = choixDrapeau(c);
      expect(new Set(l).size).toBe(4);
      expect(l).toContain(c);
      for (const s of [['ro', 'td'], ['id', 'mc']]) expect(s.every((x) => l.includes(x))).toBe(false);
    }
  });
  it('réponse écrite : fautes tolérées, mais pas un pays pour un autre', () => {
    expect(drapeauJuste('ch', 'suise')).toBe(true);
    expect(drapeauJuste('ro', 'Tchad')).toBe(true);
    expect(drapeauJuste('us', 'usa')).toBe(true);
    const faux: string[] = [];
    for (const [a] of PAYS) for (const [b, nom] of PAYS) if (a !== b && drapeauJuste(a, nom)) faux.push(`${a}<-${nom}`);
    expect(faux.sort()).toEqual(['id<-Monaco', 'mc<-Indonésie', 'ro<-Tchad', 'td<-Roumanie']);
  });
  it('la carte pèse un poids raisonnable', () => { expect(readFileSync('public/geo/monde.json').length).toBeLessThan(300_000); });
  it('places et rapidité', () => {
    expect(places({ a: 5, b: 9, c: 5 })).toEqual({ a: 2, b: 1, c: 2 });
    expect([0, 1, 2, 3, 4, 9].map(pointsRapidite)).toEqual([10, 8, 7, 6, 5, 5]);
  });
});
