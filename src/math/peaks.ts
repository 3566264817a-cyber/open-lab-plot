import { DetectedPeak, PeakFitOptions, PeakFitResult, PeakShape } from '../types';
import { solveLinearSystem, trapezoidArea } from './signal';
import { matchFtirGroup, matchXrdReference } from '../data/referencePeaks';

const LN2 = Math.LN2;
const SQRT_PI_OVER_4LN2 = Math.sqrt(Math.PI / (4 * LN2)); // ~1.06446701943

export function evaluateSinglePeak(
  x: number,
  amp: number,
  center: number,
  fwhm: number,
  eta: number,
  shape: PeakShape
): number {
  const w = Math.max(1e-6, fwhm);
  const dx = x - center;
  const halfW = w * 0.5;
  const g = Math.exp((-4 * LN2 * (dx * dx)) / (w * w));
  if (shape === 'gaussian') return amp * g;
  const l = 1 / (1 + (dx / halfW) * (dx / halfW));
  if (shape === 'lorentzian') return amp * l;
  const clampedEta = Math.min(1, Math.max(0, eta));
  return amp * (clampedEta * l + (1 - clampedEta) * g);
}

export function singlePeakArea(amp: number, fwhm: number, eta: number, shape: PeakShape): number {
  const w = Math.max(0, fwhm);
  const areaG = amp * w * SQRT_PI_OVER_4LN2;
  const areaL = amp * (Math.PI * 0.5) * w;
  if (shape === 'gaussian') return areaG;
  if (shape === 'lorentzian') return areaL;
  const clampedEta = Math.min(1, Math.max(0, eta));
  return clampedEta * areaL + (1 - clampedEta) * areaG;
}

export interface RawPeakCandidate {
  index: number;
  x: number;
  y: number;
  prominence: number;
  fwhm: number;
  isManual?: boolean;
}

/**
 * Topographic prominence-based peak detection matching scipy.signal.find_peaks.
 */
export function findPeaks(
  x: number[],
  y: number[],
  options: {
    minProminenceRatio?: number;
    minDistancePoints?: number;
    maxPeaks?: number;
  } = {}
): RawPeakCandidate[] {
  const n = y.length;
  if (n < 5) return [];

  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of y) {
    if (v < minY) minY = v;
    if (v > maxY) maxY = v;
  }
  const rangeY = maxY - minY;
  if (rangeY < 1e-12) return [];

  const minProm = (options.minProminenceRatio ?? 0.06) * rangeY;
  const minDist = Math.max(2, options.minDistancePoints ?? Math.floor(n / 45));
  const maxPeaks = options.maxPeaks ?? 8;

  // Step 1: Collect strict local maxima (handling flat plateaus)
  const localMaxIndices: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (y[i] > y[i - 1]) {
      let right = i;
      while (right + 1 < n - 1 && y[right + 1] === y[i]) right++;
      if (y[right] > y[right + 1]) {
        localMaxIndices.push(Math.floor((i + right) / 2));
      }
      i = right;
    }
  }

  // Step 2: Exact topographic prominence for each candidate
  const scored: RawPeakCandidate[] = [];
  for (const idx of localMaxIndices) {
    const peakY = y[idx];

    let leftMin = peakY;
    for (let i = idx - 1; i >= 0; i--) {
      if (y[i] < leftMin) leftMin = y[i];
      if (y[i] > peakY) break;
    }

    let rightMin = peakY;
    for (let i = idx + 1; i < n; i++) {
      if (y[i] < rightMin) rightMin = y[i];
      if (y[i] > peakY) break;
    }

    const refBase = Math.max(leftMin, rightMin);
    const prominence = peakY - refBase;
    if (prominence < minProm) continue;

    // Estimate FWHM at half-prominence level
    const halfLevel = refBase + prominence * 0.5;
    let leftX = x[idx];
    for (let i = idx; i > 0; i--) {
      if (y[i - 1] <= halfLevel && y[i] >= halfLevel) {
        const frac = (halfLevel - y[i - 1]) / Math.max(1e-12, y[i] - y[i - 1]);
        leftX = x[i - 1] + frac * (x[i] - x[i - 1]);
        break;
      }
      leftX = x[i - 1];
    }
    let rightX = x[idx];
    for (let i = idx; i < n - 1; i++) {
      if (y[i] >= halfLevel && y[i + 1] <= halfLevel) {
        const frac = (y[i] - halfLevel) / Math.max(1e-12, y[i] - y[i + 1]);
        rightX = x[i] + frac * (x[i + 1] - x[i]);
        break;
      }
      rightX = x[i + 1];
    }

    const dxAvg = Math.abs(x[n - 1] - x[0]) / Math.max(1, n - 1);
    const fwhm = Math.max(dxAvg * 1.5, Math.abs(rightX - leftX));
    scored.push({ index: idx, x: x[idx], y: peakY, prominence, fwhm, isManual: false });
  }

  // Step 3: Greedy non-maximum suppression by prominence (matches scipy distance selection)
  scored.sort((a, b) => b.prominence - a.prominence);
  const kept: RawPeakCandidate[] = [];
  for (const cand of scored) {
    if (kept.some((k) => Math.abs(k.index - cand.index) < minDist)) continue;
    kept.push(cand);
    if (kept.length >= maxPeaks) break;
  }

  kept.sort((a, b) => a.x - b.x);
  return kept;
}

function findNearestIndex(x: number[], target: number): number {
  let nearestIdx = 0;
  let minDx = Infinity;
  for (let i = 0; i < x.length; i++) {
    const d = Math.abs(x[i] - target);
    if (d < minDx) {
      minDx = d;
      nearestIdx = i;
    }
  }
  return nearestIdx;
}

function computeResidualStats(yRaw: number[], fittedCurve: number[]): {
  residuals: number[];
  r2: number;
  rmse: number;
  residualStd: number;
  maxAbsResidual: number;
} {
  const n = yRaw.length;
  if (n === 0) {
    return { residuals: [], r2: 0, rmse: 0, residualStd: 0, maxAbsResidual: 0 };
  }
  const residuals = new Array<number>(n);
  let meanY = 0;
  let meanRes = 0;
  let maxAbsResidual = 0;
  for (let i = 0; i < n; i++) {
    meanY += yRaw[i];
    const r = yRaw[i] - fittedCurve[i];
    residuals[i] = r;
    meanRes += r;
    const absR = Math.abs(r);
    if (absR > maxAbsResidual) maxAbsResidual = absR;
  }
  meanY /= n;
  meanRes /= n;

  let ssTot = 0;
  let ssRes = 0;
  let varRes = 0;
  for (let i = 0; i < n; i++) {
    ssTot += (yRaw[i] - meanY) ** 2;
    ssRes += residuals[i] * residuals[i];
    const dr = residuals[i] - meanRes;
    varRes += dr * dr;
  }
  const r2 = ssTot < 1e-15 ? 1 : Math.max(0, 1 - ssRes / ssTot);
  const rmse = Math.sqrt(ssRes / n);
  const residualStd = Math.sqrt(varRes / n);
  return { residuals, r2, rmse, residualStd, maxAbsResidual };
}

/**
 * Compute local R^2 for a peak within [center - 2*fwhm, center + 2*fwhm]
 * (guaranteed at least 5 samples around the peak center).
 */
function computeLocalR2(
  x: number[],
  yRaw: number[],
  fittedCurve: number[],
  center: number,
  fwhm: number
): number {
  const n = x.length;
  if (n === 0) return 0;
  const halfWin = Math.max(fwhm * 2.0, 1e-6);
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(x[i] - center) <= halfWin) {
      indices.push(i);
    }
  }
  if (indices.length < 5) {
    const centerIdx = findNearestIndex(x, center);
    const start = Math.max(0, centerIdx - 2);
    const end = Math.min(n - 1, start + 4);
    indices.length = 0;
    for (let i = start; i <= end; i++) indices.push(i);
  }

  let meanLocal = 0;
  for (const idx of indices) meanLocal += yRaw[idx];
  meanLocal /= indices.length;

  let ssTot = 0;
  let ssRes = 0;
  for (const idx of indices) {
    const dy = yRaw[idx] - meanLocal;
    const dr = yRaw[idx] - fittedCurve[idx];
    ssTot += dy * dy;
    ssRes += dr * dr;
  }
  if (ssTot < 1e-15) return 1;
  return Math.max(0, 1 - ssRes / ssTot);
}

/**
 * Multi-peak Levenberg-Marquardt nonlinear least squares deconvolution.
 * Fits baseline-subtracted signal `ySignal = y - baseline` with sum of Gaussian, Lorentzian, or Pseudo-Voigt peaks.
 * Supports:
 * - Automatic prominence-based peak seeding (`findPeaks`)
 * - User-supplied `manualPeakCenters` (clicking canvas to add shoulder peaks or full manual seeding with `manualOnly`)
 * - User-deleted `excludedPeakCenters` to suppress unwanted auto-detected peaks
 * - Exact `residuals` (`yRaw - fittedCurve`), `residualStd`, `maxAbsResidual`, per-peak `r2Local` & `areaPercent`.
 */
export function fitMultiPeaks(
  x: number[],
  yRaw: number[],
  baseline: number[],
  options: PeakFitOptions
): PeakFitResult {
  const n = x.length;
  if (n < 3) {
    const baseCopy = [...baseline];
    const stats = computeResidualStats(yRaw, baseCopy);
    return {
      peaks: [],
      fittedCurve: baseCopy,
      residuals: stats.residuals,
      componentCurves: [],
      baselineCurve: baseCopy,
      r2: stats.r2,
      rmse: stats.rmse,
      residualStd: stats.residualStd,
      maxAbsResidual: stats.maxAbsResidual,
    };
  }

  const ySignal = yRaw.map((v, i) => v - baseline[i]);
  const xMin = Math.min(x[0], x[n - 1]);
  const xMax = Math.max(x[0], x[n - 1]);
  const xSpan = Math.max(1e-6, xMax - xMin);
  const dxAvg = xSpan / Math.max(1, n - 1);

  let maxSignal = 1e-6;
  for (const v of ySignal) if (v > maxSignal) maxSignal = v;

  // Step 1: Collect automatic candidates unless manualOnly is set
  let autoCandidates: RawPeakCandidate[] = options.manualOnly
    ? []
    : findPeaks(x, ySignal, {
        minProminenceRatio: options.sensitivity,
        maxPeaks: options.maxPeaks,
      });

  // Step 2: Filter out user-excluded auto peaks
  const excluded = (options.excludedPeakCenters ?? []).filter((c) => Number.isFinite(c));
  if (excluded.length > 0 && autoCandidates.length > 0) {
    autoCandidates = autoCandidates.filter((cand) => {
      const tol = Math.max(dxAvg * 4, cand.fwhm * 0.65);
      return !excluded.some((ex) => Math.abs(cand.x - ex) <= tol);
    });
  }

  // Compute typical FWHM from auto candidates for smart manual shoulder peak initialization
  const autoFwhms = autoCandidates.map((c) => c.fwhm).sort((a, b) => a - b);
  const medianAutoFwhm =
    autoFwhms.length > 0
      ? autoFwhms[Math.floor(autoFwhms.length / 2)]
      : Math.max(dxAvg * 4, xSpan * 0.025);

  // Step 3: Merge user-supplied manualPeakCenters
  const candidates: RawPeakCandidate[] = [...autoCandidates];
  const validManualCenters = (options.manualPeakCenters ?? [])
    .filter((c) => Number.isFinite(c))
    .map((c) => Math.min(xMax, Math.max(xMin, c)));

  const duplicateTol = Math.max(dxAvg * 2.0, xSpan * 0.002);
  for (const mc of validManualCenters) {
    // Skip near-identical duplicate manual seeds
    const existingManualIdx = candidates.findIndex(
      (c) => c.isManual && Math.abs(c.x - mc) <= duplicateTol
    );
    if (existingManualIdx >= 0) continue;

    // If manual seed lands virtually on top of an auto peak, promote that seed to manual
    const existingAutoIdx = candidates.findIndex(
      (c) => !c.isManual && Math.abs(c.x - mc) <= duplicateTol
    );
    const nearestIdx = findNearestIndex(x, mc);
    const localSig = ySignal[nearestIdx];

    if (existingAutoIdx >= 0) {
      candidates[existingAutoIdx] = {
        ...candidates[existingAutoIdx],
        x: mc,
        index: nearestIdx,
        isManual: true,
      };
    } else {
      const hasCloseNeighbor = candidates.some((c) => Math.abs(c.x - mc) < medianAutoFwhm * 2.5);
      const initAmp = Math.max(
        maxSignal * 0.05,
        localSig * (hasCloseNeighbor ? 0.62 : 0.92)
      );
      candidates.push({
        index: nearestIdx,
        x: mc,
        y: initAmp,
        prominence: initAmp,
        fwhm: Math.min(xSpan * 0.2, Math.max(dxAvg * 2, medianAutoFwhm * 0.85)),
        isManual: true,
      });
    }
  }

  candidates.sort((a, b) => a.x - b.x);

  if (candidates.length === 0) {
    const baseCopy = [...baseline];
    const stats = computeResidualStats(yRaw, baseCopy);
    return {
      peaks: [],
      fittedCurve: baseCopy,
      residuals: stats.residuals,
      componentCurves: [],
      baselineCurve: baseCopy,
      r2: stats.r2,
      rmse: stats.rmse,
      residualStd: stats.residualStd,
      maxAbsResidual: stats.maxAbsResidual,
    };
  }

  const K = candidates.length;
  const paramsPerPeak = options.shape === 'pseudo_voigt' ? 4 : 3;
  const totalParams = K * paramsPerPeak;

  // Pack initial parameters: [amp, center, fwhm, (eta)]
  let params = new Array<number>(totalParams);
  const initCenters = candidates.map((c) => c.x);

  for (let k = 0; k < K; k++) {
    const base = k * paramsPerPeak;
    params[base] = Math.max(1e-5, candidates[k].y);
    params[base + 1] = candidates[k].x;
    params[base + 2] = Math.min(xSpan * 0.25, Math.max(dxAvg * 1.5, candidates[k].fwhm));
    if (paramsPerPeak === 4) params[base + 3] = 0.5;
  }

  const clampParams = (p: number[]): number[] => {
    const c = [...p];
    for (let k = 0; k < K; k++) {
      const base = k * paramsPerPeak;
      c[base] = Math.min(maxSignal * 2.5, Math.max(0, c[base]));
      const shiftFactor = candidates[k].isManual ? 0.45 : 0.65;
      const maxShift = Math.max(dxAvg * 3.5, candidates[k].fwhm * shiftFactor);
      c[base + 1] = Math.min(
        xMax,
        Math.max(xMin, Math.min(initCenters[k] + maxShift, Math.max(initCenters[k] - maxShift, c[base + 1])))
      );
      c[base + 2] = Math.min(xSpan * 0.35, Math.max(dxAvg * 1.1, c[base + 2]));
      if (paramsPerPeak === 4) {
        c[base + 3] = Math.min(1, Math.max(0, c[base + 3]));
      }
    }
    return c;
  };

  // Subsample stride if spectrum is huge (> 1200 pts) to keep browser interactive < 25ms
  const stride = n > 1200 ? Math.ceil(n / 900) : 1;
  const fitIndices: number[] = [];
  for (let i = 0; i < n; i += stride) fitIndices.push(i);
  const m = fitIndices.length;

  const evalResiduals = (p: number[]): { residuals: Float64Array; sse: number } => {
    const res = new Float64Array(m);
    let sse = 0;
    for (let ii = 0; ii < m; ii++) {
      const idx = fitIndices[ii];
      const xv = x[idx];
      let pred = 0;
      for (let k = 0; k < K; k++) {
        const base = k * paramsPerPeak;
        const eta = paramsPerPeak === 4 ? p[base + 3] : 0;
        pred += evaluateSinglePeak(xv, p[base], p[base + 1], p[base + 2], eta, options.shape);
      }
      const r = ySignal[idx] - pred;
      res[ii] = r;
      sse += r * r;
    }
    return { residuals: res, sse };
  };

  let { residuals: fitRes, sse } = evalResiduals(params);
  let damping = 1e-2;
  const maxIter = 60;

  for (let iter = 0; iter < maxIter; iter++) {
    const JtJ: number[][] = Array.from({ length: totalParams }, () =>
      new Array<number>(totalParams).fill(0)
    );
    const Jtr = new Array<number>(totalParams).fill(0);

    const Jcols: Float64Array[] = new Array(totalParams);
    for (let j = 0; j < totalParams; j++) {
      const col = new Float64Array(m);
      const k = Math.floor(j / paramsPerPeak);
      const local = j % paramsPerPeak;
      const base = k * paramsPerPeak;
      const eps =
        local === 0
          ? Math.max(1e-5, Math.abs(params[j]) * 1e-4)
          : local === 3
            ? 1e-4
            : Math.max(1e-5, Math.abs(params[j]) * 1e-4);

      const amp = params[base];
      const cen = params[base + 1];
      const fwhm = params[base + 2];
      const eta = paramsPerPeak === 4 ? params[base + 3] : 0;

      const amp2 = local === 0 ? amp + eps : amp;
      const cen2 = local === 1 ? cen + eps : cen;
      const fwhm2 = local === 2 ? fwhm + eps : fwhm;
      const eta2 = local === 3 ? eta + eps : eta;

      for (let ii = 0; ii < m; ii++) {
        const xv = x[fitIndices[ii]];
        const v0 = evaluateSinglePeak(xv, amp, cen, fwhm, eta, options.shape);
        const v1 = evaluateSinglePeak(xv, amp2, cen2, fwhm2, eta2, options.shape);
        col[ii] = (v1 - v0) / eps;
      }
      Jcols[j] = col;
    }

    for (let r = 0; r < totalParams; r++) {
      let jr = 0;
      const colR = Jcols[r];
      for (let ii = 0; ii < m; ii++) jr += colR[ii] * fitRes[ii];
      Jtr[r] = jr;

      for (let c = r; c < totalParams; c++) {
        let s = 0;
        const colC = Jcols[c];
        for (let ii = 0; ii < m; ii++) s += colR[ii] * colC[ii];
        JtJ[r][c] = s;
        JtJ[c][r] = s;
      }
    }

    let accepted = false;
    for (let trial = 0; trial < 6; trial++) {
      const A = JtJ.map((row, i) => {
        const copy = [...row];
        copy[i] += damping * (Math.abs(copy[i]) + 1e-6);
        return copy;
      });
      const step = solveLinearSystem(A, Jtr);
      const nextParams = clampParams(params.map((v, i) => v + step[i]));
      const nextEval = evalResiduals(nextParams);

      if (nextEval.sse < sse) {
        const relImprove = (sse - nextEval.sse) / Math.max(1e-12, sse);
        params = nextParams;
        fitRes = nextEval.residuals;
        sse = nextEval.sse;
        damping = Math.max(1e-7, damping * 0.35);
        accepted = true;
        if (relImprove < 1e-8) iter = maxIter; // tightly converged
        break;
      } else {
        damping = Math.min(1e6, damping * 5);
      }
    }
    if (!accepted) break;
  }

  // Reconstruct full-resolution component curves & total fitted curve
  const fittedSignal = new Array<number>(n).fill(0);
  const wavelength = options.wavelengthNm ?? 0.15406;
  const scherrerK = options.scherrerK ?? 0.89;
  const lang = options.lang ?? 'zh';

  interface RawFittedItem {
    peak: Omit<DetectedPeak, 'id' | 'areaPercent' | 'r2Local'>;
    componentCurve: number[];
  }

  const rawItems: RawFittedItem[] = [];

  for (let k = 0; k < K; k++) {
    const base = k * paramsPerPeak;
    const amp = params[base];
    const center = params[base + 1];
    const fwhm = params[base + 2];
    const eta = paramsPerPeak === 4 ? params[base + 3] : options.shape === 'lorentzian' ? 1 : 0;

    const comp = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const v = evaluateSinglePeak(x[i], amp, center, fwhm, eta, options.shape);
      comp[i] = v + baseline[i];
      fittedSignal[i] += v;
    }

    const nearestIdx = findNearestIndex(x, center);
    const baseAtPeak = baseline[nearestIdx];

    let crystalliteSizeNm: number | undefined;
    let dSpacingAngstrom: number | undefined;
    let annotation: string | undefined;

    if (options.mode === 'xrd' && center > 2 && center < 170) {
      const thetaRad = (center * 0.5 * Math.PI) / 180;
      const betaRad = (fwhm * Math.PI) / 180;
      const sinT = Math.sin(thetaRad);
      const cosT = Math.cos(thetaRad);
      if (sinT > 1e-6) dSpacingAngstrom = (wavelength * 10) / (2 * sinT);
      if (betaRad > 1e-6 && cosT > 1e-6) crystalliteSizeNm = (scherrerK * wavelength) / (betaRad * cosT);
      annotation = matchXrdReference(center, lang);
    } else if (options.mode === 'ftir') {
      annotation = matchFtirGroup(center, lang);
    }

    rawItems.push({
      peak: {
        center,
        amplitude: amp,
        height: baseAtPeak + amp,
        baselineAtPeak: baseAtPeak,
        fwhm,
        area: singlePeakArea(amp, fwhm, eta, options.shape),
        eta,
        shape: options.shape,
        isManual: Boolean(candidates[k].isManual),
        crystalliteSizeNm,
        dSpacingAngstrom,
        annotation,
      },
      componentCurve: comp,
    });
  }

  // Keep peaks & component curves strictly ordered by ascending center
  rawItems.sort((a, b) => a.peak.center - b.peak.center);

  const fittedCurve = fittedSignal.map((v, i) => v + baseline[i]);
  const stats = computeResidualStats(yRaw, fittedCurve);

  const totalPeakArea = rawItems.reduce((acc, item) => acc + item.peak.area, 0);
  const peaks: DetectedPeak[] = rawItems.map((item, idx) => ({
    ...item.peak,
    id: idx + 1,
    areaPercent: totalPeakArea > 1e-12 ? (item.peak.area / totalPeakArea) * 100 : 0,
    r2Local: computeLocalR2(x, yRaw, fittedCurve, item.peak.center, item.peak.fwhm),
  }));
  const componentCurves = rawItems.map((item) => item.componentCurve);

  // XRD Crystallinity Index (%) = Sum(crystalline peak areas) / Total positive area above straight floor
  let crystallinityPercent: number | undefined;
  if (options.mode === 'xrd' && peaks.length > 0) {
    let minY = Infinity;
    for (const v of yRaw) if (v < minY) minY = v;
    const shifted = yRaw.map((v) => Math.max(0, v - minY));
    const totalArea = trapezoidArea(x, shifted);
    const crystallineArea = peaks.reduce((acc, p) => acc + p.area, 0);
    if (totalArea > 1e-9) {
      crystallinityPercent = Math.min(99.5, Math.max(0, (crystallineArea / totalArea) * 100));
    }
  }

  return {
    peaks,
    fittedCurve,
    residuals: stats.residuals,
    componentCurves,
    baselineCurve: [...baseline],
    r2: stats.r2,
    rmse: stats.rmse,
    residualStd: stats.residualStd,
    maxAbsResidual: stats.maxAbsResidual,
    crystallinityPercent,
  };
}
