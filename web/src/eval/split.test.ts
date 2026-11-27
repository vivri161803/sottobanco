import { describe, expect, it } from 'vitest';
import { splitList } from './split';

describe('eval/split', () => {
  it('T26-A1 lista di 7 libri con 3 seed dà 3 seed e 4 bersagli', () => {
    const books = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const { seeds, targets } = splitList(books, 3);
    expect(seeds).toHaveLength(3);
    expect(targets).toHaveLength(4);
    expect(seeds).toEqual(['a', 'b', 'c']);
    expect(targets).toEqual(['d', 'e', 'f', 'g']);
  });

  it('T26-A1 lista di 5 libri dà 2 seed e 3 bersagli', () => {
    const books = ['e', 'd', 'c', 'b', 'a'];
    const { seeds, targets } = splitList(books, 3);
    expect(seeds).toHaveLength(2);
    expect(targets).toHaveLength(3);
    expect(seeds).toEqual(['e', 'd']);
    expect(targets).toEqual(['c', 'b', 'a']);
  });
});
