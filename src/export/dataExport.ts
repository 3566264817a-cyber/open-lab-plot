import {
  DataSeries,
  ExperimentMode,
  JournalThemeId,
  LineStyle,
  MarkerStyle,
  OlpProjectFile,
  PeakFitResult,
  PeakSettings,
  PlotConfig,
  ProcessingOptions,
} from '../types';

function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function fmtNum(v: number | undefined | null, digits = 6): string {
  if (v === undefined || v === null || !Number.isFinite(v)) return '';
  return Number(v.toFixed(digits)).toString();
}

/**
 * Generate RFC-4180 CSV containing raw X/Y, AsLS baseline, total fitted curve,
 * exact residuals (Y_Raw - Y_Fitted), and every deconvoluted sub-peak component curve.
 */
export function generateFitCurvesCsv(
  series: DataSeries,
  peakFit: PeakFitResult | null,
  options: { xHeader?: string; yHeader?: string } = {}
): string {
  const xHead = options.xHeader || 'X';
  const yHead = options.yHeader || 'Y_Raw';

  if (!peakFit || peakFit.fittedCurve.length !== series.x.length) {
    const lines = [[escapeCsvCell(xHead), escapeCsvCell(yHead)].join(',')];
    for (let i = 0; i < series.x.length; i++) {
      lines.push(`${fmtNum(series.x[i])},${fmtNum(series.y[i])}`);
    }
    return lines.join('\n');
  }

  const headers = [
    xHead,
    yHead,
    'Baseline',
    'Y_Fitted',
    'Residual',
    ...peakFit.peaks.map((p) => `Peak_${p.id}_${p.center.toFixed(2)}`),
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  const n = series.x.length;
  for (let i = 0; i < n; i++) {
    const row = [
      fmtNum(series.x[i]),
      fmtNum(series.y[i]),
      fmtNum(peakFit.baselineCurve[i]),
      fmtNum(peakFit.fittedCurve[i]),
      fmtNum(peakFit.residuals[i]),
      ...peakFit.componentCurves.map((comp) => fmtNum(comp[i])),
    ];
    lines.push(row.join(','));
  }
  return lines.join('\n');
}

/**
 * Generate RFC-4180 CSV containing multiple curves aligned by row index.
 */
export function generateMultiSeriesCsv(seriesList: DataSeries[]): string {
  if (seriesList.length === 0) return '';
  const maxRows = Math.max(...seriesList.map((s) => s.x.length));
  const headers: string[] = [];
  for (const s of seriesList) {
    headers.push(`${s.name}_X`, `${s.name}_Y`);
  }
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (let i = 0; i < maxRows; i++) {
    const row: string[] = [];
    for (const s of seriesList) {
      row.push(i < s.x.length ? fmtNum(s.x[i]) : '');
      row.push(i < s.y.length ? fmtNum(s.y[i]) : '');
    }
    lines.push(row.join(','));
  }
  return lines.join('\n');
}

/**
 * Generate RFC-4180 CSV table of fitted peak parameters including area %, local R^2,
 * and XRD Bragg d-spacing / Scherrer crystallite size when in XRD mode.
 */
export function generatePeakTableCsv(peakFit: PeakFitResult, mode: ExperimentMode): string {
  const isXrd = mode === 'xrd';
  const headers = [
    'Peak_ID',
    'Source',
    'Center',
    'FWHM',
    'Amplitude',
    'Height',
    'Baseline',
    'Area',
    'Area_Percent',
    'Eta',
    'Shape',
    'R2_Local',
    ...(isXrd ? ['d_Spacing_Angstrom', 'Crystallite_Size_nm'] : []),
    'Annotation',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const p of peakFit.peaks) {
    const cells = [
      `P${p.id}`,
      p.isManual ? 'Manual' : 'Auto',
      fmtNum(p.center, 4),
      fmtNum(p.fwhm, 4),
      fmtNum(p.amplitude, 4),
      fmtNum(p.height, 4),
      fmtNum(p.baselineAtPeak, 4),
      fmtNum(p.area, 4),
      fmtNum(p.areaPercent, 2),
      fmtNum(p.eta, 4),
      p.shape,
      fmtNum(p.r2Local, 5),
      ...(isXrd ? [fmtNum(p.dSpacingAngstrom, 4), fmtNum(p.crystalliteSizeNm, 2)] : []),
      p.annotation ?? '',
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export type ProjectSavePayload = Omit<OlpProjectFile, 'format' | 'version' | 'exportedAt'> & {
  exportedAt?: string;
};

const VALID_MODES = new Set<ExperimentMode>(['xrd', 'tensile', 'dsc', 'ftir', 'xy']);
const VALID_THEMES = new Set<JournalThemeId>(['nature', 'acs', 'gb_thesis', 'dark_talk']);
const VALID_LINE_STYLES = new Set<LineStyle>(['solid', 'dashed', 'dotted']);
const VALID_MARKERS = new Set<MarkerStyle>(['none', 'circle', 'square', 'triangle']);

/**
 * Serialize full OpenLabPlot v2.0 workspace state to a restorable `.olp.json` string.
 */
export function serializeProject(payload: ProjectSavePayload): string {
  const project: OlpProjectFile = {
    format: 'open-lab-plot-project',
    version: '2.0',
    exportedAt: payload.exportedAt ?? new Date().toISOString(),
    lang: payload.lang,
    mode: payload.mode,
    themeId: payload.themeId,
    series: payload.series.map((s) => ({
      id: s.id,
      name: s.name,
      x: [...s.x],
      y: [...s.y],
      color: s.color,
      lineStyle: s.lineStyle,
      marker: s.marker,
      lineWidth: s.lineWidth,
      visible: s.visible,
      sourceFile: s.sourceFile,
    })),
    processing: { ...payload.processing },
    plotConfig: {
      ...payload.plotConfig,
      inset: payload.plotConfig.inset ? { ...payload.plotConfig.inset } : undefined,
      multiPanel: payload.plotConfig.multiPanel
        ? {
            ...payload.plotConfig.multiPanel,
            panels: payload.plotConfig.multiPanel.panels.map((p) => ({
              ...p,
              seriesIds: [...p.seriesIds],
            })),
          }
        : undefined,
    },
    peakSettings: {
      enabled: payload.peakSettings.enabled,
      shape: payload.peakSettings.shape,
      sensitivity: payload.peakSettings.sensitivity,
      maxPeaks: payload.peakSettings.maxPeaks,
      manualPeakCenters: [...payload.peakSettings.manualPeakCenters],
      excludedPeakCenters: payload.peakSettings.excludedPeakCenters
        ? [...payload.peakSettings.excludedPeakCenters]
        : [],
      manualOnly: Boolean(payload.peakSettings.manualOnly),
    },
  };
  return JSON.stringify(project, null, 2);
}

/**
 * Validate and restore a `.olp.json` project file back into typed workspace state.
 */
export function parseProjectFile(jsonText: string): OlpProjectFile {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('无法解析 .olp.json 工程文件：JSON 格式损坏。');
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('无效的 .olp.json 工程文件格式。');
  }

  const obj = raw as Record<string, unknown>;
  if (obj.format !== 'open-lab-plot-project') {
    throw new Error('该 JSON 文件不是有效的 OpenLabPlot 工程文件（缺少 format 标识）。');
  }

  if (!Array.isArray(obj.series) || obj.series.length === 0) {
    throw new Error('工程文件中缺少有效的实验曲线数据。');
  }

  const series: DataSeries[] = obj.series.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`工程文件第 ${idx + 1} 条曲线格式无效。`);
    }
    const rec = item as Record<string, unknown>;
    if (!Array.isArray(rec.x) || !Array.isArray(rec.y) || rec.x.length !== rec.y.length || rec.x.length < 2) {
      throw new Error(`工程文件第 ${idx + 1} 条曲线缺少等长的 X/Y 数值数组。`);
    }
    const x = rec.x.map(Number);
    const y = rec.y.map(Number);
    if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) {
      throw new Error(`工程文件第 ${idx + 1} 条曲线包含非有限数值。`);
    }
    const lineStyle =
      typeof rec.lineStyle === 'string' && VALID_LINE_STYLES.has(rec.lineStyle as LineStyle)
        ? (rec.lineStyle as LineStyle)
        : undefined;
    const marker =
      typeof rec.marker === 'string' && VALID_MARKERS.has(rec.marker as MarkerStyle)
        ? (rec.marker as MarkerStyle)
        : undefined;
    const lineWidth =
      typeof rec.lineWidth === 'number' && Number.isFinite(rec.lineWidth) && rec.lineWidth > 0
        ? rec.lineWidth
        : undefined;

    return {
      id: typeof rec.id === 'string' && rec.id ? rec.id : `restored-${idx}`,
      name: typeof rec.name === 'string' && rec.name ? rec.name : `曲线 ${idx + 1}`,
      x,
      y,
      color: typeof rec.color === 'string' ? rec.color : undefined,
      lineStyle,
      marker,
      lineWidth,
      visible: typeof rec.visible === 'boolean' ? rec.visible : true,
      sourceFile: typeof rec.sourceFile === 'string' ? rec.sourceFile : undefined,
    };
  });

  const mode: ExperimentMode =
    typeof obj.mode === 'string' && VALID_MODES.has(obj.mode as ExperimentMode)
      ? (obj.mode as ExperimentMode)
      : 'xy';

  const themeId: JournalThemeId =
    typeof obj.themeId === 'string' && VALID_THEMES.has(obj.themeId as JournalThemeId)
      ? (obj.themeId as JournalThemeId)
      : 'acs';

  const rawProc = (obj.processing && typeof obj.processing === 'object'
    ? obj.processing
    : {}) as Partial<ProcessingOptions>;

  const processing: ProcessingOptions = {
    smoothEnabled: rawProc.smoothEnabled ?? false,
    smoothWindow: rawProc.smoothWindow ?? 9,
    smoothPolyOrder: rawProc.smoothPolyOrder ?? 3,
    baselineEnabled: rawProc.baselineEnabled ?? false,
    baselineLambda: rawProc.baselineLambda ?? 5.5,
    baselineP: rawProc.baselineP ?? 0.01,
    normalizeEnabled: rawProc.normalizeEnabled ?? false,
    stackedOffset: rawProc.stackedOffset ?? 0,
    invertX: rawProc.invertX ?? mode === 'ftir',
    ftirConvertToAbs: rawProc.ftirConvertToAbs ?? false,
    dscEndoUp: rawProc.dscEndoUp ?? true,
    xrdWavelengthNm: rawProc.xrdWavelengthNm ?? 0.15406,
    xrdScherrerK: rawProc.xrdScherrerK ?? 0.89,
  };

  const rawPlot = (obj.plotConfig && typeof obj.plotConfig === 'object'
    ? obj.plotConfig
    : {}) as Partial<PlotConfig>;

  const plotConfig: PlotConfig = {
    title: rawPlot.title ?? 'OpenLabPlot Project',
    xLabel: rawPlot.xLabel ?? 'X',
    yLabel: rawPlot.yLabel ?? 'Y',
    showGrid: rawPlot.showGrid ?? false,
    showLegend: rawPlot.showLegend ?? true,
    showBaseline: rawPlot.showBaseline ?? true,
    showFittedCurve: rawPlot.showFittedCurve ?? true,
    showSubPeaks: rawPlot.showSubPeaks ?? true,
    showPeakLabels: rawPlot.showPeakLabels ?? true,
    showResiduals: rawPlot.showResiduals ?? false,
    inset: rawPlot.inset,
    multiPanel: rawPlot.multiPanel,
    lineWidth: rawPlot.lineWidth ?? 2.0,
    fontSize: rawPlot.fontSize ?? 13,
    aspectRatio: rawPlot.aspectRatio ?? '16:10',
  };

  const rawPeak = (obj.peakSettings && typeof obj.peakSettings === 'object'
    ? obj.peakSettings
    : {}) as Partial<PeakSettings>;

  const peakSettings: PeakSettings = {
    enabled: rawPeak.enabled ?? (mode === 'xrd' || mode === 'ftir'),
    shape:
      rawPeak.shape === 'gaussian' || rawPeak.shape === 'lorentzian' || rawPeak.shape === 'pseudo_voigt'
        ? rawPeak.shape
        : 'pseudo_voigt',
    sensitivity: typeof rawPeak.sensitivity === 'number' ? rawPeak.sensitivity : 0.07,
    maxPeaks: typeof rawPeak.maxPeaks === 'number' ? rawPeak.maxPeaks : 5,
    manualPeakCenters: Array.isArray(rawPeak.manualPeakCenters)
      ? rawPeak.manualPeakCenters.map(Number).filter((v) => Number.isFinite(v))
      : [],
    excludedPeakCenters: Array.isArray(rawPeak.excludedPeakCenters)
      ? rawPeak.excludedPeakCenters.map(Number).filter((v) => Number.isFinite(v))
      : [],
    manualOnly: Boolean(rawPeak.manualOnly),
  };

  return {
    format: 'open-lab-plot-project',
    version: '2.0',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    lang: obj.lang === 'zh' || obj.lang === 'en' ? obj.lang : undefined,
    mode,
    themeId,
    series,
    processing,
    plotConfig,
    peakSettings,
  };
}

function sanitizeFileBase(name: string): string {
  return (name || 'open-lab-plot').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
}

/** Browser download helper for text/CSV/JSON exports (with optional UTF-8 BOM for Windows Excel). */
export function downloadTextFile(
  content: string,
  fileName: string,
  mimeType: string,
  withUtf8Bom = false
): void {
  const payload = withUtf8Bom ? '\uFEFF' + content : content;
  const blob = new Blob([payload], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadFitCurvesCsv(
  series: DataSeries,
  peakFit: PeakFitResult | null,
  fileBaseName: string,
  headers?: { xHeader?: string; yHeader?: string }
): void {
  const csv = generateFitCurvesCsv(series, peakFit, headers);
  downloadTextFile(
    csv,
    `${sanitizeFileBase(fileBaseName)}_fit_residuals.csv`,
    'text/csv;charset=utf-8',
    true
  );
}

export function downloadPeakTableCsv(
  peakFit: PeakFitResult,
  mode: ExperimentMode,
  fileBaseName: string
): void {
  const csv = generatePeakTableCsv(peakFit, mode);
  downloadTextFile(
    csv,
    `${sanitizeFileBase(fileBaseName)}_peaks.csv`,
    'text/csv;charset=utf-8',
    true
  );
}

export function downloadProjectFile(payload: ProjectSavePayload, fileBaseName: string): void {
  const json = serializeProject(payload);
  downloadTextFile(
    json,
    `${sanitizeFileBase(fileBaseName)}.olp.json`,
    'application/json;charset=utf-8',
    false
  );
}
