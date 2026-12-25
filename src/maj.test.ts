import { describe, expect, it } from 'vitest';
import { programme, rechargeable } from './maj';

describe('mise à jour toute seule', () => {
  it('lit la version dans la page', () => {
    expect(programme('<script type="module" crossorigin src="./assets/index-B3u2p50H.js"></script>')).toBe('index-B3u2p50H.js');
    expect(programme('<script type="module" src="/src/main.tsx"></script>')).toBe('');
  });
  it('ne recharge jamais une partie ni un téléphone', () => {
    for (const h of ['#/run/abc', '#/j/123456', '#/r/123?k=1', '#/integre/partie', '#/integre/tel']) for (const o of [true, false]) expect(rechargeable(h, o)).toBe(false);
    for (const h of ['', '#/host', '#/integre/choix', '#/bank']) expect(rechargeable(h, true)).toBe(true);
    expect(rechargeable('#/host', false)).toBe(true);
    for (const h of ['#/integre/choix', '#/edit/x', '#/apero/loup']) expect(rechargeable(h, false)).toBe(false);
  });
});
