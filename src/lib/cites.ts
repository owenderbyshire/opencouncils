/**
 * New numbers for the sources of a written overview, so that a reader meets them in order: the first one cited is 1.
 * They are stored in the order they were read, which put "[5][10][8]" under the opening line. Sources that nothing
 * cites come last.
 */
export function inReadingOrder(cited: number[][], sources: number[]): Map<number, number> {
  const order = new Set([...cited.flatMap((group) => [...group].sort((a, b) => a - b)), ...sources]);
  return new Map([...order].map((n, i) => [n, i + 1]));
}
