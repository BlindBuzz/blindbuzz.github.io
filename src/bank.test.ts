import { describe, expect, it } from 'vitest';
import { acceptedAnswers, checkAnswer, normalize } from './bank';

describe('normalize', () => {
  it('enlève accents, ponctuation et article', () => {
    expect(normalize('  Le Roi Lion ! ')).toBe('roi lion');
    expect(normalize("L'Âge de glace")).toBe('age de glace');
    expect(normalize('The Last of Us')).toBe('last of us');
    expect(normalize('Tom & Jerry')).toBe('tom et jerry');
  });
});

describe('checkAnswer', () => {
  const acc = acceptedAnswers({ title: 'Le Roi Lion', aliases: ['The Lion King'] });
  it('accepte le titre, les alias et les petites fautes', () => {
    expect(checkAnswer('roi lion', acc)).toBe('ok');
    expect(checkAnswer('le roi lyon', acc)).toBe('ok');
    expect(checkAnswer('lion king', acc)).toBe('ok');
  });
  it('refuse une autre œuvre', () => {
    expect(checkAnswer('Aladdin', acc)).toBe('non');
    expect(checkAnswer('', acc)).toBe('non');
  });
  it('dit « presque » quand on est proche', () => {
    expect(checkAnswer('roi lio', acc)).toBe('ok');
    expect(checkAnswer('roi liii', acc)).not.toBe('non');
  });
  it('chiffres romains', () => {
    expect(checkAnswer('rocky 2', acceptedAnswers({ title: 'Rocky II' }))).toBe('ok');
  });
  it('titres courts : pas de tolérance', () => {
    const up = acceptedAnswers({ title: 'Up' });
    expect(checkAnswer('up', up)).toBe('ok');
    expect(checkAnswer('us', up)).toBe('non');
  });
});
