export function isPositiveReal(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x > 0;
}
