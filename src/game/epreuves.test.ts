import { describe, expect, it } from 'vitest';
import { choisirArbitre, choisirQuestion, debuts, duellistes, dureeLecture, indiceA, minutage, niveauSuite, planEpreuves, pointsDuel, pointsSuite, prochainJoueur } from './epreuves';

const IND = ["Premier indice, assez long pour prendre du temps à lire.", 'Deuxième indice un peu plus simple que le premier.', 'Troisième indice encore plus clair pour tout le monde.', 'Dernier indice évident. Qui suis-je ?'];

describe('épreuves de QuizzBuzz', () => {
  it('plan : trois épreuves par défaut, dans l\'ordre ; sans fin = buzz seul', () => {
    expect(planEpreuves(undefined, false)).toEqual(['buzz', 'suite', 'duel']);
    expect(planEpreuves(['duel', 'buzz'], false)).toEqual(['buzz', 'duel']);
    expect(planEpreuves([], false)).toEqual(['buzz']);
    expect(planEpreuves(['suite'], true)).toEqual(['buzz']);
  });
  it('4 à la suite : niveaux et points', () => {
    expect([0, 1, 2, 3, 4].map(pointsSuite)).toEqual([0, 1, 3, 6, 10]);
    expect([0, 1, 2, 3, 4].map(niveauSuite)).toEqual([1, 2, 3, 4, 4]);
  });
  it('4 à la suite : question du bon niveau, jamais deux fois la même, réponses déjà entendues évitées', () => {
    const qs = [{ id: 'a', niveau: 1, cle: 'paris' }, { id: 'b', niveau: 1, cle: 'lyon' }, { id: 'c', niveau: 3, cle: 'nice' }];
    expect(choisirQuestion(qs, [], 1, new Set(['paris']))!.id).toBe('b');
    expect(choisirQuestion(qs, ['b'], 1, new Set(['paris']))!.id).toBe('a');
    expect(choisirQuestion(qs, ['a', 'b'], 1, new Set())!.id).toBe('c');
    expect(choisirQuestion(qs, ['a', 'b', 'c'], 1, new Set())).toBeUndefined();
  });
  it('4 à la suite : le dernier au score commence, l\'arbitre est quelqu\'un d\'autre', () => {
    const j = [{ pid: 'a', score: 5, joinedAt: 1 }, { pid: 'b', score: 2, joinedAt: 2 }, { pid: 'c', score: 2, joinedAt: 3 }];
    expect(prochainJoueur(j, [])!.pid).toBe('b'); expect(prochainJoueur(j, ['b'])!.pid).toBe('c'); expect(prochainJoueur(j, ['a', 'b', 'c'])).toBeUndefined();
    expect(choisirArbitre(j, 'a', { b: 1 })).toBe('c'); expect(choisirArbitre([j[0]], 'a', {})).toBe('a');
    expect(choisirArbitre([{ pid: 'a', team: 0 }, { pid: 'b', team: 0 }, { pid: 'c', team: 1 }], 'a', { c: 3 })).toBe('c');
  });
  it('face à face : les mots arrivent dans l\'ordre, au rythme d\'une voix', () => {
    const m = minutage(IND);
    expect(m.map((x) => x.mot).join(' ')).toBe(IND.join(' '));
    m.slice(1).forEach((x, i) => expect(x.t).toBeGreaterThan(m[i].t));
    const parSeconde = IND.join(' ').length / (dureeLecture(IND) / 1000);
    expect(parSeconde).toBeGreaterThan(9); expect(parSeconde).toBeLessThan(17);
  });
  it('face à face : 4, 3, 2 puis 1 point selon l\'indice en cours', () => {
    const d = debuts(IND);
    expect(d.map((t) => pointsDuel(indiceA(IND, t)))).toEqual([4, 3, 2, 1]);
    expect(pointsDuel(indiceA(IND, d[1] - 1))).toBe(4); expect(pointsDuel(indiceA(IND, 999_999))).toBe(1);
  });
  it('face à face : les deux meilleurs, ex æquo compris', () => {
    const p = (...s: number[]) => s.map((score, i) => ({ pid: 'abcd'[i], score }));
    expect(duellistes(p(1, 9))).toEqual(['a', 'b']); expect(duellistes(p(1, 9, 5))).toEqual(['b', 'c']);
    expect(duellistes(p(5, 9, 5, 1))).toEqual(['a', 'b', 'c']); expect(duellistes(p(0, 0, 0))).toEqual(['a', 'b', 'c']);
  });
});
