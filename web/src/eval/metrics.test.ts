import { describe, expect, it } from 'vitest';
import { bootstrapCI, citationValidity, hitRate, recallAtK } from './metrics';

describe('eval/metrics', () => {
  it('T26-A2 recall@10 con 2 bersagli su 4 nei top-10 vale 0,5', () => {
    const ranked = ['x1', 't1', 'x2', 't2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8', 't3'];
    expect(recallAtK(ranked, ['t1', 't2', 't3', 't4'], 10)).toBeCloseTo(0.5, 10);
  });

  it('T26-A2 hit rate su 3 liste con colpi in 2 vale 0,67', () => {
    expect(hitRate([0.5, 0, 0.25])).toBeCloseTo(2 / 3, 2);
  });

  it('T26-A3 recall per lista tutti 0,5 dà intervallo [0,5, 0,5]', () => {
    const [lo, hi] = bootstrapCI([0.5, 0.5, 0.5, 0.5], 42);
    expect(lo).toBeCloseTo(0.5, 10);
    expect(hi).toBeCloseTo(0.5, 10);
  });

  it('T26-A3 metà 0 e metà 1 contiene 0,5 con estremi diversi', () => {
    const [lo, hi] = bootstrapCI([0, 0, 0, 0, 1, 1, 1, 1], 42);
    expect(lo).toBeLessThanOrEqual(0.5);
    expect(hi).toBeGreaterThanOrEqual(0.5);
    expect(lo).toBeLessThan(hi);
  });

  it('T26-A3 con lo stesso seme dà lo stesso risultato', () => {
    const v = [0, 1, 0, 1, 1, 0, 0, 1];
    expect(bootstrapCI(v, 42)).toEqual(bootstrapCI(v, 42));
  });

  it('T26-A4 4 frasi di cui 3 con un id valido danno citazioni valide 0,75', () => {
    const valid = new Set(['a', 'b', 'c']);
    const sentences = [{ ids: ['a'] }, { ids: ['x', 'b'] }, { ids: ['c'] }, { ids: ['zz'] }];
    expect(citationValidity(sentences, valid)).toBeCloseTo(0.75, 10);
  });
});
