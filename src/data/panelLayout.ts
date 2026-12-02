import {
  DataSeries,
  InsetPosition,
  MultiPanelLayout,
  PanelLayoutMode,
  PanelSlot,
  PeakFitResult,
} from '../types';
import { findPeaks } from '../math/peaks';

const LOWER_PAREN_LABELS = ['(a)', '(b)', '(c)', '(d)'];
const UPPER_PLAIN_LABELS = ['A', 'B', 'C', 'D'];

export function getPanelLabel(
  index: number,
  labelStyle: 'lower_paren' | 'upper_plain' = 'lower_paren'
): string {
  const list = labelStyle === 'upper_plain' ? UPPER_PLAIN_LABELS : LOWER_PAREN_LABELS;
  return list[index] ?? `(${String.fromCharCode(97 + index)})`;
}

/**
 * Deterministically build a publication-grade multi-panel figure layout
 * (single overlay, 2x1 vertical, 1x2 horizontal, or 2x2 quad) from loaded series.
 */
export function buildMultiPanelLayout(
  series: DataSeries[],
  mode: PanelLayoutMode,
  options: {
    sharedXAxis?: boolean;
    sharedYAxis?: boolean;
    showPanelLabels?: boolean;
    labelStyle?: 'lower_paren' | 'upper_plain';
  } = {}
): MultiPanelLayout {
  const visible = series.filter((s) => s.visible);
  const active = visible.length > 0 ? visible : series;
  const labelStyle = options.labelStyle ?? 'lower_paren';

  if (mode === 'single') {
    return {
      mode: 'single',
      rows: 1,
      cols: 1,
      sharedXAxis: false,
      sharedYAxis: false,
      showPanelLabels: options.showPanelLabels ?? false,
      labelStyle,
      panels: [
        {
          label: getPanelLabel(0, labelStyle),
          seriesIds: active.map((s) => s.id),
        },
      ],
    };
  }

  const rows = mode === 'grid_1x2' ? 1 : 2;
  const cols = mode === 'grid_2x1' ? 1 : 2;
  const slotCount = rows * cols;
  const panels: PanelSlot[] = [];

  if (active.length <= slotCount) {
    // 1 series per panel up to active.length (remaining slots kept empty or omitted gracefully)
    for (let i = 0; i < slotCount; i++) {
      const item = active[i];
      panels.push({
        label: getPanelLabel(i, labelStyle),
        seriesIds: item ? [item.id] : [],
        title: item?.name,
      });
    }
  } else {
    // Distribute all curves evenly across the available panel slots so none are lost
    const baseSize = Math.floor(active.length / slotCount);
    const remainder = active.length % slotCount;
    let cursor = 0;
    for (let i = 0; i < slotCount; i++) {
      const count = baseSize + (i < remainder ? 1 : 0);
      const chunk = active.slice(cursor, cursor + count);
      cursor += count;
      panels.push({
        label: getPanelLabel(i, labelStyle),
        seriesIds: chunk.map((s) => s.id),
        title: chunk.length === 1 ? chunk[0].name : chunk.map((s) => s.name).join(' / '),
      });
    }
  }

  return {
    mode,
    rows,
    cols,
    sharedXAxis: options.sharedXAxis ?? mode === 'grid_2x1',
    sharedYAxis: options.sharedYAxis ?? mode === 'grid_1x2',
    showPanelLabels: options.showPanelLabels ?? true,
    labelStyle,
    panels,
  };
}

export interface InsetBoundsResult {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  suggestedPosition: InsetPosition;
}

/**
 * Automatically compute publication-grade inset zoom bounds focused on the strongest peak
 * (or prominent feature) and choose an inset corner that avoids overlapping the peak.
 */
export function computeAutoInsetBounds(
  series: DataSeries[],
  peakFit: PeakFitResult | null,
  options: { invertX?: boolean; isDownwardPeaks?: boolean } = {}
): InsetBoundsResult | null {
  const primary = series.find((s) => s.visible && s.x.length >= 4) ?? series[0];
  if (!primary || primary.x.length < 4) return null;

  const xs = primary.x;
  const ys = primary.y;
  const dataXMin = Math.min(...xs);
  const dataXMax = Math.max(...xs);
  const dataXSpan = Math.max(1e-6, dataXMax - dataXMin);

  let focusCenter: number;
  let focusHalfWidth: number;

  if (peakFit && peakFit.peaks.length > 0) {
    const strongest = [...peakFit.peaks].sort((a, b) => b.amplitude - a.amplitude)[0];
    focusCenter = strongest.center;
    focusHalfWidth = Math.max(dataXSpan * 0.04, Math.min(dataXSpan * 0.18, strongest.fwhm * 3.0));
  } else {
    const searchY = options.isDownwardPeaks
      ? ys.map((v) => Math.max(...ys) - v)
      : ys;
    const rawPeaks = findPeaks(xs, searchY, { minProminenceRatio: 0.08, maxPeaks: 3 });
    if (rawPeaks.length > 0) {
      const top = [...rawPeaks].sort((a, b) => b.prominence - a.prominence)[0];
      focusCenter = top.x;
      focusHalfWidth = Math.max(dataXSpan * 0.05, Math.min(dataXSpan * 0.18, top.fwhm * 3.0));
    } else {
      let bestIdx = 0;
      let bestVal = -Infinity;
      for (let i = 0; i < searchY.length; i++) {
        if (searchY[i] > bestVal) {
          bestVal = searchY[i];
          bestIdx = i;
        }
      }
      focusCenter = xs[bestIdx];
      focusHalfWidth = dataXSpan * 0.12;
    }
  }

  const xMin = Math.max(dataXMin, focusCenter - focusHalfWidth);
  const xMax = Math.min(dataXMax, focusCenter + focusHalfWidth);

  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] >= xMin && xs[i] <= xMax) {
      if (ys[i] < yMin) yMin = ys[i];
      if (ys[i] > yMax) yMax = ys[i];
      if (peakFit && peakFit.fittedCurve[i] !== undefined) {
        if (peakFit.fittedCurve[i] < yMin) yMin = peakFit.fittedCurve[i];
        if (peakFit.fittedCurve[i] > yMax) yMax = peakFit.fittedCurve[i];
      }
    }
  }

  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) return null;
  const dy = Math.max(1e-6, yMax - yMin);

  // Place inset on opposite horizontal side of the strongest peak so it doesn't cover it
  const rawFrac = (focusCenter - dataXMin) / dataXSpan;
  const visualFrac = options.invertX ? 1 - rawFrac : rawFrac;
  const suggestedPosition: InsetPosition = visualFrac < 0.5 ? 'top-right' : 'top-left';

  return {
    xMin,
    xMax,
    yMin: yMin - dy * 0.08,
    yMax: yMax + dy * 0.14,
    suggestedPosition,
  };
}
