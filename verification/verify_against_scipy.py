"""
Cross-validation harness comparing OpenLabPlot's browser TypeScript numerical engine
against Python SciPy (scipy.signal, scipy.sparse.linalg, scipy.optimize, scipy.integrate, scipy.stats).

Run: python verification/verify_against_scipy.py
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import sparse
from scipy.integrate import trapezoid
from scipy.optimize import curve_fit
from scipy.signal import savgol_filter
from scipy.sparse.linalg import spsolve
from scipy.stats import linregress

ROOT = Path(__file__).resolve().parent.parent


def py_asls(y, lam=1e5, p=0.01, niter=10):
    L = len(y)
    D = sparse.diags([1.0, -2.0, 1.0], [0, 1, 2], shape=(L - 2, L), format="csc")
    DTD = lam * (D.T @ D)
    w = np.ones(L)
    for _ in range(niter):
        W = sparse.diags(w, 0, format="csc")
        z = spsolve(W + DTD, w * y)
        w = p * (y > z) + (1.0 - p) * (y <= z)
    return z


def py_gauss(x, amp, cen, fwhm):
    return amp * np.exp(-4.0 * np.log(2.0) * ((x - cen) ** 2) / (fwhm ** 2))


def main():
    # Prepare deterministic benchmark signals
    x = np.linspace(10.0, 50.0, 401)
    rng = np.random.default_rng(2026)
    true_base = 120.0 + 180.0 * np.exp(-((x - 20.0) ** 2) / 40.0)
    y_clean = (
        true_base
        + py_gauss(x, 2400.0, 21.50, 0.85)
        + py_gauss(x, 1100.0, 24.10, 0.95)
    )
    y_noisy = y_clean + rng.normal(0, 18.0, size=x.shape)

    # Tensile benchmark
    eps = np.linspace(0.0, 20.0, 201)
    sigma = np.where(eps <= 2.0, 24.0 * eps, 48.0 + 6.0 * np.sin((eps - 2.0) / 18.0 * np.pi))

    payload = {
        "x": x.tolist(),
        "y_noisy": y_noisy.tolist(),
        "eps": eps.tolist(),
        "sigma": sigma.tolist(),
    }

    # Execute OpenLabPlot TypeScript math via tsx/vite-node fallback using vitest/node?
    # Use a tiny esbuild-bundled inline runner via vite's installed esbuild!
    runner_js = r"""
import { createServer } from 'vite';
import fs from 'fs';

const data = JSON.parse(fs.readFileSync(0, 'utf8'));
const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});
try {
  const { savitzkyGolay, aslsBaseline, trapezoidArea, linearRegression } =
    await server.ssrLoadModule('/src/math/signal.ts');
  const { fitMultiPeaks } = await server.ssrLoadModule('/src/math/peaks.ts');
  const { analyzeTensile } = await server.ssrLoadModule('/src/math/mechanics.ts');

  const sg = savitzkyGolay(data.y_noisy, 11, 3);
  const base = aslsBaseline(sg, 1e5, 0.01, 10);
  const area = trapezoidArea(data.x, sg);
  const reg = linearRegression(data.eps.slice(0, 21), data.sigma.slice(0, 21));
  const fit = fitMultiPeaks(data.x, sg, base, {
    shape: 'gaussian',
    sensitivity: 0.08,
    maxPeaks: 4,
    mode: 'xrd',
  });
  const tensile = analyzeTensile(data.eps, data.sigma);

  process.stdout.write(JSON.stringify({ sg, base, area, reg, peaks: fit.peaks, r2: fit.r2, tensile }));
} finally {
  await server.close();
}
"""
    tmp_script = ROOT / "verification" / "_ts_runner.mjs"
    tmp_script.write_text(runner_js, encoding="utf-8")

    try:
        proc = subprocess.run(
            ["node", str(tmp_script)],
            input=json.dumps(payload),
            text=True,
            capture_output=True,
            cwd=str(ROOT),
            check=True,
        )
        ts_res = json.loads(proc.stdout)
    finally:
        tmp_script.unlink(missing_ok=True)

    # Compute Python SciPy reference values
    py_sg = savgol_filter(y_noisy, window_length=11, polyorder=3, mode="interp")
    py_base = py_asls(py_sg, lam=1e5, p=0.01, niter=10)
    py_area = float(trapezoid(py_sg, x))
    py_reg = linregress(eps[:21], sigma[:21])
    popt, _ = curve_fit(
        lambda xv, a1, c1, w1, a2, c2, w2: py_gauss(xv, a1, c1, w1) + py_gauss(xv, a2, c2, w2),
        x,
        py_sg - py_base,
        p0=[2400.0, 21.5, 0.85, 1100.0, 24.1, 0.95],
    )
    py_toughness = float(trapezoid(sigma, eps / 100.0))

    # Max absolute/relative errors
    sg_max_err = float(np.max(np.abs(np.array(ts_res["sg"]) - py_sg)))
    base_max_err = float(np.max(np.abs(np.array(ts_res["base"]) - py_base)))
    area_rel_err = abs(ts_res["area"] - py_area) / abs(py_area)
    slope_rel_err = abs(ts_res["reg"]["slope"] - py_reg.slope) / abs(py_reg.slope)

    ts_p1 = ts_res["peaks"][0]
    ts_p2 = ts_res["peaks"][1]
    cen1_err = abs(ts_p1["center"] - popt[1])
    fwhm1_err = abs(ts_p1["fwhm"] - popt[2])
    cen2_err = abs(ts_p2["center"] - popt[4])
    tough_rel_err = abs(ts_res["tensile"]["toughnessMJm3"] - py_toughness) / py_toughness

    checks = [
        ("Savitzky-Golay (win=11, ord=3)", f"max |Δ| = {sg_max_err:.3e}", sg_max_err < 1e-9),
        ("AsLS Baseline (λ=1e5, p=0.01)", f"max |Δ| = {base_max_err:.3e}", base_max_err < 1e-7),
        ("Trapezoid Area Integration", f"rel Δ = {area_rel_err:.3e}", area_rel_err < 1e-12),
        ("OLS Linear Regression Slope", f"rel Δ = {slope_rel_err:.3e}", slope_rel_err < 1e-12),
        ("Multi-Peak LM Fit Center #1", f"|Δ 2θ| = {cen1_err:.5f}°", cen1_err < 1e-3),
        ("Multi-Peak LM Fit FWHM #1", f"|Δ FWHM| = {fwhm1_err:.5f}°", fwhm1_err < 5e-3),
        ("Multi-Peak LM Fit Center #2", f"|Δ 2θ| = {cen2_err:.5f}°", cen2_err < 1e-3),
        ("Tensile Toughness (MJ/m³)", f"rel Δ = {tough_rel_err:.3e}", tough_rel_err < 1e-10),
    ]

    print("=" * 72)
    print("OpenLabPlot TypeScript Kernel vs Python SciPy Numerical Accuracy Audit")
    print("=" * 72)
    all_pass = True
    for name, metric, ok in checks:
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] {name:<36} | {metric}")
        if not ok:
            all_pass = False
    print("=" * 72)

    if not all_pass:
        sys.exit(1)
    print("ALL 8 SCIPY CROSS-VALIDATION CHECKS PASSED!")


if __name__ == "__main__":
    main()
