/**
 * FTIR spectral utilities: %T <-> Absorbance conversion and inverted-peak helper.
 */

export function isTransmittanceSpectrum(y: number[]): boolean {
  if (y.length === 0) return false;
  let max = -Infinity;
  let min = Infinity;
  let aboveTen = 0;
  for (const v of y) {
    if (v > max) max = v;
    if (v < min) min = v;
    if (v > 10) aboveTen++;
  }
  // Standard %T lives in ~[5, 105] with most points high (baseline near 80-100%)
  return max > 15 && max <= 120 && min >= -5 && aboveTen / y.length > 0.6;
}

export function transmittanceToAbsorbance(y: number[]): number[] {
  const isPct = isTransmittanceSpectrum(y);
  return y.map((v) => {
    const t = isPct ? Math.max(0.1, Math.min(100, v)) / 100 : Math.max(0.001, Math.min(1, v));
    return -Math.log10(t);
  });
}
