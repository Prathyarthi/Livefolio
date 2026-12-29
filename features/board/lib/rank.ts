/**
 * Cards keep a number per column, ascending. Moving a card only rewrites that
 * card, by giving it a number between its neighbours.
 */
export const RANK_STEP = 1024;

/** Below this gap, halving again risks two cards with the same number. */
const MIN_GAP = 1e-6;

export function rankForTop(first: number | null): number {
  return first === null ? RANK_STEP : first - RANK_STEP;
}

/** Null means the gap is used up and the column has to be renumbered first. */
export function rankBetween(above: number, below: number | null): number | null {
  if (below === null) return above + RANK_STEP;
  if (below - above < MIN_GAP) return null;
  return above + (below - above) / 2;
}
