export interface SplitResult {
  seeds: string[];
  targets: string[];
}

export function splitList(books: readonly string[], q: number): SplitResult {
  const seedCount = Math.max(0, Math.min(q, Math.floor(books.length / 2)));
  return {
    seeds: books.slice(0, seedCount),
    targets: books.slice(seedCount),
  };
}
