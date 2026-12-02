import { describe, expect, it } from 'vitest';
import { fitMultiPeaks, evaluateSinglePeak } from '../peaks';
import { aslsBaseline, savitzkyGolay } from '../signal';
import {
  deleteSeriesRow,
  insertSeriesRow,
  parseClipboardTable,
  seriesToTsv,
  updateSeriesCell,
} from '../../data/parsers';
import { buildMultiPanelLayout, computeAutoInsetBounds } from '../../data/panelLayout';
import {
  generateFitCurvesCsv,
  generateMultiSeriesCsv,
  generatePeakTableCsv,
  parseProjectFile,
  serializeProject,
} from '../../export/dataExport';
import { generatePythonScript } from '../../export/pythonExport';
import { BUILTIN_SAMPLES } from '../../data/samples';
import { JOURNAL_THEMES } from '../../styles/themes';
import { DataSeries, PlotConfig, ProcessingOptions } from '../../types';

function makeGaussianSpectrum(
  x: number[],
  peaks: Array<{ amp: number; center: number; fwhm: number }>,
  baselineOffset = 50
): { yRaw: number[]; baseline: number[] } {
  const baseline = x.map((xv) => baselineOffset + 0.5 * (xv - x[0]));
  const yRaw = x.map((xv, i) => {
    let s = baseline[i];
    for (const p of peaks) {
      s += evaluateSinglePeak(xv, p.amp, p.center, p.fwhm, 0, 'gaussian');
    }
    return s;
  });
  return { yRaw, baseline };
}

describe('OpenLabPlot v2.0 Peak Deconvolution, Manual Peaks & Residuals', () => {
  it('computes exact residuals (yRaw - fittedCurve), residualStd, and maxAbsResidual', () => {
    const x = Array.from({ length: 201 }, (_, i) => 15 + i * 0.1);
    const { yRaw, baseline } = makeGaussianSpectrum(x, [
      { amp: 1500, center: 21.5, fwhm: 0.8 },
      { amp: 900, center: 24.0, fwhm: 0.9 },
    ]);
    // Add deterministic small ripple so residuals are non-trivial
    const yWithRipple = yRaw.map((v, i) => v + Math.sin(i * 0.7) * 12);

    const fit = fitMultiPeaks(x, yWithRipple, baseline, {
      shape: 'gaussian',
      sensitivity: 0.08,
      maxPeaks: 5,
      mode: 'xrd',
    });

    expect(fit.residuals.length).toBe(x.length);
    for (let i = 0; i < x.length; i++) {
      expect(fit.residuals[i]).toBeCloseTo(yWithRipple[i] - fit.fittedCurve[i], 10);
    }

    const meanRes = fit.residuals.reduce((a, b) => a + b, 0) / fit.residuals.length;
    const expectedStd = Math.sqrt(
      fit.residuals.reduce((acc, r) => acc + (r - meanRes) ** 2, 0) / fit.residuals.length
    );
    const expectedMaxAbs = Math.max(...fit.residuals.map(Math.abs));

    expect(fit.residualStd).toBeCloseTo(expectedStd, 10);
    expect(fit.maxAbsResidual).toBeCloseTo(expectedMaxAbs, 10);
    expect(fit.residualStd).toBeLessThan(15);
  });

  it('computes per-peak areaPercent summing to 100% and accurate r2Local', () => {
    const x = Array.from({ length: 251 }, (_, i) => 15 + i * 0.1);
    const { yRaw, baseline } = makeGaussianSpectrum(x, [
      { amp: 2000, center: 21.5, fwhm: 0.8 },
      { amp: 1000, center: 24.5, fwhm: 0.8 },
      { amp: 500, center: 30.0, fwhm: 0.8 },
    ]);

    const fit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.06,
      maxPeaks: 5,
      mode: 'xrd',
    });

    expect(fit.peaks.length).toBe(3);
    const sumPct = fit.peaks.reduce((acc, p) => acc + p.areaPercent, 0);
    expect(sumPct).toBeCloseTo(100, 6);
    // Equal FWHM => area ratio should closely match 2000:1000:500 = 57.14% : 28.57% : 14.29%
    expect(fit.peaks[0].areaPercent).toBeCloseTo((2000 / 3500) * 100, 1);
    expect(fit.peaks[1].areaPercent).toBeCloseTo((1000 / 3500) * 100, 1);
    expect(fit.peaks[2].areaPercent).toBeCloseTo((500 / 3500) * 100, 1);
    for (const p of fit.peaks) {
      expect(p.r2Local).toBeGreaterThan(0.999);
      expect(p.r2Local).toBeLessThanOrEqual(1);
    }
  });

  it('resolves an overlapping shoulder peak via manualPeakCenters and improves global R^2', () => {
    const x = Array.from({ length: 251 }, (_, i) => 15 + i * 0.1);
    // Shoulder at 22.35 buried on the flank of a strong main peak at 21.50
    const { yRaw, baseline } = makeGaussianSpectrum(x, [
      { amp: 2600, center: 21.5, fwhm: 0.9 },
      { amp: 750, center: 22.35, fwhm: 0.85 },
      { amp: 1200, center: 25.2, fwhm: 0.9 },
    ]);

    const autoFit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.08,
      maxPeaks: 5,
      mode: 'xrd',
    });

    const manualFit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.08,
      maxPeaks: 5,
      mode: 'xrd',
      manualPeakCenters: [22.35],
    });

    expect(manualFit.peaks.length).toBeGreaterThan(autoFit.peaks.length);
    expect(manualFit.r2).toBeGreaterThan(autoFit.r2);
    expect(manualFit.r2).toBeGreaterThan(0.9995);

    const shoulder = manualFit.peaks.find((p) => p.isManual);
    expect(shoulder).toBeDefined();
    expect(Math.abs(shoulder!.center - 22.35)).toBeLessThan(0.05);
    expect(manualFit.peaks.some((p) => !p.isManual)).toBe(true);
  });

  it('supports manualOnly mode fitting exclusively user-specified centers', () => {
    const x = Array.from({ length: 201 }, (_, i) => 15 + i * 0.1);
    const { yRaw, baseline } = makeGaussianSpectrum(x, [
      { amp: 1500, center: 20.0, fwhm: 0.8 },
      { amp: 1200, center: 25.0, fwhm: 0.8 },
      { amp: 1000, center: 30.0, fwhm: 0.8 },
    ]);

    const fit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.05,
      maxPeaks: 6,
      mode: 'xrd',
      manualOnly: true,
      manualPeakCenters: [20.0, 30.0],
    });

    expect(fit.peaks.length).toBe(2);
    expect(fit.peaks.every((p) => p.isManual)).toBe(true);
    expect(fit.peaks[0].center).toBeCloseTo(20.0, 1);
    expect(fit.peaks[1].center).toBeCloseTo(30.0, 1);
  });

  it('suppresses deleted auto-detected peaks via excludedPeakCenters', () => {
    const xrd = BUILTIN_SAMPLES.find((s) => s.id === 'xrd-hdpe')!.series[0];
    const sm = savitzkyGolay(xrd.y, 9, 3);
    const base = aslsBaseline(sm, 1e5, 0.01, 10);

    const fullFit = fitMultiPeaks(xrd.x, sm, base, {
      shape: 'pseudo_voigt',
      sensitivity: 0.07,
      maxPeaks: 5,
      mode: 'xrd',
    });
    expect(fullFit.peaks.length).toBeGreaterThanOrEqual(4);
    const targetToDelete = fullFit.peaks[2].center;

    const afterDelete = fitMultiPeaks(xrd.x, sm, base, {
      shape: 'pseudo_voigt',
      sensitivity: 0.07,
      maxPeaks: 5,
      mode: 'xrd',
      excludedPeakCenters: [targetToDelete],
    });

    expect(afterDelete.peaks.length).toBe(fullFit.peaks.length - 1);
    expect(afterDelete.peaks.some((p) => Math.abs(p.center - targetToDelete) < 0.3)).toBe(false);
  });

  it('deduplicates nearly identical manual centers and handles 0-peak flat curves safely', () => {
    const x = Array.from({ length: 100 }, (_, i) => i * 0.2);
    const flatY = x.map(() => 42);
    const base = x.map(() => 40);

    const zeroFit = fitMultiPeaks(x, flatY, base, {
      shape: 'gaussian',
      sensitivity: 0.05,
      maxPeaks: 5,
      mode: 'xy',
    });
    expect(zeroFit.peaks.length).toBe(0);
    expect(zeroFit.residuals.length).toBe(100);
    expect(zeroFit.residuals[0]).toBeCloseTo(2, 10);
    expect(zeroFit.maxAbsResidual).toBeCloseTo(2, 10);
    expect(Number.isFinite(zeroFit.residualStd)).toBe(true);

    // Duplicate manual centers collapse into one seed
    const { yRaw, baseline } = makeGaussianSpectrum(x, [{ amp: 500, center: 10.0, fwhm: 1.0 }]);
    const dedupFit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.1,
      maxPeaks: 5,
      mode: 'xy',
      manualOnly: true,
      manualPeakCenters: [10.0, 10.01],
    });
    expect(dedupFit.peaks.length).toBe(1);
  });
});

describe('OpenLabPlot v2.0 Excel Clipboard Parser & Editable Data Table', () => {
  it('parses 2-column Excel/WPS tab-separated table with headers and detects XRD mode', () => {
    const tsv = [
      '2Theta\tIntensity',
      '10.0\t120.5',
      '15.0\t180.0',
      '21.5\t3,450.2',
      '25.0\t420.8',
      '30.0\t150.0',
    ].join('\r\n');

    const res = parseClipboardTable(tsv);
    expect(res.suggestedMode).toBe('xrd');
    expect(res.series.length).toBe(1);
    expect(res.series[0].name).toBe('Intensity');
    expect(res.series[0].x).toEqual([10, 15, 21.5, 25, 30]);
    expect(res.series[0].y[2]).toBeCloseTo(3450.2, 6);
    expect(res.detectedHeaders).toEqual({ x: '2Theta', y: 'Intensity' });
  });

  it('parses multi-column OriginLab clipboard data with Long Name, Units, Comments & ragged columns', () => {
    const originPaste = [
      'Strain\tPLA-PBAT\tNeat PLA',
      '%\tMPa\tMPa',
      'Tensile 5mm/min\tBatch A\tControl',
      '0.0\t0.0\t0.0',
      '1.0\t22.5\t31.0',
      '2.0\t45.0\t56.2',
      '5.0\t53.4\t',
      '10.0\t51.2\t',
    ].join('\n');

    const res = parseClipboardTable(originPaste);
    expect(res.suggestedMode).toBe('tensile');
    expect(res.series.length).toBe(2);
    expect(res.series[0].name).toBe('PLA-PBAT');
    expect(res.series[0].x.length).toBe(5);
    expect(res.series[1].name).toBe('Neat PLA');
    expect(res.series[1].x.length).toBe(3); // ragged shorter column preserved!
    expect(res.detectedHeaders?.x).toContain('Strain');
    expect(res.detectedHeaders?.x).toContain('%');
  });

  it('parses semicolon European decimal-comma data and headerless space-separated tables', () => {
    const euro = '10,5;120,25\n15,0;340,75\n20,5;210,50\n';
    const resEuro = parseClipboardTable(euro);
    expect(resEuro.series.length).toBe(1);
    expect(resEuro.series[0].x).toEqual([10.5, 15, 20.5]);
    expect(resEuro.series[0].y).toEqual([120.25, 340.75, 210.5]);

    const spaced = '4000 95.2\n3000 71.4\n1750 22.8\n1100 38.5\n500 91.0';
    const resSpaced = parseClipboardTable(spaced);
    expect(resSpaced.suggestedMode).toBe('ftir');
    // Automatically sorted ascending by X
    expect(resSpaced.series[0].x[0]).toBe(500);
    expect(resSpaced.series[0].x[4]).toBe(4000);
  });

  it('throws a clear error on non-numeric clipboard text', () => {
    expect(() => parseClipboardTable('hello world this is not a table')).toThrow();
    expect(() => parseClipboardTable('only_one_column\n123\n456')).toThrow();
  });

  it('supports live cell edits, row insert/delete, and TSV clipboard round-trip', () => {
    const baseSeries: DataSeries = {
      id: 's1',
      name: 'Demo',
      x: [1, 2, 3],
      y: [10, 20, 30],
      visible: true,
    };

    const edited = updateSeriesCell(baseSeries, 1, 'y', 99.5);
    expect(edited.y).toEqual([10, 99.5, 30]);
    expect(baseSeries.y).toEqual([10, 20, 30]); // immutable

    const ignoredNaN = updateSeriesCell(edited, 0, 'x', Number.NaN);
    expect(ignoredNaN.x).toEqual([1, 2, 3]);

    const resorted = updateSeriesCell(edited, 2, 'x', 0.5, { sortX: true });
    expect(resorted.x).toEqual([0.5, 1, 2]);
    expect(resorted.y).toEqual([30, 10, 99.5]);

    const inserted = insertSeriesRow(baseSeries);
    expect(inserted.x).toEqual([1, 2, 3, 4]);
    expect(inserted.y).toEqual([10, 20, 30, 30]);

    const deleted = deleteSeriesRow(inserted, 1);
    expect(deleted.x).toEqual([1, 3, 4]);
    // Deleting down to < 2 rows is prevented
    const tiny = deleteSeriesRow(deleteSeriesRow(deleted, 0), 0);
    expect(tiny.x.length).toBe(2);

    const tsv = seriesToTsv([baseSeries], { x: '2Theta', y: 'Intensity' });
    const reparsed = parseClipboardTable(tsv);
    expect(reparsed.series[0].x).toEqual([1, 2, 3]);
    expect(reparsed.series[0].y).toEqual([10, 20, 30]);
  });
});

describe('OpenLabPlot v2.0 Data Export & .olp.json Project Persistence', () => {
  it('exports fitted curves & residuals CSV with exact values', () => {
    const x = Array.from({ length: 61 }, (_, i) => 18 + i * 0.1);
    const { yRaw, baseline } = makeGaussianSpectrum(x, [{ amp: 1000, center: 21.0, fwhm: 0.9 }]);
    const fit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.08,
      maxPeaks: 3,
      mode: 'xrd',
    });
    const series: DataSeries = { id: 'x1', name: 'HDPE', x, y: yRaw, visible: true };
    const csv = generateFitCurvesCsv(series, fit, { xHeader: '2Theta', yHeader: 'Intensity' });
    const lines = csv.trim().split('\n');

    expect(lines.length).toBe(x.length + 1);
    expect(lines[0]).toContain('2Theta,Intensity,Baseline,Y_Fitted,Residual,Peak_1_');
    const rowMid = lines[31].split(',').map(Number);
    expect(rowMid[0]).toBeCloseTo(x[30], 5);
    expect(rowMid[4]).toBeCloseTo(fit.residuals[30], 4);
  });

  it('exports peak parameters CSV including Area_Percent, R2_Local, Manual/Auto & XRD columns', () => {
    const x = Array.from({ length: 121 }, (_, i) => 18 + i * 0.1);
    const { yRaw, baseline } = makeGaussianSpectrum(x, [
      { amp: 2000, center: 21.52, fwhm: 0.8 },
      { amp: 800, center: 23.91, fwhm: 0.9 },
    ]);
    const fit = fitMultiPeaks(x, yRaw, baseline, {
      shape: 'gaussian',
      sensitivity: 0.08,
      maxPeaks: 4,
      mode: 'xrd',
      manualPeakCenters: [23.91],
    });
    const csv = generatePeakTableCsv(fit, 'xrd');
    const lines = csv.trim().split('\n');

    expect(lines[0]).toContain('Area_Percent');
    expect(lines[0]).toContain('R2_Local');
    expect(lines[0]).toContain('d_Spacing_Angstrom,Crystallite_Size_nm');
    expect(lines.length).toBe(3);
    expect(lines[1]).toContain('P1,Auto');
    expect(lines[2]).toContain('P2,Manual');
  });

  it('exports multi-series CSV preserving ragged lengths cleanly', () => {
    const s1: DataSeries = { id: 'a', name: 'Curve A', x: [1, 2, 3], y: [10, 20, 30], visible: true };
    const s2: DataSeries = { id: 'b', name: 'Curve B', x: [1, 2], y: [5, 15], visible: true };
    const csv = generateMultiSeriesCsv([s1, s2]);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('Curve A_X,Curve A_Y,Curve B_X,Curve B_Y');
    expect(lines[3]).toBe('3,30,,');
  });

  it('round-trips .olp.json project files preserving curves, styles, manual peaks & multiPanel layout', () => {
    const series: DataSeries[] = [
      {
        id: 'cur-1',
        name: 'HDPE Raw',
        x: [10, 20, 30],
        y: [100, 3500, 120],
        color: '#E11D48',
        lineStyle: 'dashed',
        marker: 'circle',
        lineWidth: 2.5,
        visible: true,
        sourceFile: 'hdpe.xy',
      },
      {
        id: 'cur-2',
        name: 'HDPE Annealed',
        x: [10, 20, 30],
        y: [95, 4200, 110],
        color: '#0EA5E9',
        lineStyle: 'dotted',
        marker: 'triangle',
        lineWidth: 1.8,
        visible: false,
      },
    ];
    const processing: ProcessingOptions = {
      smoothEnabled: true,
      smoothWindow: 11,
      smoothPolyOrder: 3,
      baselineEnabled: true,
      baselineLambda: 6.0,
      baselineP: 0.01,
      normalizeEnabled: false,
      stackedOffset: 0.4,
      invertX: false,
      ftirConvertToAbs: false,
      dscEndoUp: true,
      xrdWavelengthNm: 0.15406,
      xrdScherrerK: 0.89,
    };
    const multiPanel = buildMultiPanelLayout(series, 'grid_2x1');
    const plotConfig: PlotConfig = {
      title: 'HDPE Annealing Study',
      xLabel: '2θ (°)',
      yLabel: 'Intensity (a.u.)',
      showGrid: true,
      showLegend: true,
      showBaseline: true,
      showFittedCurve: true,
      showSubPeaks: true,
      showPeakLabels: true,
      showResiduals: true,
      inset: {
        enabled: true,
        autoFocusMainPeak: false,
        xMin: 19,
        xMax: 24,
        position: 'top-right',
      },
      multiPanel,
      lineWidth: 2.2,
      fontSize: 14,
      aspectRatio: '16:10',
    };

    const json = serializeProject({
      lang: 'zh',
      mode: 'xrd',
      themeId: 'nature',
      series,
      processing,
      plotConfig,
      peakSettings: {
        enabled: true,
        shape: 'pseudo_voigt',
        sensitivity: 0.06,
        maxPeaks: 6,
        manualPeakCenters: [22.4, 25.3],
        excludedPeakCenters: [36.2],
        manualOnly: false,
      },
    });

    const restored = parseProjectFile(json);
    expect(restored.format).toBe('open-lab-plot-project');
    expect(restored.version).toBe('2.0');
    expect(restored.mode).toBe('xrd');
    expect(restored.themeId).toBe('nature');
    expect(restored.series).toEqual(series);
    expect(restored.processing).toEqual(processing);
    expect(restored.plotConfig).toEqual(plotConfig);
    expect(restored.peakSettings.manualPeakCenters).toEqual([22.4, 25.3]);
    expect(restored.peakSettings.excludedPeakCenters).toEqual([36.2]);
  });

  it('rejects invalid or corrupted .olp.json files with descriptive errors', () => {
    expect(() => parseProjectFile('{not valid json')).toThrow();
    expect(() => parseProjectFile(JSON.stringify({ format: 'wrong', series: [] }))).toThrow();
    expect(() =>
      parseProjectFile(
        JSON.stringify({
          format: 'open-lab-plot-project',
          series: [{ id: '1', name: 'Bad', x: [1, 2], y: [1], visible: true }],
        })
      )
    ).toThrow();
  });
});

describe('OpenLabPlot v2.0 Multi-Panel Layout, Auto Inset Zoom & Python Export', () => {
  it('builds 2x1, 1x2, and 2x2 publication multi-panel layouts preserving all visible curves', () => {
    const stackSample = BUILTIN_SAMPLES.find((s) => s.id === 'stack-xrd')!.series;
    expect(stackSample.length).toBe(4);

    const layout2x2 = buildMultiPanelLayout(stackSample, 'grid_2x2');
    expect(layout2x2.rows).toBe(2);
    expect(layout2x2.cols).toBe(2);
    expect(layout2x2.panels.map((p) => p.label)).toEqual(['(a)', '(b)', '(c)', '(d)']);
    expect(layout2x2.panels.every((p) => p.seriesIds.length === 1)).toBe(true);

    const layout2x1 = buildMultiPanelLayout(stackSample, 'grid_2x1', { labelStyle: 'upper_plain' });
    expect(layout2x1.rows).toBe(2);
    expect(layout2x1.cols).toBe(1);
    expect(layout2x1.panels.map((p) => p.label)).toEqual(['A', 'B']);
    expect(layout2x1.panels[0].seriesIds.length + layout2x1.panels[1].seriesIds.length).toBe(4);

    const layoutSingle = buildMultiPanelLayout(stackSample, 'single');
    expect(layoutSingle.panels.length).toBe(1);
    expect(layoutSingle.panels[0].seriesIds.length).toBe(4);
  });

  it('computes auto inset zoom around strongest peak and avoids peak corner overlap', () => {
    const xrd = BUILTIN_SAMPLES.find((s) => s.id === 'xrd-hdpe')!.series;
    const sm = savitzkyGolay(xrd[0].y, 9, 3);
    const base = aslsBaseline(sm, 1e5, 0.01, 10);
    const fit = fitMultiPeaks(xrd[0].x, sm, base, {
      shape: 'pseudo_voigt',
      sensitivity: 0.07,
      maxPeaks: 5,
      mode: 'xrd',
    });

    const inset = computeAutoInsetBounds([{ ...xrd[0], y: sm }], fit, { invertX: false })!;
    expect(inset).not.toBeNull();
    // Main peak is at ~21.52 in [10, 50] => left half => inset placed at top-right!
    expect(inset.xMin).toBeLessThan(21.52);
    expect(inset.xMax).toBeGreaterThan(21.52);
    expect(inset.suggestedPosition).toBe('top-right');

    // When X axis is inverted, same data peak moves visually to right half => top-left!
    const insetInv = computeAutoInsetBounds([{ ...xrd[0], y: sm }], fit, { invertX: true })!;
    expect(insetInv.suggestedPosition).toBe('top-left');
  });

  it('emits v2 per-curve style and residual subplot code in generated Python script', () => {
    const xrd = BUILTIN_SAMPLES.find((s) => s.id === 'xrd-hdpe')!.series[0];
    const styledSeries: DataSeries = {
      ...xrd,
      color: '#D97706',
      lineStyle: 'dashed',
      marker: 'square',
      lineWidth: 2.5,
    };
    const sm = savitzkyGolay(xrd.y, 9, 3);
    const base = aslsBaseline(sm, 1e5, 0.01, 10);
    const fit = fitMultiPeaks(xrd.x, sm, base, {
      shape: 'pseudo_voigt',
      sensitivity: 0.07,
      maxPeaks: 4,
      mode: 'xrd',
    });

    const py = generatePythonScript({
      series: [styledSeries],
      mode: 'xrd',
      processing: {
        smoothEnabled: true,
        smoothWindow: 9,
        smoothPolyOrder: 3,
        baselineEnabled: true,
        baselineLambda: 5.5,
        baselineP: 0.01,
        normalizeEnabled: false,
        stackedOffset: 0,
        invertX: false,
        ftirConvertToAbs: false,
        dscEndoUp: true,
        xrdWavelengthNm: 0.15406,
        xrdScherrerK: 0.89,
      },
      plotConfig: {
        title: 'Test XRD',
        xLabel: '2θ (°)',
        yLabel: 'Intensity',
        showGrid: true,
        showLegend: true,
        showBaseline: true,
        showFittedCurve: true,
        showSubPeaks: true,
        showPeakLabels: true,
        showResiduals: true,
        lineWidth: 2,
        fontSize: 13,
        aspectRatio: '16:10',
      },
      theme: JOURNAL_THEMES.acs,
      peakShape: 'pseudo_voigt',
      peakFit: fit,
    });

    expect(py).toContain('color="#D97706"');
    expect(py).toContain('ls="--"');
    expect(py).toContain('marker="s"');
    expect(py).toContain('ax_res');
    expect(py).toContain('residuals = y - y_fit');
  });
});
