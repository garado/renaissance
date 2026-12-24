/**
 * Position for an item dropped at `index` in a column, given the positions of the
 * other items in order. Only the moved item changes; it takes a value between
 * its new neighbours.
 */
export function positionAt(others: number[], index: number): number {
  const before = others[index - 1]
  const after = others[index]
  if (before === undefined && after === undefined) return 1
  if (before === undefined) return after - 1
  if (after === undefined) return Math.floor(before) + 1
  return (before + after) / 2
}
