export type Language = 'zh' | 'en';

export type ExperimentMode = 'xrd' | 'tensile' | 'dsc' | 'ftir' | 'xy';

export type JournalThemeId = 'nature' | 'acs' | 'gb_thesis' | 'dark_talk';

export type PeakShape = 'gaussian' | 'lorentzian' | 'pseudo_voigt';

export type LineStyle = 'solid' | 'dashed' | 'dotted';

export type MarkerStyle = 'none' | 'circle' | 'square' | 'triangle';

export interface DataSeries {
  id: string;
  name: string;
  x: number[];
  y: number[];
  color?: string;
  lineStyle?: LineStyle;
  marker?: MarkerStyle;
  lineWidth?: number;
  visible: boolean;
  sourceFile?: string;
}

export interface ProcessingOptions {
  smoothEnabled: boolean;
  smoothWindow: number; // odd >= 5
  smoothPolyOrder: number; // 2 or 3
  baselineEnabled: boolean;
  baselineLambda: number; // log10(lambda), e.g. 4..7
  baselineP: number; // 0.001..0.05
  normalizeEnabled: boolean;
  stackedOffset: number; // 0 = overlaid, >0 = waterfall offset ratio
  invertX: boolean; // default true for FTIR (4000 -> 400 cm-1)
  ftirConvertToAbs: boolean;
  dscEndoUp: boolean;
  xrdWavelengthNm: number; // Cu K-alpha = 0.15406 nm
  xrdScherrerK: number; // 0.89
}

export interface DetectedPeak {
  id: number;
  center: number;
  amplitude: number;
  height: number; // peak top y (baseline + amplitude)
  baselineAtPeak: number;
  fwhm: number;
  area: number;
  areaPercent: number; // percentage of total fitted peak area (0..100)
  eta: number; // Lorentzian fraction for Pseudo-Voigt (0=Gauss, 1=Lorentz)
  shape: PeakShape;
  isManual?: boolean; // true when seeded via manualPeakCenters
  crystalliteSizeNm?: number; // XRD Scherrer D (nm)
  dSpacingAngstrom?: number; // Bragg d (Å)
  annotation?: string; // Matched phase or FTIR functional group
  r2Local: number; // local R^2 in [center - 2*fwhm, center + 2*fwhm]
}

export interface PeakFitOptions {
  shape: PeakShape;
  sensitivity: number; // 0.02..0.25 (lower = more sensitive)
  maxPeaks: number;
  mode: ExperimentMode;
  wavelengthNm?: number;
  scherrerK?: number;
  lang?: Language;
  /** User-added peak centers (e.g. clicking canvas on shoulder peaks). */
  manualPeakCenters?: number[];
  /** When true, skip automatic peak detection and fit only `manualPeakCenters`. */
  manualOnly?: boolean;
  /** Peak centers explicitly deleted by the user (suppresses matching auto-detected peaks). */
  excludedPeakCenters?: number[];
}

export interface PeakFitResult {
  peaks: DetectedPeak[];
  fittedCurve: number[];
  residuals: number[]; // exact yRaw[i] - fittedCurve[i]
  componentCurves: number[][];
  baselineCurve: number[];
  r2: number;
  rmse: number;
  residualStd: number; // standard deviation of residuals
  maxAbsResidual: number; // max |residual| for symmetric residual subplot scaling
  crystallinityPercent?: number;
}

export interface TensileMetrics {
  youngsModulusMPa: number;
  elasticFitR2: number;
  elasticStrainStart: number;
  elasticStrainEnd: number;
  elasticSlope: number;
  elasticIntercept: number;
  yieldStrengthMPa: number | null;
  yieldStrainPercent: number | null;
  utsMPa: number;
  utsStrainPercent: number;
  fractureStrainPercent: number;
  toughnessMJm3: number;
}

export interface DscMetrics {
  tgC: number | null;
  tgOnsetC: number | null;
  tgEndsetC: number | null;
  tgStep: number | null;
  tcC: number | null;
  tcEnthalpyJg: number | null;
  tmC: number | null;
  tmEnthalpyJg: number | null;
}

export type PanelLayoutMode = 'single' | 'grid_2x1' | 'grid_1x2' | 'grid_2x2';

export interface PanelSlot {
  label: string; // e.g. '(a)', '(b)', '(c)', '(d)'
  seriesIds: string[];
  title?: string;
  xLabel?: string;
  yLabel?: string;
}

export interface MultiPanelLayout {
  mode: PanelLayoutMode;
  rows: number; // 1 or 2
  cols: number; // 1 or 2
  sharedXAxis: boolean;
  sharedYAxis: boolean;
  showPanelLabels: boolean;
  labelStyle: 'lower_paren' | 'upper_plain'; // '(a)' vs 'A'
  panels: PanelSlot[];
}

export type InsetPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface InsetZoomConfig {
  enabled: boolean;
  autoFocusMainPeak: boolean;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  position: InsetPosition;
}

export interface PlotConfig {
  title: string;
  xLabel: string;
  yLabel: string;
  showGrid: boolean;
  showLegend: boolean;
  showBaseline: boolean;
  showFittedCurve: boolean;
  showSubPeaks: boolean;
  showPeakLabels: boolean;
  showResiduals?: boolean; // toggle bottom residual subplot when peakFit active
  inset?: InsetZoomConfig;
  multiPanel?: MultiPanelLayout;
  lineWidth: number;
  fontSize: number;
  aspectRatio: '16:10' | '4:3' | '16:9';
}

export interface PeakSettings {
  enabled: boolean;
  shape: PeakShape;
  sensitivity: number;
  maxPeaks: number;
  manualPeakCenters: number[];
  excludedPeakCenters?: number[];
  manualOnly?: boolean;
}

export interface OlpProjectFile {
  format: 'open-lab-plot-project';
  version: '2.0';
  exportedAt: string;
  lang?: Language;
  mode: ExperimentMode;
  themeId: JournalThemeId;
  series: DataSeries[];
  processing: ProcessingOptions;
  plotConfig: PlotConfig;
  peakSettings: PeakSettings;
}

export interface JournalTheme {
  id: JournalThemeId;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  background: string;
  plotBg: string;
  axisColor: string;
  gridColor: string;
  textColor: string;
  subTextColor: string;
  fontFamily: string;
  boxBorder: boolean; // full 4-side box vs L-shape
  inwardTicks: boolean;
  palette: string[];
  fitColor: string;
  baselineColor: string;
  subPeakColors: string[];
}
