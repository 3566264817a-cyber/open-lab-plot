export type Language = 'zh' | 'en';

export type ExperimentMode = 'xrd' | 'tensile' | 'dsc' | 'ftir' | 'xy';

export type JournalThemeId = 'nature' | 'acs' | 'gb_thesis' | 'dark_talk';

export type PeakShape = 'gaussian' | 'lorentzian' | 'pseudo_voigt';

export interface DataSeries {
  id: string;
  name: string;
  x: number[];
  y: number[];
  color?: string;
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
  eta: number; // Lorentzian fraction for Pseudo-Voigt (0=Gauss, 1=Lorentz)
  shape: PeakShape;
  crystalliteSizeNm?: number; // XRD Scherrer D (nm)
  dSpacingAngstrom?: number; // Bragg d (Å)
  annotation?: string; // Matched phase or FTIR functional group
  r2Local?: number;
}

export interface PeakFitResult {
  peaks: DetectedPeak[];
  fittedCurve: number[];
  componentCurves: number[][];
  baselineCurve: number[];
  r2: number;
  rmse: number;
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
  lineWidth: number;
  fontSize: number;
  aspectRatio: '16:10' | '4:3' | '16:9';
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
