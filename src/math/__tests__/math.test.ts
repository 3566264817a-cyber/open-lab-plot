import { describe, expect, it } from 'vitest';
import { aslsBaseline, linearRegression, savitzkyGolay, trapezoidArea } from '../signal';
import { fitMultiPeaks, findPeaks } from '../peaks';
import { analyzeTensile } from '../mechanics';
import { analyzeDsc } from '../thermal';
import { parseLabFile } from '../../data/parsers';
import { BUILTIN_SAMPLES } from '../../data/samples';

describe('OpenLabPlot Numerical Kernel', () => {
  it('computes exact trapezoidal integration', () => {
    const x = [0, 1, 2, 3, 4];
    const y = [0, 1, 4, 9, 16]; // exact integral of x^2 on [0,4] via trapezoid = 22.0
    expect(trapezoidArea(x, y)).toBeCloseTo(22.0, 10);
  });

  it('computes exact OLS linear regression', () => {
    const x = [0, 1, 2, 3, 4, 5];
    const y = x.map((v) => 3.5 * v + 1.2);
    const reg = linearRegression(x, y);
    expect(reg.slope).toBeCloseTo(3.5, 10);
    expect(reg.intercept).toBeCloseTo(1.2, 10);
    expect(reg.r2).toBeCloseTo(1.0, 10);
  });

  it('preserves cubic polynomial exactly under Savitzky-Golay (order=3)', () => {
    const x = Array.from({ length: 41 }, (_, i) => i * 0.25);
    const y = x.map((v) => 0.2 * v ** 3 - 1.5 * v ** 2 + 4 * v + 10);
    const sm = savitzkyGolay(y, 11, 3);
    for (let i = 0; i < y.length; i++) {
      expect(sm[i]).toBeCloseTo(y[i], 6);
    }
  });

  it('estimates smooth AsLS baseline under sharp Gaussian peaks', () => {
    const x = Array.from({ length: 201 }, (_, i) => 10 + i * 0.2);
    const trueBase = x.map((v) => 100 + 2.0 * (v - 10));
    const peak = x.map((v) => 800 * Math.exp(-((v - 25) ** 2) / 0.8));
    const y = trueBase.map((b, i) => b + peak[i]);
    const est = aslsBaseline(y, 1e6, 0.005, 12);
    // Baseline away from peak and under peak should stay close to true linear background
    expect(Math.abs(est[10] - trueBase[10])).toBeLessThan(3);
    expect(Math.abs(est[75] - trueBase[75])).toBeLessThan(8);
  });

  it('fits multi-peak XRD sample with R^2 > 0.99 and recovers true HDPE (110)/(200) peaks', () => {
    const xrd = BUILTIN_SAMPLES.find((s) => s.id === 'xrd-hdpe')!.series[0];
    const sm = savitzkyGolay(xrd.y, 9, 3);
    const base = aslsBaseline(sm, 1e5, 0.01, 10);
    const fit = fitMultiPeaks(xrd.x, sm, base, {
      shape: 'pseudo_voigt',
      sensitivity: 0.07,
      maxPeaks: 5,
      mode: 'xrd',
      wavelengthNm: 0.15406,
      scherrerK: 0.89,
      lang: 'zh',
    });

    expect(fit.peaks.length).toBeGreaterThanOrEqual(4);
    expect(fit.r2).toBeGreaterThan(0.99);
    // Main HDPE (110) peak near 21.52 deg
    const p21 = fit.peaks.find((p) => Math.abs(p.center - 21.52) < 0.15);
    expect(p21).toBeDefined();
    expect(p21!.crystalliteSizeNm).toBeGreaterThan(6);
    expect(p21!.crystalliteSizeNm).toBeLessThan(20);
  });

  it('recovers tensile Young modulus (~2250 MPa), 0.2% yield, UTS & toughness', () => {
    const tensile = BUILTIN_SAMPLES.find((s) => s.id === 'tensile-pla')!.series[0];
    const m = analyzeTensile(tensile.x, tensile.y)!;
    expect(m).not.toBeNull();
    expect(m.youngsModulusMPa).toBeGreaterThan(2150);
    expect(m.youngsModulusMPa).toBeLessThan(2350);
    expect(m.elasticFitR2).toBeGreaterThan(0.995);
    expect(m.yieldStrengthMPa).not.toBeNull();
    expect(m.utsMPa).toBeGreaterThan(50);
    expect(m.toughnessMJm3).toBeGreaterThan(10);
  });

  it('detects PET DSC Tg (~78°C), Tc (~132°C), and Tm (~249.5°C)', () => {
    const dsc = BUILTIN_SAMPLES.find((s) => s.id === 'dsc-pet')!.series[0];
    const m = analyzeDsc(dsc.x, dsc.y, { endoUp: true })!;
    expect(m).not.toBeNull();
    expect(m.tgC).not.toBeNull();
    expect(Math.abs(m.tgC! - 78.2)).toBeLessThan(4.0);
    expect(m.tcC).not.toBeNull();
    expect(Math.abs(m.tcC! - 132.4)).toBeLessThan(2.5);
    expect(m.tmC).not.toBeNull();
    expect(Math.abs(m.tmC! - 249.5)).toBeLessThan(2.0);
  });

  it('parses CSV & JCAMP-DX files cleanly and auto-detects experiment mode', () => {
    const csv = `# XRD Export\n2theta,Intensity\n10.0,120\n15.0,140\n21.5,3500\n25.0,220\n`;
    const res = parseLabFile(csv, 'sample_xrd.csv');
    expect(res.suggestedMode).toBe('xrd');
    expect(res.series.length).toBe(1);
    expect(res.series[0].x.length).toBe(4);

    const jdx = `##TITLE=Test FTIR\n##XFACTOR=1\n##YFACTOR=1\n##XYPOINTS=(XY..XY)\n4000,95 3000,72 1750,24 1100,35 500,90\n##END=\n`;
    const resJdx = parseLabFile(jdx, 'poly.jdx');
    expect(resJdx.suggestedMode).toBe('ftir');
    expect(resJdx.series[0].x.length).toBe(5);
  });

  it('finds distinct peaks accurately with prominence filter', () => {
    const x = Array.from({ length: 200 }, (_, i) => i * 0.5);
    const y = x.map(
      (v) =>
        100 * Math.exp(-((v - 30) ** 2) / 12) +
        60 * Math.exp(-((v - 70) ** 2) / 18) +
        2 * Math.sin(v)
    );
    const peaks = findPeaks(x, y, { minProminenceRatio: 0.1, maxPeaks: 5 });
    expect(peaks.length).toBe(2);
    expect(peaks[0].x).toBeCloseTo(30, 0);
    expect(peaks[1].x).toBeCloseTo(70, 0);
  });
});
