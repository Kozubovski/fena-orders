// Rounds numerator / denominator half up using integer arithmetic only.
export function divideRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || numerator < 0) {
    throw new RangeError(`numerator must be a non-negative safe integer, got ${numerator}`);
  }
  if (!Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new RangeError(`denominator must be a positive safe integer, got ${denominator}`);
  }
  const dividend = 2 * numerator + denominator;
  const divisor = 2 * denominator;
  return (dividend - (dividend % divisor)) / divisor;
}
