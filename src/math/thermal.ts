import { DscMetrics } from '../types';
import { numericalGradient, savitzkyGolay, trapezoidArea } from './signal';

/**
 * Analyze DSC Heat Flow (W/g) vs Temperature (°C):
 * - Glass transition Tg (step inflection midpoint + onset/endset)
 * - Cold crystallization Tc & enthalpy ΔHc (J/g, assuming standard 10 °C/min heating rate)
 * - Melting peak Tm & enthalpy ΔHm (J/g)
 */
export function analyzeDsc(
  tempC: number[],
  heatFlowRaw: number[],
  options: { endoUp?: boolean; heatingRateCPerMin?: number } = {}
): DscMetrics | null {
  const n = tempC.length;
  if (n < 20) return null;

  const endoUp = options.endoUp ?? true;
  const rateCPerSec = (options.heatingRateCPerMin ?? 10) / 60;
  // Internally orient so Endothermic is POSITIVE (+), Exothermic is NEGATIVE (-)
  const hf = heatFlowRaw.map((v) => (endoUp ? v : -v));
  const smooth = savitzkyGolay(hf, Math.min(15, Math.max(7, Math.floor(n / 20) | 1)), 3);

  let minH = Infinity;
  let maxH = -Infinity;
  for (const v of smooth) {
    if (v < minH) minH = v;
    if (v > maxH) maxH = v;
  }
  const spanH = Math.max(1e-6, maxH - minH);

  // 1. Melting peak Tm: strongest endothermic (+ upward) peak in upper 65% of temperature range
  const tMin = tempC[0];
  const tMax = tempC[n - 1];
  const tSpan = Math.max(1, tMax - tMin);

  let tmIdx = -1;
  let tmVal = -Infinity;
  for (let i = Math.floor(n * 0.35); i < n - 3; i++) {
    if (smooth[i] > smooth[i - 1] && smooth[i] >= smooth[i + 1] && smooth[i] > tmVal) {
      tmVal = smooth[i];
      tmIdx = i;
    }
  }

  let tmC: number | null = null;
  let tmEnthalpyJg: number | null = null;
  if (tmIdx > 0) {
    // Check prominence of melting peak
    const leftSearchStart = Math.max(0, tmIdx - Math.floor(n * 0.2));
    const rightSearchEnd = Math.min(n - 1, tmIdx + Math.floor(n * 0.15));
    let leftBaseIdx = leftSearchStart;
    for (let i = leftSearchStart; i < tmIdx; i++) {
      if (smooth[i] < smooth[leftBaseIdx]) leftBaseIdx = i;
    }
    let rightBaseIdx = tmIdx + 1;
    for (let i = tmIdx + 1; i <= rightSearchEnd; i++) {
      if (smooth[i] < smooth[rightBaseIdx]) rightBaseIdx = i;
    }
    const baseAtTm =
      smooth[leftBaseIdx] +
      ((smooth[rightBaseIdx] - smooth[leftBaseIdx]) * (tempC[tmIdx] - tempC[leftBaseIdx])) /
        Math.max(1e-6, tempC[rightBaseIdx] - tempC[leftBaseIdx]);

    if (smooth[tmIdx] - baseAtTm > spanH * 0.12) {
      tmC = tempC[tmIdx];
      const segX = tempC.slice(leftBaseIdx, rightBaseIdx + 1);
      const segY = smooth.slice(leftBaseIdx, rightBaseIdx + 1).map((v, k) => {
        const bx = segX[k];
        const bVal =
          smooth[leftBaseIdx] +
          ((smooth[rightBaseIdx] - smooth[leftBaseIdx]) * (bx - tempC[leftBaseIdx])) /
            Math.max(1e-6, tempC[rightBaseIdx] - tempC[leftBaseIdx]);
        return Math.max(0, v - bVal);
      });
      tmEnthalpyJg = trapezoidArea(segX, segY) / rateCPerSec;
    }
  }

  // 2. Cold crystallization Tc: strongest exothermic (- downward) valley before Tm
  let tcIdx = -1;
  let tcVal = Infinity;
  const tcLimit = tmIdx > 0 ? Math.max(Math.floor(n * 0.2), tmIdx - Math.floor(n * 0.1)) : Math.floor(n * 0.75);
  for (let i = Math.floor(n * 0.15); i < tcLimit; i++) {
    if (smooth[i] < smooth[i - 1] && smooth[i] <= smooth[i + 1] && smooth[i] < tcVal) {
      tcVal = smooth[i];
      tcIdx = i;
    }
  }

  let tcC: number | null = null;
  let tcEnthalpyJg: number | null = null;
  if (tcIdx > 0) {
    const lStart = Math.max(0, tcIdx - Math.floor(n * 0.15));
    const rEnd = Math.min(n - 1, tcIdx + Math.floor(n * 0.15));
    let lBase = lStart;
    for (let i = lStart; i < tcIdx; i++) if (smooth[i] > smooth[lBase]) lBase = i;
    let rBase = tcIdx + 1;
    for (let i = tcIdx + 1; i <= rEnd; i++) if (smooth[i] > smooth[rBase]) rBase = i;
    const baseAtTc =
      smooth[lBase] +
      ((smooth[rBase] - smooth[lBase]) * (tempC[tcIdx] - tempC[lBase])) /
        Math.max(1e-6, tempC[rBase] - tempC[lBase]);

    if (baseAtTc - smooth[tcIdx] > spanH * 0.1) {
      tcC = tempC[tcIdx];
      const segX = tempC.slice(lBase, rBase + 1);
      const segY = smooth.slice(lBase, rBase + 1).map((v, k) => {
        const bx = segX[k];
        const bVal =
          smooth[lBase] +
          ((smooth[rBase] - smooth[lBase]) * (bx - tempC[lBase])) /
            Math.max(1e-6, tempC[rBase] - tempC[lBase]);
        return Math.max(0, bVal - v);
      });
      tcEnthalpyJg = trapezoidArea(segX, segY) / rateCPerSec;
    }
  }

  // 3. Glass Transition Tg: look for endothermic baseline step (+dH/dT peak where signal stays elevated afterward)
  // Search region before Tc (or first 55% of range)
  const tgSearchEnd =
    tcIdx > 0
      ? Math.max(Math.floor(n * 0.1), tcIdx - Math.floor(n * 0.12))
      : tmIdx > 0
        ? Math.max(Math.floor(n * 0.1), tmIdx - Math.floor(n * 0.2))
        : Math.floor(n * 0.65);

  const deriv = savitzkyGolay(numericalGradient(tempC, smooth), 9, 2);
  let tgIdx = -1;
  let bestStepScore = 0;

  const winPts = Math.max(4, Math.floor((8 / tSpan) * n)); // ~8°C step half-width
  for (let i = Math.max(winPts + 2, Math.floor(n * 0.05)); i < tgSearchEnd - winPts; i++) {
    if (deriv[i] <= 0) continue;
    // Compare stable baseline before (i - winPts) and after (i + winPts)
    const beforeMean =
      smooth.slice(Math.max(0, i - winPts * 2), i - Math.floor(winPts * 0.6)).reduce((a, b) => a + b, 0) /
      Math.max(1, Math.floor(winPts * 1.4));
    const afterMean =
      smooth.slice(i + Math.floor(winPts * 0.6), Math.min(n, i + winPts * 2)).reduce((a, b) => a + b, 0) /
      Math.max(1, Math.floor(winPts * 1.4));
    const stepHeight = afterMean - beforeMean;
    if (stepHeight > spanH * 0.025) {
      const score = deriv[i] * stepHeight;
      if (score > bestStepScore) {
        bestStepScore = score;
        tgIdx = i;
      }
    }
  }

  let tgC: number | null = null;
  let tgOnsetC: number | null = null;
  let tgEndsetC: number | null = null;
  let tgStep: number | null = null;

  if (tgIdx > 0) {
    tgC = tempC[tgIdx];
    tgOnsetC = tempC[Math.max(0, tgIdx - Math.floor(winPts * 0.8))];
    tgEndsetC = tempC[Math.min(n - 1, tgIdx + Math.floor(winPts * 0.8))];
    tgStep = Math.abs(
      smooth[Math.min(n - 1, tgIdx + winPts)] - smooth[Math.max(0, tgIdx - winPts)]
    );
  }

  return {
    tgC,
    tgOnsetC,
    tgEndsetC,
    tgStep,
    tcC,
    tcEnthalpyJg,
    tmC,
    tmEnthalpyJg,
  };
}
