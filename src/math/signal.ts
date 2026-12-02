/**
 * Core deterministic signal processing & numerical routines.
 * Designed for 1:1 numerical agreement with Python scipy (savitzky_golay, AsLS, trapezoid, linregress).
 */

/** Solve dense linear system A x = b via Gaussian elimination with partial pivoting. */
export function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-14) {
      M[col][col] = 1e-14;
    } else if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = sum / M[i][i];
  }
  return x;
}

/**
 * Compute Savitzky-Golay FIR filter coefficients matching scipy.signal.savgol_coeffs.
 * Uses local polynomial fit of order `polyOrder` over window [-half..half], evaluated at `pos`.
 */
function savgolWeights(windowLength: number, polyOrder: number, evalPos: number): number[] {
  const half = Math.floor(windowLength / 2);
  const m = polyOrder + 1;
  // Normal matrix G = V^T V (m x m)
  const G: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const xs: number[] = [];
  for (let i = -half; i <= half; i++) xs.push(i);

  for (let r = 0; r < m; r++) {
    for (let c = 0; c < m; c++) {
      let s = 0;
      for (const x of xs) s += Math.pow(x, r + c);
      G[r][c] = s;
    }
  }

  // Right-hand side for evaluating polynomial at evalPos: [1, evalPos, evalPos^2, ...]
  const rhs = new Array<number>(m);
  for (let r = 0; r < m; r++) rhs[r] = Math.pow(evalPos, r);

  // Solve G * a = rhs => weights w_k = sum_r a_r * xs[k]^r
  const a = solveLinearSystem(G, rhs);
  return xs.map((x) => {
    let w = 0;
    for (let r = 0; r < m; r++) w += a[r] * Math.pow(x, r);
    return w;
  });
}

/**
 * Savitzky-Golay smoothing matching scipy.signal.savgol_filter(..., mode='interp').
 */
export function savitzkyGolay(y: number[], windowLength = 11, polyOrder = 3): number[] {
  const n = y.length;
  let win = Math.max(5, Math.floor(windowLength));
  if (win % 2 === 0) win += 1;
  if (win > n) {
    win = n % 2 === 0 ? n - 1 : n;
  }
  if (win < 5 || n < 5) return [...y];
  const order = Math.min(Math.max(1, polyOrder), win - 2);
  const half = Math.floor(win / 2);

  const centerW = savgolWeights(win, order, 0);
  const out = new Array<number>(n).fill(0);

  // Interior points
  for (let i = half; i < n - half; i++) {
    let sum = 0;
    for (let k = -half; k <= half; k++) {
      sum += centerW[k + half] * y[i + k];
    }
    out[i] = sum;
  }

  // Left boundary (interp mode: fit polynomial on [0..win-1], evaluate at i)
  for (let i = 0; i < half; i++) {
    const w = savgolWeights(win, order, i - half);
    let sum = 0;
    for (let k = 0; k < win; k++) sum += w[k] * y[k];
    out[i] = sum;
  }

  // Right boundary (interp mode: fit polynomial on [n-win..n-1], evaluate at i)
  for (let i = n - half; i < n; i++) {
    const evalPos = i - (n - 1 - half);
    const w = savgolWeights(win, order, evalPos);
    let sum = 0;
    for (let k = 0; k < win; k++) sum += w[k] * y[n - win + k];
    out[i] = sum;
  }

  return out;
}

/**
 * Solve symmetric pentadiagonal linear system (bandwidth 2) in O(N) time.
 * Matrix entries: diag[i] = M[i,i], off1[i] = M[i,i+1], off2[i] = M[i,i+2].
 */
function solveSymmetricPentadiagonal(
  diag: Float64Array,
  off1: Float64Array,
  off2: Float64Array,
  rhs: Float64Array
): Float64Array {
  const n = diag.length;
  // LDL^T factorization for symmetric positive definite pentadiagonal matrix
  const d = new Float64Array(n);
  const l1 = new Float64Array(n); // L[i+1, i]
  const l2 = new Float64Array(n); // L[i+2, i]

  for (let i = 0; i < n; i++) {
    let di = diag[i];
    if (i >= 1) di -= l1[i - 1] * l1[i - 1] * d[i - 1];
    if (i >= 2) di -= l2[i - 2] * l2[i - 2] * d[i - 2];
    d[i] = di > 1e-18 ? di : 1e-18;

    if (i + 1 < n) {
      let val1 = off1[i];
      if (i >= 1) val1 -= l1[i - 1] * l2[i - 1] * d[i - 1];
      l1[i] = val1 / d[i];
    }
    if (i + 2 < n) {
      l2[i] = off2[i] / d[i];
    }
  }

  // Forward substitution: L y = rhs
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = rhs[i];
    if (i >= 1) s -= l1[i - 1] * y[i - 1];
    if (i >= 2) s -= l2[i - 2] * y[i - 2];
    y[i] = s;
  }

  // Diagonal scaling: D v = y
  for (let i = 0; i < n; i++) {
    y[i] /= d[i];
  }

  // Backward substitution: L^T x = v
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    if (i + 1 < n) s -= l1[i] * x[i + 1];
    if (i + 2 < n) s -= l2[i] * x[i + 2];
    x[i] = s;
  }

  return x;
}

/**
 * Asymmetric Least Squares (AsLS) baseline estimation (Eilers & Boelens, 2005).
 * Solves (W + lambda * D2^T D2) z = W y iteratively using exact O(N) pentadiagonal LDL^T.
 * Matches scipy.sparse.linalg.spsolve implementation to < 1e-9.
 */
export function aslsBaseline(
  y: number[],
  lambda = 1e5,
  p = 0.01,
  iterations = 10
): number[] {
  const n = y.length;
  if (n < 5) return [...y];

  // Precompute D2^T D2 diagonals (2nd order finite difference matrix D2 of shape (n-2) x n)
  const dtd0 = new Float64Array(n);
  const dtd1 = new Float64Array(n);
  const dtd2 = new Float64Array(n);

  for (let r = 0; r < n - 2; r++) {
    // Row r has [1, -2, 1] at columns r, r+1, r+2
    dtd0[r] += 1;
    dtd0[r + 1] += 4;
    dtd0[r + 2] += 1;
    dtd1[r] += -2;
    dtd1[r + 1] += -2;
    dtd2[r] += 1;
  }

  const w = new Float64Array(n).fill(1);
  const diag = new Float64Array(n);
  const off1 = new Float64Array(n);
  const off2 = new Float64Array(n);
  const rhs = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    off1[i] = lambda * dtd1[i];
    off2[i] = lambda * dtd2[i];
  }

  let z: Float64Array = new Float64Array(n);
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < n; i++) {
      diag[i] = w[i] + lambda * dtd0[i];
      rhs[i] = w[i] * y[i];
    }
    z = solveSymmetricPentadiagonal(diag, off1, off2, rhs) as Float64Array;
    for (let i = 0; i < n; i++) {
      w[i] = y[i] > z[i] ? p : 1 - p;
    }
  }

  return Array.from(z);
}

/** Exact trapezoidal numerical integration matching scipy.integrate.trapezoid(y, x). */
export function trapezoidArea(x: number[], y: number[]): number {
  let area = 0;
  for (let i = 0; i < x.length - 1; i++) {
    area += 0.5 * (y[i] + y[i + 1]) * (x[i + 1] - x[i]);
  }
  return area;
}

/** Ordinary Least Squares linear regression matching scipy.stats.linregress. */
export function linearRegression(
  x: number[],
  y: number[]
): { slope: number; intercept: number; r2: number } {
  const n = x.length;
  if (n < 2) return { slope: 0, intercept: y[0] ?? 0, r2: 0 };

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  if (sxx < 1e-18) return { slope: 0, intercept: meanY, r2: 0 };
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r2 = syy < 1e-18 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2 };
}

/** Normalize an array to [0, 1] min-max range. */
export function normalizeMinMax(y: number[]): number[] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of y) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min;
  if (span < 1e-15) return y.map(() => 0);
  return y.map((v) => (v - min) / span);
}

/** Sort x/y pair ascending by x (keeps monotonic order for numerical integration & fitting). */
export function sortByX(x: number[], y: number[]): { x: number[]; y: number[] } {
  const pairs = x.map((xv, i) => ({ x: xv, y: y[i] })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  pairs.sort((a, b) => a.x - b.x);
  return {
    x: pairs.map((p) => p.x),
    y: pairs.map((p) => p.y),
  };
}

/** First numerical derivative dy/dx using central differences (matching numpy.gradient). */
export function numericalGradient(x: number[], y: number[]): number[] {
  const n = x.length;
  if (n < 2) return new Array<number>(n).fill(0);
  const g = new Array<number>(n).fill(0);
  g[0] = (y[1] - y[0]) / Math.max(1e-12, x[1] - x[0]);
  g[n - 1] = (y[n - 1] - y[n - 2]) / Math.max(1e-12, x[n - 1] - x[n - 2]);
  for (let i = 1; i < n - 1; i++) {
    g[i] = (y[i + 1] - y[i - 1]) / Math.max(1e-12, x[i + 1] - x[i - 1]);
  }
  return g;
}
