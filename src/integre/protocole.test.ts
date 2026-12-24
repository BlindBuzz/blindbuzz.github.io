import { describe, expect, it } from 'vitest';
import { lignesDeJeu, lignesDePartie, lireConfig, origineAcceptee } from './protocole';

describe('sites autorisés à afficher BlindBuzz', () => {
  it('Ouizz et le PC de développement, personne d\'autre', () => {
    expect(origineAcceptee('https://gab1point0.github.io', false)).toBe(true);
    expect(origineAcceptee('http://localhost:5200', false)).toBe(true);
    expect(origineAcceptee('https://gab1point0.github.io.pirate.com', false)).toBe(false);
    expect(origineAcceptee('http://localhost.pirate.com', true)).toBe(false);
    expect(origineAcceptee('http://192.168.1.20:5200', false)).toBe(false);
    expect(origineAcceptee('http://192.168.1.20:5200', true)).toBe(true);
  });
});

describe('réglages gardés dans la diapo', () => {
  it('refuse ce qui n\'est pas un jeu', () => {
    for (const x of [null, 3, 'blind', [], {}, { jeu: 'poker' }, { jeu: 'blind' }, { jeu: 'apero' }]) expect(lireConfig(x)).toBeNull();
  });
  it('complète un blind test et enlève le gage', () => {
    const c = lireConfig({ jeu: 'blind', nom: 'Disney', nombre: 10, filtres: { keywords: ['disney'], difficulties: [1, 9] }, reglages: { mode: 'ecrit', gages: true } });
    expect(c).toMatchObject({ jeu: 'blind', nombre: 10, filtres: { categories: [], difficulties: [1], keywords: ['disney'] }, reglages: { mode: 'ecrit', gages: false, target: 'titre', answerTime: 8 } });
  });
  it('TimeBuzz est toujours en réponse écrite, QuizzBuzz toujours au buzzer', () => {
    expect(lireConfig({ jeu: 'time', filtres: {}, reglages: { mode: 'buzzer' } })).toMatchObject({ reglages: { mode: 'ecrit', target: 'annee' } });
    expect(lireConfig({ jeu: 'quizz', niveaux: [], themes: ['zelda', 4], reglages: { mode: 'ecrit' } })).toMatchObject({ themes: ['zelda'], niveaux: [1, 2, 3], reglages: { mode: 'buzzer', target: 'culture' } });
  });
});

describe('classement envoyé à Ouizz', () => {
  const players = [{ pid: 'a', score: 9, rank: 1, team: 0 }, { pid: 'b', score: 8, rank: 2, team: 1 }, { pid: 'c', score: 7, rank: 3, team: 1 }];
  it('chacun pour soi', () => expect(lignesDePartie({ players, teams: 0 })).toEqual([{ pid: 'a', rang: 1, score: 9 }, { pid: 'b', rang: 2, score: 8 }, { pid: 'c', rang: 3, score: 7 }]));
  it('en équipes, toute l\'équipe gagne', () => expect(lignesDePartie({ players, teams: 2 })).toEqual([{ pid: 'a', rang: 2, score: 9 }, { pid: 'b', rang: 1, score: 15 }, { pid: 'c', rang: 1, score: 15 }]));
  it('tournoi : la place, pas les points', () => expect(lignesDePartie({ players, teams: 0, tournoi: {} })[0]).toEqual({ pid: 'a', rang: 1 }));
  it('jeu individuel, égalité comprise', () => {
    const j = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    expect(lignesDeJeu(j, { lignes: [{ cle: 'b', score: 5 }, { cle: 'a', score: 5 }, { cle: 'c', score: 1 }], soiree: [] }).map((l) => l.rang)).toEqual([1, 1, 3]);
  });
  it('MimeBuzz : les points de son équipe', () => {
    const j = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    expect(lignesDeJeu(j, { lignes: [{ cle: '0', score: 4 }, { cle: '1', score: 6 }], soiree: [{ name: 'A', score: 4 }, { name: 'B', score: 6 }] })).toEqual([{ pid: 'a', rang: 2, score: 4 }, { pid: 'b', rang: 1, score: 6 }]);
  });
  it('MimeBuzz : la 2e équipe est 2e même si la première compte deux joueurs', () => {
    const j = ['A', 'B', 'C'].map((name) => ({ id: name.toLowerCase(), name }));
    expect(lignesDeJeu(j, { lignes: [{ cle: '0', score: 9 }, { cle: '1', score: 6 }], soiree: [{ name: 'A', score: 9 }, { name: 'B', score: 9 }, { name: 'C', score: 6 }] }).map((l) => l.rang)).toEqual([1, 1, 2]);
  });
});
