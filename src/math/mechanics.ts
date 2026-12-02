import { TensileMetrics } from '../types';
import { linearRegression, trapezoidArea } from './signal';

/**
 * Analyze tensile Stress (MPa) vs Strain (%) curve:
 * - Automatic linear elastic region detection -> Young's Modulus E (MPa) & R²
 * - 0.2% offset yield strength (RP0.2)
 * - Ultimate Tensile Strength (UTS)
 * - Fracture Elongation (%)
 * - Toughness / Work of Fracture (MJ/m³) = ∫ σ dε (with ε in m/m)
 */
export function analyzeTensile(strainPct: number[], stressMPa: number[]): TensileMetrics | null {
  const n = strainPct.length;
  if (n < 6) return null;

  // 1. UTS & Fracture elongation
  let utsIdx = 0;
  let utsMPa = -Infinity;
  for (let i = 0; i < n; i++) {
    if (stressMPa[i] > utsMPa) {
      utsMPa = stressMPa[i];
      utsIdx = i;
    }
  }
  const utsStrainPercent = strainPct[utsIdx];
  const fractureStrainPercent = strainPct[n - 1];

  // 2. Toughness (MJ/m³): 1 MPa * (1 m/m) = 1 MJ/m³ => divide strain(%) by 100
  const strainDimless = strainPct.map((e) => e / 100);
  const clampedStress = stressMPa.map((s) => Math.max(0, s));
  const toughnessMJm3 = Math.max(0, trapezoidArea(strainDimless, clampedStress));

  // 3. Locate cleanest initial elastic linear region between 5% and 45% of UTS (to avoid toe & plastic roll-off)
  const elasticCandidates: number[] = [];
  for (let i = 0; i <= utsIdx; i++) {
    if (stressMPa[i] >= utsMPa * 0.06 && stressMPa[i] <= utsMPa * 0.55) {
      elasticCandidates.push(i);
    }
  }

  let bestStart = 0;
  let bestEnd = Math.min(n - 1, Math.max(3, Math.floor(utsIdx * 0.25)));
  let bestReg = linearRegression(
    strainPct.slice(bestStart, bestEnd + 1),
    stressMPa.slice(bestStart, bestEnd + 1)
  );

  if (elasticCandidates.length >= 4) {
    const startIdx = elasticCandidates[0];
    const maxEndIdx = elasticCandidates[elasticCandidates.length - 1];
    let bestScore = -Infinity;

    for (let eIdx = startIdx + 3; eIdx <= maxEndIdx; eIdx++) {
      const xs = strainPct.slice(startIdx, eIdx + 1);
      const ys = stressMPa.slice(startIdx, eIdx + 1);
      const reg = linearRegression(xs, ys);
      if (reg.slope <= 0) continue;
      // Favor high linearity (R^2 >= 0.995) and longer elastic segment
      const spanFrac = (eIdx - startIdx) / Math.max(1, maxEndIdx - startIdx);
      const score = reg.r2 * 100 + spanFrac * 1.2 - (reg.r2 < 0.99 ? (0.99 - reg.r2) * 500 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestStart = startIdx;
        bestEnd = eIdx;
        bestReg = reg;
      }
    }
  }

  // Since strain is in %, E (MPa) = d(stress MPa) / d(strain m/m) = slope_MPa_per_pct * 100
  const youngsModulusMPa = Math.max(0, bestReg.slope * 100);

  // 4. 0.2% offset yield strength: offset line y = slope * (x - x0 - 0.2)
  // where x0 = -intercept / slope is toe-corrected zero strain
  let yieldStrengthMPa: number | null = null;
  let yieldStrainPercent: number | null = null;

  if (bestReg.slope > 1e-6) {
    const x0 = -bestReg.intercept / bestReg.slope;
    const offsetLine = (x: number) => bestReg.slope * (x - x0 - 0.2);

    for (let i = bestStart; i < n - 1; i++) {
      if (strainPct[i] < x0 + 0.15) continue;
      const diff0 = stressMPa[i] - offsetLine(strainPct[i]);
      const diff1 = stressMPa[i + 1] - offsetLine(strainPct[i + 1]);
      if (diff0 >= 0 && diff1 <= 0) {
        const frac = diff0 / Math.max(1e-12, diff0 - diff1);
        yieldStrainPercent = strainPct[i] + frac * (strainPct[i + 1] - strainPct[i]);
        yieldStrengthMPa = stressMPa[i] + frac * (stressMPa[i + 1] - stressMPa[i]);
        break;
      }
    }
  }

  return {
    youngsModulusMPa,
    elasticFitR2: bestReg.r2,
    elasticStrainStart: strainPct[bestStart],
    elasticStrainEnd: strainPct[bestEnd],
    elasticSlope: bestReg.slope,
    elasticIntercept: bestReg.intercept,
    yieldStrengthMPa,
    yieldStrainPercent,
    utsMPa,
    utsStrainPercent,
    fractureStrainPercent,
    toughnessMJm3,
  };
}
