"""
Cross-validation harness comparing OpenLabPlot v2.0 browser TypeScript numerical engine
against Python SciPy (scipy.signal, scipy.sparse.linalg, scipy.optimize, scipy.integrate, scipy.stats).

Run: python verification/verify_against_scipy.py
"""
import json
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


def py_local_r2(x, y_raw, y_fit, center, fwhm):
    mask = np.abs(x - center) <= max(fwhm * 2.0, 1e-6)
    y_loc = y_raw[mask]
    f_loc = y_fit[mask]
    ss_tot = float(np.sum((y_loc - np.mean(y_loc)) ** 2))
    ss_res = float(np.sum((y_loc - f_loc) ** 2))
    return 1.0 if ss_tot < 1e-15 else max(0.0, 1.0 - ss_res / ss_tot)


def main():
    # 1. Standard 2-peak noisy XRD benchmark
    x = np.linspace(10.0, 50.0, 401)
    rng = np.random.default_rng(2026)
    true_base = 120.0 + 180.0 * np.exp(-((x - 20.0) ** 2) / 40.0)
    y_clean = (
        true_base
        + py_gauss(x, 2400.0, 21.50, 0.85)
        + py_gauss(x, 1100.0, 24.10, 0.95)
    )
    y_noisy = y_clean + rng.normal(0, 18.0, size=x.shape)

    # 2. v2.0 Shoulder peak benchmark (hidden shoulder at 22.35 on flank of 21.50)
    base_shoulder = np.full_like(x, 100.0)
    y_shoulder = (
        base_shoulder
        + py_gauss(x, 2500.0, 21.50, 0.90)
        + py_gauss(x, 780.0, 22.35, 0.85)
        + py_gauss(x, 1150.0, 24.80, 0.92)
    )

    # 3. Tensile benchmark
    eps = np.linspace(0.0, 20.0, 201)
    sigma = np.where(eps <= 2.0, 24.0 * eps, 48.0 + 6.0 * np.sin((eps - 2.0) / 18.0 * np.pi))

    payload = {
        "x": x.tolist(),
        "y_noisy": y_noisy.tolist(),
        "base_shoulder": base_shoulder.tolist(),
        "y_shoulder": y_shoulder.tolist(),
        "eps": eps.tolist(),
        "sigma": sigma.tolist(),
    }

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
  const fitShoulder = fitMultiPeaks(data.x, data.y_shoulder, data.base_shoulder, {
    shape: 'gaussian',
    sensitivity: 0.08,
    maxPeaks: 4,
    mode: 'xrd',
    manualPeakCenters: [22.35],
  });
  const tensile = analyzeTensile(data.eps, data.sigma);

  process.stdout.write(JSON.stringify({
    sg,
    base,
    area,
    reg,
    fit,
    fitShoulder,
    tensile,
  }));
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
    py_fitted = py_base + py_gauss(x, *popt[:3]) + py_gauss(x, *popt[3:])
    py_residuals = py_sg - py_fitted
    py_res_std = float(np.std(py_residuals))

    popt_sh, _ = curve_fit(
        lambda xv, a1, c1, w1, a2, c2, w2, a3, c3, w3: (
            py_gauss(xv, a1, c1, w1) + py_gauss(xv, a2, c2, w2) + py_gauss(xv, a3, c3, w3)
        ),
        x,
        y_shoulder - base_shoulder,
        p0=[2500.0, 21.5, 0.9, 780.0, 22.35, 0.85, 1150.0, 24.8, 0.92],
    )

    py_toughness = float(trapezoid(sigma, eps / 100.0))

    # Original 8 accuracy checks
    sg_max_err = float(np.max(np.abs(np.array(ts_res["sg"]) - py_sg)))
    base_max_err = float(np.max(np.abs(np.array(ts_res["base"]) - py_base)))
    area_rel_err = abs(ts_res["area"] - py_area) / abs(py_area)
    slope_rel_err = abs(ts_res["reg"]["slope"] - py_reg.slope) / abs(py_reg.slope)

    ts_fit = ts_res["fit"]
    ts_p1 = ts_fit["peaks"][0]
    ts_p2 = ts_fit["peaks"][1]
    cen1_err = abs(ts_p1["center"] - popt[1])
    fwhm1_err = abs(ts_p1["fwhm"] - popt[2])
    cen2_err = abs(ts_p2["center"] - popt[4])
    tough_rel_err = abs(ts_res["tensile"]["toughnessMJm3"] - py_toughness) / py_toughness

    # New v2.0 SciPy accuracy checks
    ts_residuals = np.array(ts_fit["residuals"])
    ts_fitted = np.array(ts_fit["fittedCurve"])
    ts_sg_arr = np.array(ts_res["sg"])
    res_identity_err = float(np.max(np.abs(ts_residuals - (ts_sg_arr - ts_fitted))))
    res_std_err = abs(ts_fit["residualStd"] - py_res_std)

    # Check local R^2 exactness vs NumPy formula
    py_r2_loc_1 = py_local_r2(x, ts_sg_arr, ts_fitted, ts_p1["center"], ts_p1["fwhm"])
    r2_loc_err = abs(ts_p1["r2Local"] - py_r2_loc_1)

    # Check manual shoulder peak deconvolution vs SciPy 3-peak curve_fit
    ts_sh_peaks = ts_res["fitShoulder"]["peaks"]
    manual_sh = [p for p in ts_sh_peaks if p.get("isManual")]
    sh_cen_err = abs(manual_sh[0]["center"] - popt_sh[4]) if manual_sh else 999.0
    sh_fwhm_err = abs(manual_sh[0]["fwhm"] - popt_sh[5]) if manual_sh else 999.0

    # Check analytical area vs scipy.integrate.trapezoid + areaPercent sum == 100
    py_p1_trapz = float(trapezoid(py_gauss(x, ts_p1["amplitude"], ts_p1["center"], ts_p1["fwhm"]), x))
    area_analytic_rel_err = abs(ts_p1["area"] - py_p1_trapz) / py_p1_trapz
    area_pct_sum_err = abs(sum(p["areaPercent"] for p in ts_sh_peaks) - 100.0)

    checks = [
        ("Savitzky-Golay (win=11, ord=3)", f"max |Δ| = {sg_max_err:.3e}", sg_max_err < 1e-9),
        ("AsLS Baseline (λ=1e5, p=0.01)", f"max |Δ| = {base_max_err:.3e}", base_max_err < 1e-7),
        ("Trapezoid Area Integration", f"rel Δ = {area_rel_err:.3e}", area_rel_err < 1e-12),
        ("OLS Linear Regression Slope", f"rel Δ = {slope_rel_err:.3e}", slope_rel_err < 1e-12),
        ("Multi-Peak LM Fit Center #1", f"|Δ 2θ| = {cen1_err:.5f}°", cen1_err < 1e-3),
        ("Multi-Peak LM Fit FWHM #1", f"|Δ FWHM| = {fwhm1_err:.5f}°", fwhm1_err < 5e-3),
        ("Multi-Peak LM Fit Center #2", f"|Δ 2θ| = {cen2_err:.5f}°", cen2_err < 1e-3),
        ("Tensile Toughness (MJ/m³)", f"rel Δ = {tough_rel_err:.3e}", tough_rel_err < 1e-10),
        ("v2 Residual Identity & σ vs SciPy", f"id={res_identity_err:.2e}, Δσ={res_std_err:.4f}", res_identity_err < 1e-11 and res_std_err < 0.25),
        ("v2 Manual Shoulder Peak vs SciPy", f"|Δc|={sh_cen_err:.5f}°, |Δw|={sh_fwhm_err:.5f}°", len(ts_sh_peaks) == 3 and sh_cen_err < 0.01 and sh_fwhm_err < 0.02),
        ("v2 Per-Peak Local R² vs NumPy", f"|Δ R²_loc| = {r2_loc_err:.3e}", r2_loc_err < 1e-12),
        ("v2 Peak Area & Area% Sum == 100%", f"rel={area_analytic_rel_err:.2e}, Σ%Δ={area_pct_sum_err:.2e}", area_analytic_rel_err < 1e-3 and area_pct_sum_err < 1e-9),
    ]

    print("=" * 78)
    print("OpenLabPlot v2.0 TypeScript Kernel vs Python SciPy Numerical Accuracy Audit")
    print("=" * 78)
    all_pass = True
    for name, metric, ok in checks:
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] {name:<36} | {metric}")
        if not ok:
            all_pass = False
    print("=" * 78)

    if not all_pass:
        sys.exit(1)
    print(f"ALL {len(checks)} SCIPY CROSS-VALIDATION CHECKS PASSED!")


if __name__ == "__main__":
    main()
