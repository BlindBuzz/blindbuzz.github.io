import { describe, expect, it } from 'vitest';
import { choisir, doser, enTexte, nommer, type Joueur } from './core';
import { bouger, courir, debutDebout, debutIntrus, epreuvesPossibles, gagnantDebout, issueIntrus, mortSubite, paquet, PISTE, preparerTournee, reglesActives, vivants } from './logic';
import type { CarteTournee, Epreuve } from './contenu';

const J = (n: number): Joueur[] => Array.from({ length: n }, (_, i) => ({ id: `j${i}`, name: `N${i}`, emoji: '⭐' }));
const rngDe = (g: number) => () => { g = (g * 1664525 + 1013904223) % 4294967296; return g / 4294967296; };

describe('texte des cartes', () => {
  it('prénoms, gorgées, réglage de force', () => {
    expect(enTexte('{A} contre {B} : [boit 2].', ['Léa', 'Tom'], { unite: 'gorgees', force: 2 })).toBe('Léa contre Tom\u00a0: boit 2 gorgées.');
    expect(enTexte('[Bois 2]', [], { unite: 'gorgees', force: 1 })).toBe('Bois 1 gorgée');
    expect(enTexte('[Bois 3] ou [distribue 2]', [], { unite: 'points', force: 2 })).toBe('Prends 3 pénalités ou distribue 2 pénalités');
  });
  it('jamais plus de 6 ni moins de 1', () => { expect(doser(6, 3)).toBe(6); expect(doser(1, 1)).toBe(1); });
});

describe('tirages', () => {
  it('ne répète rien avant d\'avoir tout vu', () => {
    const vus = new Set<string>(), pool = ['a', 'b', 'c', 'd'], r = rngDe(3);
    const l = Array.from({ length: 9 }, () => choisir(pool, vus, (x) => x, r)!);
    expect(new Set(l.slice(0, 4)).size).toBe(4);
    expect(new Set(l.slice(4, 8)).size).toBe(4);
    l.slice(1).forEach((x, i) => expect(x).not.toBe(l[i]));
  });
  it('nomme tout le monde équitablement, jamais deux fois la même personne', () => {
    const c = new Map<string, number>();
    for (let i = 0; i < 20; i++) expect(new Set(nommer(J(5), 2, c, rngDe(i)).map((j) => j.id)).size).toBe(2);
    expect([...c.values()]).toEqual([8, 8, 8, 8, 8]);
  });
});

describe('La Tournée', () => {
  const cartes: CarteTournee[] = [
    ...Array.from({ length: 60 }, (_, i): CarteTournee => ({ k: (['defi', 'tous', 'vote'] as const)[i % 3], m: i % 2 ? 'apero' : 'coquin', t: `carte ${i} {A} {B}` })),
    ...Array.from({ length: 6 }, (_, i): CarteTournee => ({ k: 'regle', m: 'apero', t: `règle ${i} {A}`, d: 4, fin: `fin ${i} {A}`, court: 'r' })),
  ];
  it('respecte la longueur, les ambiances, et referme chaque règle avec le même prénom', () => {
    for (let g = 1; g < 40; g++) {
      const p = preparerTournee(cartes, J(4), ['apero'], 30, new Set(), rngDe(g));
      expect(p.length).toBe(30);
      expect(p.some((x) => x.m === 'coquin')).toBe(false);
      for (const f of p.filter((x) => x.k === 'fin')) expect(p.find((x) => x.k === 'regle' && x.regle === f.regle)!.noms).toEqual(f.noms);
      expect(reglesActives(p, p.length - 1)).toHaveLength(0);
      p.forEach((_, i) => expect(reglesActives(p, i).length).toBeLessThanOrEqual(2));
    }
  });
  it('écarte les cartes qui nomment plus de gens qu\'il n\'y en a', () => {
    expect(preparerTournee([{ k: 'duel', m: 'apero', t: '{A} {B} {C}' }], J(2), ['apero'], 5, new Set())).toHaveLength(0);
  });
});

describe('Le Dernier Debout', () => {
  const ep: Epreuve[] = (['duel', 'solo', 'vote', 'soin'] as const).map((k) => ({ k, m: 'apero', t: k }));
  it('finit toujours avec une seule personne en vie', () => {
    for (let g = 1; g < 60; g++) {
      const r = rngDe(g); let e = debutDebout(J(5)), n = 0;
      while (!gagnantDebout(e) && n++ < 300) {
        const l = epreuvesPossibles(ep, e, ['apero']), x = l[Math.floor(r() * l.length)], v = vivants(e);
        e = { ...bouger(e, v[Math.floor(r() * v.length)], x.k === 'soin' ? 1 : mortSubite(e) ? -2 : -1), manche: e.manche + 1 };
      }
      expect(gagnantDebout(e)).not.toBeNull();
      expect(e.morts).toHaveLength(4);
    }
  });
  it('à deux, seulement des duels', () => {
    let e = debutDebout(J(3)); e = bouger(e, 'j0', -9);
    expect(epreuvesPossibles(ep, e, ['apero']).map((x) => x.k)).toEqual(['duel']);
  });
});

describe("L'Intrus", () => {
  it('un seul mot différent, et sans mot il ne parle jamais en premier', () => {
    for (let g = 1; g < 80; g++) {
      const e = debutIntrus(J(5), ['Chat', 'Chien'], 1, true, rngDe(g));
      expect(e.intrus).toHaveLength(1);
      expect(e.mots[e.intrus[0]]).toBeNull();
      expect(e.ordre[0]).not.toBe(e.intrus[0]);
      expect(new Set(e.ordre).size).toBe(5);
    }
  });
  it('fin de partie', () => {
    const e = debutIntrus(J(4), ['Chat', 'Chien'], 1, false, rngDe(5));
    expect(issueIntrus(e)).toBeNull();
    expect(issueIntrus({ ...e, sortis: e.intrus })).toBe('groupe');
    expect(issueIntrus({ ...e, sortis: e.ordre.filter((x) => !e.intrus.includes(x)).slice(0, 2) })).toBe('intrus');
  });
});

describe('cartes et derby', () => {
  it('52 cartes différentes', () => { expect(new Set(paquet().map((c) => `${c.v}${c.c}`)).size).toBe(52); });
  it('la course a un seul gagnant, à l\'arrivée', () => {
    for (let g = 1; g < 100; g++) {
      const { pas, gagnant } = courir(rngDe(g)), fin = pas[pas.length - 1].pos;
      expect(fin[gagnant]).toBe(PISTE);
      expect(fin.filter((p) => p >= PISTE)).toHaveLength(1);
      expect(Math.min(...pas.flatMap((p) => p.pos))).toBeGreaterThanOrEqual(0);
    }
  });
});
