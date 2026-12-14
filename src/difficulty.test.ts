import { describe, expect, it } from 'vitest';
import { playedDifficulty, roundRate, validStats } from './difficulty';

describe('difficulté qui apprend des parties', () => {
  it('sans partie (ou une seule) : la note de la banque', () => {
    expect(playedDifficulty(1)).toBe(1);
    expect(playedDifficulty(2, [1, 0])).toBe(2);
    expect(playedDifficulty(3, [1, 1])).toBe(3);
  });
  it('« difficile » que tout le monde trouve devient moyen puis facile', () => {
    expect(playedDifficulty(3, [2, 2])).toBe(2);
    expect(playedDifficulty(3, [5, 5])).toBe(1);
  });
  it('« facile » que personne ne trouve devient moyen puis difficile', () => {
    expect(playedDifficulty(1, [3, 0])).toBe(2);
    expect(playedDifficulty(1, [6, 0])).toBe(3);
  });
  it('« moyen » trouvé une fois sur deux reste moyen', () => {
    expect(playedDifficulty(2, [10, 5])).toBe(2);
  });
});

describe('taux de réussite d\'une musique', () => {
  const base = { mode: 'ecrit' as const, players: 4, found: 1, listenedMs: 15000, flash: false };
  it('écrit : part des joueurs qui ont trouvé', () => expect(roundRate(base)).toBe(0.25));
  it('buzzer : quelqu\'un a trouvé = 1, personne = 0', () => {
    expect(roundRate({ ...base, mode: 'buzzer' })).toBe(1);
    expect(roundRate({ ...base, mode: 'buzzer', found: 0 })).toBe(0);
  });
  it('musique passée trop vite ou extrait éclair sans réponse : ne compte pas', () => {
    expect(roundRate({ ...base, found: 0, listenedMs: 3000 })).toBeNull();
    expect(roundRate({ ...base, found: 0, flash: true })).toBeNull();
    expect(roundRate({ ...base, players: 0 })).toBeNull();
  });
  it('données reçues abîmées : ignorées', () => {
    expect(validStats({ ok: [3, 1], bad: [1, 5], 'X Y': [1, 1], neg: [-1, 0] })).toEqual({ ok: [3, 1] });
  });
});

describe('cas limites', () => {
  it('« Passer » sans réponse : ne compte pas', () => {
    expect(roundRate({ mode: 'ecrit', players: 3, found: 0, listenedMs: 20000, flash: false, skipped: true })).toBeNull();
  });
  it('difficulté de départ abîmée : traitée comme moyenne', () => {
    expect(playedDifficulty(undefined as never)).toBe(2);
  });
});
