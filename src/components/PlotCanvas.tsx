import React, { useMemo, useRef, useState } from 'react';
import {
  DataSeries,
  DscMetrics,
  ExperimentMode,
  InsetZoomConfig,
  JournalTheme,
  Language,
  LineStyle,
  MarkerStyle,
  PeakFitResult,
  PlotConfig,
  ProcessingOptions,
  TensileMetrics,
} from '../types';
import { t } from '../i18n';
import { computeAutoInsetBounds } from '../data/panelLayout';
import {
  Activity,
  Crosshair,
  Grid2X2,
  PlusCircle,
  RotateCcw,
  Rows2,
  Columns2,
  ScanSearch,
  Table2,
  ZoomIn,
  Layers,
} from 'lucide-react';

export type LayoutPresetKey = 'single' | 'waterfall' | 'grid_2x1' | 'grid_1x2' | 'grid_2x2';

interface PlotCanvasProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  series: DataSeries[];
  mode: ExperimentMode;
  processing: ProcessingOptions;
  plotConfig: PlotConfig;
  theme: JournalTheme;
  peakFit: PeakFitResult | null;
  tensile: TensileMetrics | null;
  dsc: DscMetrics | null;
  lang: Language;
  canPeakFit: boolean;
  peakEnabled: boolean;
  addPeakMode: boolean;
  onToggleAddPeakMode: () => void;
  onAddManualPeak: (xVal: number) => void;
  insetDragMode: boolean;
  onToggleInsetDragMode: () => void;
  onToggleResiduals: () => void;
  onToggleInset: () => void;
  onUpdateInsetBounds: (patch: Partial<InsetZoomConfig>) => void;
  layoutModeKey: LayoutPresetKey;
  onSelectLayoutMode: (key: LayoutPresetKey) => void;
  tableDrawerOpen: boolean;
  onToggleTableDrawer: () => void;
}

/** Generate clean human-friendly axis tick numbers (1, 2, 5 × 10^n). */
function niceTicks(min: number, max: number, targetCount = 6): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (Math.abs(max - min) < 1e-12) return [min];
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const roughStep = (hi - lo) / Math.max(2, targetCount);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  const step = norm <= 1.5 ? 1 * mag : norm <= 3.5 ? 2 * mag : norm <= 7.5 ? 5 * mag : 10 * mag;

  const first = Math.ceil(lo / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = first; v <= hi + step * 1e-6; v += step) {
    ticks.push(Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(10)));
    if (ticks.length > 20) break;
  }
  return ticks;
}

function formatTick(v: number): string {
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 10000 || (abs > 0 && abs < 0.001)) return v.toExponential(1);
  return Number(v.toFixed(3)).toString();
}

function getStrokeDasharray(lineStyle?: LineStyle): string | undefined {
  if (lineStyle === 'dashed') return '8 4';
  if (lineStyle === 'dotted') return '2.5 3.5';
  return undefined;
}

function renderMarkerSymbol(
  marker: MarkerStyle,
  px: number,
  py: number,
  stroke: string,
  fill: string,
  size: number,
  key: string
): React.ReactNode {
  if (marker === 'circle') {
    return (
      <circle
        key={key}
        cx={px}
        cy={py}
        r={size}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.5}
      />
    );
  }
  if (marker === 'square') {
    const d = size * 1.8;
    return (
      <rect
        key={key}
        x={px - d / 2}
        y={py - d / 2}
        width={d}
        height={d}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.5}
      />
    );
  }
  if (marker === 'triangle') {
    const h = size * 1.25;
    const w = size * 1.3;
    const pts = `${px.toFixed(1)},${(py - h).toFixed(1)} ${(px - w).toFixed(1)},${(py + h * 0.85).toFixed(1)} ${(px + w).toFixed(1)},${(py + h * 0.85).toFixed(1)}`;
    return (
      <polygon
        key={key}
        points={pts}
        fill={fill}
        stroke={stroke}
        strokeWidth={1.4}
      />
    );
  }
  return null;
}

function renderSeriesMarkers(
  xs: number[],
  ys: number[],
  marker: MarkerStyle | undefined,
  stroke: string,
  fill: string,
  xToPx: (v: number) => number,
  yToPx: (v: number) => number,
  keyPrefix: string,
  size = 3.4
): React.ReactNode {
  if (!marker || marker === 'none' || xs.length === 0) return null;
  const stride = xs.length <= 45 ? 1 : Math.max(1, Math.floor(xs.length / 24));
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < xs.length; i += stride) {
    nodes.push(
      renderMarkerSymbol(
        marker,
        xToPx(xs[i]),
        yToPx(ys[i]),
        stroke,
        fill,
        size,
        `${keyPrefix}-m-${i}`
      )
    );
  }
  if ((xs.length - 1) % stride !== 0) {
    const last = xs.length - 1;
    nodes.push(
      renderMarkerSymbol(
        marker,
        xToPx(xs[last]),
        yToPx(ys[last]),
        stroke,
        fill,
        size,
        `${keyPrefix}-m-last`
      )
    );
  }
  return nodes;
}

function buildPolylinePath(
  xs: number[],
  ys: number[],
  xToPx: (v: number) => number,
  yToPx: (v: number) => number
): string {
  if (xs.length === 0) return '';
  const step = xs.length > 2200 ? Math.ceil(xs.length / 1800) : 1;
  const parts: string[] = [];
  for (let i = 0; i < xs.length; i += step) {
    const px = xToPx(xs[i]);
    const py = yToPx(ys[i]);
    parts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(2)},${py.toFixed(2)}`);
  }
  return parts.join(' ');
}

function buildSubPeakAreaPath(
  xs: number[],
  compY: number[],
  baseY: number[],
  xToPx: (v: number) => number,
  yToPx: (v: number) => number
): string {
  if (xs.length === 0) return '';
  const step = xs.length > 1200 ? Math.ceil(xs.length / 800) : 1;
  const topPts: string[] = [];
  const botPts: string[] = [];
  for (let i = 0; i < xs.length; i += step) {
    const px = xToPx(xs[i]).toFixed(2);
    topPts.push(`${topPts.length === 0 ? 'M' : 'L'}${px},${yToPx(compY[i]).toFixed(2)}`);
    botPts.push(`L${px},${yToPx(baseY[i]).toFixed(2)}`);
  }
  botPts.reverse();
  return `${topPts.join(' ')} ${botPts.join(' ')} Z`;
}

export const PlotCanvas: React.FC<PlotCanvasProps> = ({
  svgRef,
  series,
  mode,
  processing,
  plotConfig,
  theme,
  peakFit,
  tensile,
  dsc,
  lang,
  canPeakFit,
  peakEnabled,
  addPeakMode,
  onToggleAddPeakMode,
  onAddManualPeak,
  insetDragMode,
  onToggleInsetDragMode,
  onToggleResiduals,
  onToggleInset,
  onUpdateInsetBounds,
  layoutModeKey,
  onSelectLayoutMode,
  tableDrawerOpen,
  onToggleTableDrawer,
}) => {
  const ui = t(lang);
  const [zoomBox, setZoomBox] = useState<{ xMin: number; xMax: number; yMin: number; yMax: number } | null>(null);
  const [dragStart, setDragStart] = useState<{ px: number; py: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ px: number; py: number } | null>(null);
  const [hoverPt, setHoverPt] = useState<{ px: number; py: number; xVal: number; yVal: number } | null>(null);

  const multiPanel = plotConfig.multiPanel;
  const isMultiPanel = Boolean(multiPanel && multiPanel.mode !== 'single');

  const visibleSeries = useMemo(() => series.filter((s) => s.visible && s.x.length > 1), [series]);

  // Waterfall-shifted curves for single-panel overlay/waterfall
  const stackedData = useMemo(() => {
    if (visibleSeries.length === 0) return [];
    let maxSpan = 1;
    for (const s of visibleSeries) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const v of s.y) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      maxSpan = Math.max(maxSpan, hi - lo);
    }
    const stepOffset = processing.stackedOffset * maxSpan;
    return visibleSeries.map((s, idx) => ({
      ...s,
      yOffset: idx * stepOffset,
      yShifted: s.y.map((v) => v + idx * stepOffset),
      stroke: s.color || theme.palette[idx % theme.palette.length],
      strokeWidth: s.lineWidth ?? plotConfig.lineWidth,
    }));
  }, [visibleSeries, processing.stackedOffset, theme.palette, plotConfig.lineWidth]);

  const primarySeries = stackedData[0];

  const showResidualsActive = Boolean(
    !isMultiPanel &&
      plotConfig.showResiduals &&
      canPeakFit &&
      peakEnabled &&
      peakFit &&
      primarySeries &&
      peakFit.residuals.length === primarySeries.x.length
  );

  // Canvas dimensions adapt cleanly for single, residual-stacked, or multi-panel
  const dims = useMemo(() => {
    if (isMultiPanel && multiPanel) {
      if (multiPanel.mode === 'grid_2x1') return { w: 960, h: 700 };
      if (multiPanel.mode === 'grid_1x2') return { w: 960, h: 500 };
      return { w: 960, h: 660 };
    }
    const base =
      plotConfig.aspectRatio === '4:3'
        ? { w: 900, h: 675 }
        : plotConfig.aspectRatio === '16:9'
          ? { w: 960, h: 540 }
          : { w: 960, h: 600 };
    return showResidualsActive ? { w: base.w, h: base.h + 132 } : base;
  }, [isMultiPanel, multiPanel, plotConfig.aspectRatio, showResidualsActive]);

  const pad = { top: 52, right: 34, bottom: 70, left: 88 };
  const plotW = dims.w - pad.left - pad.right;
  const resGap = showResidualsActive ? 16 : 0;
  const resH = showResidualsActive ? 116 : 0;
  const mainPlotH = dims.h - pad.top - pad.bottom - resGap - resH;
  const resTop = pad.top + mainPlotH + resGap;

  // Natural single-panel data bounds
  const dataBounds = useMemo(() => {
    if (stackedData.length === 0) return { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const s of stackedData) {
      for (const xv of s.x) {
        if (xv < xMin) xMin = xv;
        if (xv > xMax) xMax = xv;
      }
      for (const yv of s.yShifted) {
        if (yv < yMin) yMin = yv;
        if (yv > yMax) yMax = yv;
      }
    }
    if (peakFit && plotConfig.showFittedCurve) {
      for (const yv of peakFit.fittedCurve) {
        if (yv < yMin) yMin = yv;
        if (yv > yMax) yMax = yv;
      }
    }
    const dx = Math.max(1e-6, xMax - xMin);
    const dy = Math.max(1e-6, yMax - yMin);
    return {
      xMin: xMin - dx * 0.02,
      xMax: xMax + dx * 0.02,
      yMin: yMin - dy * 0.07,
      yMax: yMax + dy * 0.18,
    };
  }, [stackedData, peakFit, plotConfig.showFittedCurve]);

  const bounds = zoomBox ?? dataBounds;

  const xToPx = (xv: number): number => {
    const frac = (xv - bounds.xMin) / Math.max(1e-12, bounds.xMax - bounds.xMin);
    const oriented = processing.invertX ? 1 - frac : frac;
    return pad.left + oriented * plotW;
  };

  const yToPx = (yv: number): number => {
    const frac = (yv - bounds.yMin) / Math.max(1e-12, bounds.yMax - bounds.yMin);
    return pad.top + (1 - frac) * mainPlotH;
  };

  const pxToX = (px: number): number => {
    const frac = (px - pad.left) / plotW;
    const oriented = processing.invertX ? 1 - frac : frac;
    return bounds.xMin + oriented * (bounds.xMax - bounds.xMin);
  };

  const pxToY = (py: number): number => {
    const frac = 1 - (py - pad.top) / mainPlotH;
    return bounds.yMin + frac * (bounds.yMax - bounds.yMin);
  };

  const xTicks = useMemo(() => niceTicks(bounds.xMin, bounds.xMax, 7), [bounds.xMin, bounds.xMax]);
  const yTicks = useMemo(() => niceTicks(bounds.yMin, bounds.yMax, 6), [bounds.yMin, bounds.yMax]);

  // Inset Zoom resolution
  const insetConfig = plotConfig.inset;
  const insetActive = Boolean(!isMultiPanel && insetConfig?.enabled && stackedData.length > 0);
  const resolvedInset = useMemo(() => {
    if (!insetActive || !insetConfig) return null;
    if (
      !insetConfig.autoFocusMainPeak &&
      insetConfig.xMin !== undefined &&
      insetConfig.xMax !== undefined &&
      insetConfig.yMin !== undefined &&
      insetConfig.yMax !== undefined
    ) {
      return {
        xMin: insetConfig.xMin,
        xMax: insetConfig.xMax,
        yMin: insetConfig.yMin,
        yMax: insetConfig.yMax,
        position: insetConfig.position,
      };
    }
    const auto = computeAutoInsetBounds(visibleSeries, peakFit, {
      invertX: processing.invertX,
      isDownwardPeaks: mode === 'ftir' && !processing.ftirConvertToAbs,
    });
    if (!auto) return null;
    return {
      xMin: auto.xMin,
      xMax: auto.xMax,
      yMin: auto.yMin,
      yMax: auto.yMax,
      position: insetConfig.position || auto.suggestedPosition,
    };
  }, [insetActive, insetConfig, visibleSeries, peakFit, processing.invertX, mode, processing.ftirConvertToAbs]);

  // Residual bounds
  const resLimit = useMemo(() => {
    if (!showResidualsActive || !peakFit) return 1;
    return Math.max(1e-6, peakFit.maxAbsResidual * 1.2);
  }, [showResidualsActive, peakFit]);
  const resTicks = useMemo(() => niceTicks(-resLimit, resLimit, 3), [resLimit]);
  const resYToPx = (rv: number): number => {
    const frac = (rv - -resLimit) / Math.max(1e-12, 2 * resLimit);
    return resTop + (1 - frac) * resH;
  };

  // Peak label positions with collision-avoidance tiering
  const staggeredPeakLabels = useMemo(() => {
    if (!peakFit || !plotConfig.showPeakLabels) return [];
    const isDownwardDip = mode === 'ftir' && !processing.ftirConvertToAbs;
    const raw = peakFit.peaks
      .map((pk, idx) => {
        const px = xToPx(pk.center);
        const py = yToPx(pk.height);
        return { pk, idx, px, py };
      })
      .filter((item) => item.px >= pad.left + 8 && item.px <= pad.left + plotW - 8)
      .sort((a, b) => a.px - b.px);

    const tierLastX: number[] = [-Infinity, -Infinity, -Infinity];
    return raw.map((item) => {
      let tier = 0;
      for (let tIdx = 0; tIdx < tierLastX.length; tIdx++) {
        if (item.px - tierLastX[tIdx] >= 52) {
          tier = tIdx;
          break;
        }
        tier = (tIdx + 1) % tierLastX.length;
      }
      tierLastX[tier] = item.px;
      const baseLabelY = isDownwardDip
        ? Math.min(pad.top + mainPlotH - 12, item.py + 22 + tier * 15)
        : Math.max(pad.top + 18, item.py - 20 - tier * 15);
      return { ...item, labelY: baseLabelY, isDownwardDip };
    });
  }, [peakFit, plotConfig.showPeakLabels, mode, processing.ftirConvertToAbs, bounds, mainPlotH, plotW]);

  // Mouse handlers
  const getSvgCoords = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * dims.w;
    const py = ((e.clientY - rect.top) / rect.height) * dims.h;
    return { px, py };
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isMultiPanel) return;
    const pt = getSvgCoords(e);
    if (!pt) return;
    if (pt.px >= pad.left && pt.px <= pad.left + plotW && pt.py >= pad.top && pt.py <= pad.top + mainPlotH) {
      setDragStart(pt);
      setDragCurrent(pt);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isMultiPanel) return;
    const pt = getSvgCoords(e);
    if (!pt) return;
    if (pt.px >= pad.left && pt.px <= pad.left + plotW && pt.py >= pad.top && pt.py <= pad.top + mainPlotH) {
      setHoverPt({ px: pt.px, py: pt.py, xVal: pxToX(pt.px), yVal: pxToY(pt.py) });
    } else {
      setHoverPt(null);
    }
    if (dragStart) {
      setDragCurrent({
        px: Math.max(pad.left, Math.min(pad.left + plotW, pt.px)),
        py: Math.max(pad.top, Math.min(pad.top + mainPlotH, pt.py)),
      });
    }
  };

  const handleMouseUp = () => {
    if (isMultiPanel) return;
    if (dragStart && dragCurrent) {
      const wPx = Math.abs(dragCurrent.px - dragStart.px);
      const hPx = Math.abs(dragCurrent.py - dragStart.py);

      // Click-to-Add-Peak mode
      if (addPeakMode && canPeakFit && wPx < 8 && hPx < 8) {
        onAddManualPeak(Number(pxToX(dragCurrent.px).toFixed(4)));
        setDragStart(null);
        setDragCurrent(null);
        return;
      }

      if (wPx > 14 && hPx > 14) {
        const x1 = pxToX(dragStart.px);
        const x2 = pxToX(dragCurrent.px);
        const y1 = pxToY(dragStart.py);
        const y2 = pxToY(dragCurrent.py);
        const selBox = {
          xMin: Math.min(x1, x2),
          xMax: Math.max(x1, x2),
          yMin: Math.min(y1, y2),
          yMax: Math.max(y1, y2),
        };

        if (insetDragMode && insetActive) {
          onUpdateInsetBounds({
            autoFocusMainPeak: false,
            ...selBox,
          });
        } else if (!addPeakMode) {
          setZoomBox(selBox);
        }
      }
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  const tickLen = theme.inwardTicks ? -6 : 6;
  const uid = useRef(Math.random().toString(36).slice(2, 7)).current;
  const mainClipId = `plot-clip-${uid}`;
  const resClipId = `res-clip-${uid}`;
  const insetClipId = `inset-clip-${uid}`;

  // Legend sizing & collision-aware placement (avoids Inset, peak callouts, and data curves)
  const longestLegendName = stackedData.reduce((acc, s) => Math.max(acc, s.name.length), 8);
  const legendW = Math.min(230, Math.max(176, longestLegendName * 7.6 + 48));
  const legendH =
    stackedData.length * 22 + (peakFit && peakFit.peaks.length > 0 && plotConfig.showFittedCurve ? 22 : 0) + 12;

  // Inset geometry inside main plot box
  const insetBox = useMemo(() => {
    if (!resolvedInset) return null;
    const w = Math.round(plotW * 0.34);
    const h = Math.round(mainPlotH * 0.38);
    const isLeft = resolvedInset.position === 'top-left' || resolvedInset.position === 'bottom-left';
    const isBottom = resolvedInset.position === 'bottom-left' || resolvedInset.position === 'bottom-right';
    const x = isLeft ? pad.left + 48 : pad.left + plotW - w - 14;
    const y = isBottom ? pad.top + mainPlotH - h - 26 : pad.top + 14;
    return { x, y, w, h };
  }, [resolvedInset, plotW, mainPlotH, pad.left, pad.top]);

  const legendPos = useMemo(() => {
    const rightX = pad.left + plotW - legendW - 12;
    const leftX = pad.left + 12;
    const topY = mode === 'dsc' ? pad.top + 38 : pad.top + 12;
    const botY = Math.max(pad.top + 12, pad.top + mainPlotH - legendH - 12);

    const candidates: Array<{ x: number; y: number }> = [];
    if (insetBox && resolvedInset) {
      if (resolvedInset.position === 'top-right') {
        candidates.push(
          { x: rightX, y: Math.min(botY, insetBox.y + insetBox.h + 24) },
          { x: rightX, y: botY },
          { x: leftX, y: topY },
          { x: leftX, y: botY }
        );
      } else if (resolvedInset.position === 'top-left') {
        candidates.push(
          { x: rightX, y: topY },
          { x: leftX, y: Math.min(botY, insetBox.y + insetBox.h + 24) },
          { x: rightX, y: botY },
          { x: leftX, y: botY }
        );
      } else if (resolvedInset.position === 'bottom-right') {
        candidates.push(
          { x: rightX, y: topY },
          { x: leftX, y: topY },
          { x: rightX, y: Math.max(topY, insetBox.y - legendH - 16) },
          { x: leftX, y: botY }
        );
      } else {
        candidates.push(
          { x: rightX, y: topY },
          { x: leftX, y: topY },
          { x: leftX, y: Math.max(topY, insetBox.y - legendH - 16) },
          { x: rightX, y: botY }
        );
      }
    } else {
      candidates.push(
        { x: mode === 'dsc' ? leftX : rightX, y: topY },
        { x: mode === 'dsc' ? rightX : leftX, y: topY },
        { x: rightX, y: botY },
        { x: leftX, y: botY }
      );
    }

    const boxesOverlap = (
      ax1: number,
      ay1: number,
      ax2: number,
      ay2: number,
      bx1: number,
      by1: number,
      bx2: number,
      by2: number
    ) => ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;

    let best = candidates[0];
    let bestScore = Infinity;

    for (const cand of candidates) {
      const lx1 = cand.x - 6;
      const ly1 = cand.y - 6;
      const lx2 = cand.x + legendW + 6;
      const ly2 = cand.y + legendH + 6;
      let score = 0;

      // Avoid inset box + its ticks
      if (insetBox) {
        if (
          boxesOverlap(
            lx1,
            ly1,
            lx2,
            ly2,
            insetBox.x - 38,
            insetBox.y - 6,
            insetBox.x + insetBox.w + 8,
            insetBox.y + insetBox.h + 18
          )
        ) {
          score += 100000;
        }
      }

      // Avoid peak callout labels and stems
      for (const lbl of staggeredPeakLabels) {
        const px1 = lbl.px - 32;
        const px2 = lbl.px + 32;
        const py1 = Math.min(lbl.py, lbl.labelY) - 16;
        const py2 = Math.max(lbl.py, lbl.labelY) + 6;
        if (boxesOverlap(lx1, ly1, lx2, ly2, px1, py1, px2, py2)) {
          score += 5000;
        }
      }

      // Avoid DSC top tags
      if (mode === 'dsc' && ly1 < pad.top + 36) {
        score += 2000;
      }

      // Avoid crossing actual data curves
      for (const s of stackedData) {
        const step = Math.max(1, Math.floor(s.x.length / 120));
        for (let i = 0; i < s.x.length; i += step) {
          const px = xToPx(s.x[i]);
          const py = yToPx(s.yShifted[i]);
          if (px >= lx1 && px <= lx2 && py >= ly1 && py <= ly2) {
            score += 12;
          }
        }
      }

      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    return best;
  }, [
    pad.left,
    pad.top,
    plotW,
    mainPlotH,
    legendW,
    legendH,
    mode,
    insetBox,
    resolvedInset,
    staggeredPeakLabels,
    stackedData,
    bounds,
  ]);

  const insetXToPx = (xv: number): number => {
    if (!resolvedInset || !insetBox) return 0;
    const frac = (xv - resolvedInset.xMin) / Math.max(1e-12, resolvedInset.xMax - resolvedInset.xMin);
    const oriented = processing.invertX ? 1 - frac : frac;
    return insetBox.x + oriented * insetBox.w;
  };
  const insetYToPx = (yv: number): number => {
    if (!resolvedInset || !insetBox) return 0;
    const frac = (yv - resolvedInset.yMin) / Math.max(1e-12, resolvedInset.yMax - resolvedInset.yMin);
    return insetBox.y + (1 - frac) * insetBox.h;
  };

  // Multi-panel helper renderer
  const renderMultiPanelSvgContent = () => {
    if (!multiPanel) return null;
    const { rows, cols, panels, showPanelLabels, sharedXAxis, sharedYAxis } = multiPanel;
    const outer = { top: 52, right: 26, bottom: 58, left: 78 };
    const colGap = sharedYAxis ? 42 : 64;
    const rowGap = sharedXAxis ? 36 : 52;
    const cellW = (dims.w - outer.left - outer.right - (cols - 1) * colGap) / cols;
    const cellH = (dims.h - outer.top - outer.bottom - (rows - 1) * rowGap) / rows;

    const seriesById = new Map<string, DataSeries>();
    visibleSeries.forEach((s) => seriesById.set(s.id, s));

    return (
      <>
        <rect x={0} y={0} width={dims.w} height={dims.h} fill={theme.background} />

        {/* Overall Publication Title */}
        <text
          x={outer.left + (dims.w - outer.left - outer.right) / 2}
          y={30}
          textAnchor="middle"
          fill={theme.textColor}
          fontSize={plotConfig.fontSize + 4}
          fontWeight="700"
        >
          {plotConfig.title}
        </text>

        {/* Shared Outer Axis Titles */}
        <text
          x={outer.left + (dims.w - outer.left - outer.right) / 2}
          y={dims.h - 14}
          textAnchor="middle"
          fill={theme.textColor}
          fontSize={plotConfig.fontSize + 1}
          fontWeight="600"
        >
          {plotConfig.xLabel}
        </text>
        <text
          transform={`translate(22, ${outer.top + (dims.h - outer.top - outer.bottom) / 2}) rotate(-90)`}
          textAnchor="middle"
          fill={theme.textColor}
          fontSize={plotConfig.fontSize + 1}
          fontWeight="600"
        >
          {plotConfig.yLabel}
        </text>

        {panels.map((slot, idx) => {
          const r = Math.floor(idx / cols);
          const c = idx % cols;
          const cx = outer.left + c * (cellW + colGap);
          const cy = outer.top + r * (cellH + rowGap);
          const slotSeries = slot.seriesIds
            .map((id) => seriesById.get(id))
            .filter((s): s is DataSeries => Boolean(s && s.x.length > 1));

          // Compute clean bounds per slot
          let sxMin = 0;
          let sxMax = 100;
          let syMin = 0;
          let syMax = 100;
          if (slotSeries.length > 0) {
            sxMin = Infinity;
            sxMax = -Infinity;
            syMin = Infinity;
            syMax = -Infinity;
            for (const s of slotSeries) {
              for (const xv of s.x) {
                if (xv < sxMin) sxMin = xv;
                if (xv > sxMax) sxMax = xv;
              }
              for (const yv of s.y) {
                if (yv < syMin) syMin = yv;
                if (yv > syMax) syMax = yv;
              }
            }
            const dx = Math.max(1e-6, sxMax - sxMin);
            const dy = Math.max(1e-6, syMax - syMin);
            sxMin -= dx * 0.02;
            sxMax += dx * 0.02;
            syMin -= dy * 0.08;
            syMax += dy * 0.2;
          }

          const sxToPx = (xv: number) => {
            const frac = (xv - sxMin) / Math.max(1e-12, sxMax - sxMin);
            const oriented = processing.invertX ? 1 - frac : frac;
            return cx + oriented * cellW;
          };
          const syToPx = (yv: number) => {
            const frac = (yv - syMin) / Math.max(1e-12, syMax - syMin);
            return cy + (1 - frac) * cellH;
          };

          const sXTicks = niceTicks(sxMin, sxMax, 5);
          const sYTicks = niceTicks(syMin, syMax, 4);
          const pClipId = `mp-clip-${uid}-${idx}`;
          const showXNums = !sharedXAxis || r === rows - 1;
          const showYNums = !sharedYAxis || c === 0;

          return (
            <g key={`panel-${idx}`}>
              <defs>
                <clipPath id={pClipId}>
                  <rect x={cx} y={cy} width={cellW} height={cellH} />
                </clipPath>
              </defs>

              <rect x={cx} y={cy} width={cellW} height={cellH} fill={theme.plotBg} />

              {/* Grid */}
              {plotConfig.showGrid && (
                <g stroke={theme.gridColor} strokeDasharray="3 3" strokeWidth={0.8}>
                  {sXTicks.map((xv) => {
                    const px = sxToPx(xv);
                    return <line key={`gx-${xv}`} x1={px} y1={cy} x2={px} y2={cy + cellH} />;
                  })}
                  {sYTicks.map((yv) => {
                    const py = syToPx(yv);
                    return <line key={`gy-${yv}`} x1={cx} y1={py} x2={cx + cellW} y2={py} />;
                  })}
                </g>
              )}

              {/* Curves */}
              <g clipPath={`url(#${pClipId})`}>
                {slotSeries.map((s, sLocalIdx) => {
                  const globalIdx = visibleSeries.findIndex((vs) => vs.id === s.id);
                  const colorIdx = globalIdx >= 0 ? globalIdx : idx + sLocalIdx;
                  const stroke = s.color || theme.palette[colorIdx % theme.palette.length];
                  const lw = s.lineWidth ?? plotConfig.lineWidth;
                  return (
                    <g key={`mp-s-${s.id}`}>
                      <path
                        d={buildPolylinePath(s.x, s.y, sxToPx, syToPx)}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={lw}
                        strokeDasharray={getStrokeDasharray(s.lineStyle)}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                      {renderSeriesMarkers(
                        s.x,
                        s.y,
                        s.marker,
                        stroke,
                        theme.plotBg,
                        sxToPx,
                        syToPx,
                        `mp-${idx}-${s.id}`,
                        3.0
                      )}
                    </g>
                  );
                })}
              </g>

              {/* Empty slot message if < slot count curves */}
              {slotSeries.length === 0 && (
                <text
                  x={cx + cellW / 2}
                  y={cy + cellH / 2}
                  textAnchor="middle"
                  fill={theme.subTextColor}
                  fontSize={12}
                >
                  {lang === 'zh' ? `空子图 ${slot.label}（再添加曲线即可填充）` : `Empty Slot ${slot.label}`}
                </text>
              )}

              {/* Panel Frame */}
              <g stroke={theme.axisColor} strokeWidth={1.4} fill="none">
                {theme.boxBorder ? (
                  <rect x={cx} y={cy} width={cellW} height={cellH} />
                ) : (
                  <>
                    <line x1={cx} y1={cy + cellH} x2={cx + cellW} y2={cy + cellH} />
                    <line x1={cx} y1={cy} x2={cx} y2={cy + cellH} />
                  </>
                )}
              </g>

              {/* Ticks */}
              <g fontSize={Math.max(10, plotConfig.fontSize - 3)} fill={theme.textColor}>
                {sXTicks.map((xv) => {
                  const px = sxToPx(xv);
                  if (px < cx + 1 || px > cx + cellW - 1) return null;
                  return (
                    <g key={`pxt-${xv}`}>
                      <line
                        x1={px}
                        y1={cy + cellH}
                        x2={px}
                        y2={cy + cellH + (theme.inwardTicks ? -5 : 5)}
                        stroke={theme.axisColor}
                        strokeWidth={1.1}
                      />
                      {showXNums && (
                        <text x={px} y={cy + cellH + 17} textAnchor="middle">
                          {formatTick(xv)}
                        </text>
                      )}
                    </g>
                  );
                })}
                {sYTicks.map((yv) => {
                  const py = syToPx(yv);
                  if (py < cy + 1 || py > cy + cellH - 1) return null;
                  return (
                    <g key={`pyt-${yv}`}>
                      <line
                        x1={cx}
                        y1={py}
                        x2={cx - (theme.inwardTicks ? -5 : 5)}
                        y2={py}
                        stroke={theme.axisColor}
                        strokeWidth={1.1}
                      />
                      {showYNums && (
                        <text x={cx - 9} y={py + 4} textAnchor="end">
                          {formatTick(yv)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>

              {/* Panel (a)(b)(c)(d) Badge & Curve Title */}
              {showPanelLabels && (
                <g transform={`translate(${cx + 10}, ${cy + 10})`}>
                  <rect
                    x={0}
                    y={0}
                    width={32}
                    height={21}
                    rx={4}
                    fill={theme.background}
                    fillOpacity={0.88}
                  />
                  <text
                    x={16}
                    y={15}
                    textAnchor="middle"
                    fill={theme.textColor}
                    fontSize={plotConfig.fontSize + 1}
                    fontWeight="700"
                  >
                    {slot.label}
                  </text>
                </g>
              )}

              {slotSeries.length > 0 && (
                <g transform={`translate(${cx + cellW - 10}, ${cy + 10})`}>
                  {(() => {
                    const labelText =
                      slotSeries.length === 1
                        ? slotSeries[0].name
                        : slotSeries.map((s) => s.name).join(' / ');
                    const clipped = labelText.length > 26 ? `${labelText.slice(0, 25)}…` : labelText;
                    const pillW = Math.min(cellW - 58, Math.max(84, clipped.length * 7.8 + 18));
                    const primaryColor =
                      slotSeries[0].color ||
                      theme.palette[
                        (visibleSeries.findIndex((vs) => vs.id === slotSeries[0].id) >= 0
                          ? visibleSeries.findIndex((vs) => vs.id === slotSeries[0].id)
                          : idx) % theme.palette.length
                      ];
                    return (
                      <>
                        <rect
                          x={-pillW}
                          y={0}
                          width={pillW}
                          height={21}
                          rx={4}
                          fill={theme.background}
                          fillOpacity={0.86}
                          stroke={theme.gridColor}
                          strokeWidth={0.8}
                        />
                        <circle cx={-pillW + 10} cy={10.5} r={3.5} fill={primaryColor} />
                        <text
                          x={-8}
                          y={14.5}
                          textAnchor="end"
                          fill={theme.textColor}
                          fontSize={11}
                          fontWeight="600"
                        >
                          {clipped}
                        </text>
                      </>
                    );
                  })()}
                </g>
              )}
            </g>
          );
        })}
      </>
    );
  };

  return (
    <div className="relative flex flex-col">
      {/* Studio Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-200 bg-white">
        {/* Left: Interactive Plot Tools */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!isMultiPanel && canPeakFit && (
            <button
              type="button"
              onClick={onToggleAddPeakMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                addPeakMode
                  ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              {ui.manualPeakBtn}
            </button>
          )}

          {!isMultiPanel && canPeakFit && (
            <button
              type="button"
              onClick={onToggleResiduals}
              disabled={!peakEnabled || !peakFit}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                plotConfig.showResiduals && peakEnabled
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              {lang === 'zh' ? '误差残差图' : 'Residuals'}
            </button>
          )}

          {!isMultiPanel && (
            <button
              type="button"
              onClick={onToggleInset}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                insetConfig?.enabled
                  ? 'bg-cyan-600 text-white border-cyan-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
              {lang === 'zh' ? '画中画放大' : 'Inset Zoom'}
            </button>
          )}

          {!isMultiPanel && insetConfig?.enabled && (
            <>
              <button
                type="button"
                onClick={onToggleInsetDragMode}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                  insetDragMode
                    ? 'bg-cyan-50 text-cyan-800 border-cyan-400 ring-1 ring-cyan-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
                title={ui.insetDragTip}
              >
                <ScanSearch className="w-3.5 h-3.5" />
                {lang === 'zh' ? '拖选放大范围' : 'Select Inset'}
              </button>
              {!insetConfig.autoFocusMainPeak && (
                <button
                  type="button"
                  onClick={() => onUpdateInsetBounds({ autoFocusMainPeak: true })}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-50 text-cyan-700 hover:bg-cyan-100 text-[11px] font-medium cursor-pointer"
                >
                  {lang === 'zh' ? '自动主峰' : 'Auto Peak'}
                </button>
              )}
            </>
          )}

          {!isMultiPanel && zoomBox && (
            <button
              type="button"
              onClick={() => setZoomBox(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {ui.resetZoom}
            </button>
          )}
        </div>

        {/* Right: Multi-Panel Layout Switcher + Data Table Drawer Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200/80"
            role="group"
            aria-label={ui.layoutSectionLabel}
          >
            <button
              type="button"
              onClick={() => {
                setZoomBox(null);
                onSelectLayoutMode('single');
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                layoutModeKey === 'single'
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Crosshair className="w-3 h-3" />
              {lang === 'zh' ? '单图' : 'Overlay'}
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomBox(null);
                onSelectLayoutMode('waterfall');
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                layoutModeKey === 'waterfall'
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3 h-3" />
              {lang === 'zh' ? '瀑布' : 'Stack'}
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomBox(null);
                onSelectLayoutMode('grid_2x1');
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                layoutModeKey === 'grid_2x1'
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Rows2 className="w-3 h-3" />
              2×1
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomBox(null);
                onSelectLayoutMode('grid_1x2');
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                layoutModeKey === 'grid_1x2'
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              1×2
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomBox(null);
                onSelectLayoutMode('grid_2x2');
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                layoutModeKey === 'grid_2x2'
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Grid2X2 className="w-3 h-3" />
              2×2
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTableDrawer}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
              tableDrawerOpen
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-300'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            {ui.dataTableBtn}
          </button>
        </div>
      </div>

      {/* Live Tip & Coordinate Readout Strip */}
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-slate-200/70 bg-slate-50/80 text-[11px] text-slate-500">
        <span className={addPeakMode ? 'text-amber-700 font-semibold' : insetDragMode ? 'text-cyan-700 font-semibold' : ''}>
          {addPeakMode
            ? ui.manualPeakActiveTip
            : insetDragMode && insetActive
              ? ui.insetDragTip
              : isMultiPanel
                ? lang === 'zh'
                  ? '论文多子图排版模式：已自动编号 (a)(b)... 可直接导出高清矢量 SVG 或 600DPI PNG'
                  : 'Publication multi-panel layout active — ready for vector SVG or 600DPI PNG export'
                : ui.zoomTip}
        </span>
        {hoverPt && !isMultiPanel && (
          <span className="font-mono bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded shrink-0 ml-2">
            X: {hoverPt.xVal.toFixed(2)} &nbsp;|&nbsp; Y: {hoverPt.yVal.toFixed(2)}
          </span>
        )}
      </div>

      {/* SVG Canvas Viewport */}
      <div className="p-3 sm:p-4 flex justify-center items-center bg-slate-100/60">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          className={`w-auto max-w-full max-h-[540px] rounded-lg shadow-sm border border-slate-200/90 select-none ${
            isMultiPanel ? 'cursor-default' : addPeakMode ? 'cursor-cell' : 'cursor-crosshair'
          }`}
          style={{
            aspectRatio: `${dims.w} / ${dims.h}`,
            background: theme.background,
            fontFamily: theme.fontFamily,
          }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            setHoverPt(null);
            setDragStart(null);
            setDragCurrent(null);
          }}
          onDoubleClick={() => {
            if (!addPeakMode && !isMultiPanel) setZoomBox(null);
          }}
        >
          {isMultiPanel ? (
            renderMultiPanelSvgContent()
          ) : (
            <>
              <defs>
                <clipPath id={mainClipId}>
                  <rect x={pad.left} y={pad.top} width={plotW} height={mainPlotH} />
                </clipPath>
                <clipPath id={resClipId}>
                  <rect x={pad.left} y={resTop} width={plotW} height={resH} />
                </clipPath>
                {insetBox && (
                  <clipPath id={insetClipId}>
                    <rect x={insetBox.x} y={insetBox.y} width={insetBox.w} height={insetBox.h} />
                  </clipPath>
                )}
              </defs>

              {/* Canvas & Plot Background */}
              <rect x={0} y={0} width={dims.w} height={dims.h} fill={theme.background} />
              <rect x={pad.left} y={pad.top} width={plotW} height={mainPlotH} fill={theme.plotBg} />

              {/* Grid Lines */}
              {plotConfig.showGrid && (
                <g stroke={theme.gridColor} strokeDasharray="4 4" strokeWidth={0.9}>
                  {xTicks.map((xv) => {
                    const px = xToPx(xv);
                    return <line key={`gx-${xv}`} x1={px} y1={pad.top} x2={px} y2={pad.top + mainPlotH} />;
                  })}
                  {yTicks.map((yv) => {
                    const py = yToPx(yv);
                    return <line key={`gy-${yv}`} x1={pad.left} y1={py} x2={pad.left + plotW} y2={py} />;
                  })}
                </g>
              )}

              {/* Clipped Main Curves & Scientific Overlays */}
              <g clipPath={`url(#${mainClipId})`}>
                {/* Sub-Peak Shaded Areas */}
                {primarySeries &&
                  peakFit &&
                  plotConfig.showSubPeaks &&
                  peakFit.componentCurves.map((compY, idx) => (
                    <path
                      key={`subpeak-${idx}`}
                      d={buildSubPeakAreaPath(primarySeries.x, compY, peakFit.baselineCurve, xToPx, yToPx)}
                      fill={theme.subPeakColors[idx % theme.subPeakColors.length]}
                      fillOpacity={theme.id === 'dark_talk' ? 0.28 : 0.22}
                      stroke={theme.subPeakColors[idx % theme.subPeakColors.length]}
                      strokeWidth={1.3}
                      strokeOpacity={0.85}
                    />
                  ))}

                {/* Baseline Overlay */}
                {primarySeries && peakFit && plotConfig.showBaseline && (
                  <path
                    d={buildPolylinePath(primarySeries.x, peakFit.baselineCurve, xToPx, yToPx)}
                    fill="none"
                    stroke={theme.baselineColor}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                  />
                )}

                {/* Experimental Curves (with per-series color, lineStyle, lineWidth & marker) */}
                {stackedData.map((s) => (
                  <g key={s.id}>
                    <path
                      d={buildPolylinePath(s.x, s.yShifted, xToPx, yToPx)}
                      fill="none"
                      stroke={s.stroke}
                      strokeWidth={s.strokeWidth}
                      strokeDasharray={getStrokeDasharray(s.lineStyle)}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {renderSeriesMarkers(
                      s.x,
                      s.yShifted,
                      s.marker,
                      s.stroke,
                      theme.plotBg,
                      xToPx,
                      yToPx,
                      `main-${s.id}`,
                      3.4
                    )}
                  </g>
                ))}

                {/* Total Fitted Curve */}
                {primarySeries && peakFit && peakFit.peaks.length > 0 && plotConfig.showFittedCurve && (
                  <path
                    d={buildPolylinePath(primarySeries.x, peakFit.fittedCurve, xToPx, yToPx)}
                    fill="none"
                    stroke={theme.fitColor}
                    strokeWidth={Math.max(1.8, plotConfig.lineWidth * 0.9)}
                    strokeDasharray="6 3"
                  />
                )}

                {/* Inset Source Region Dashed Highlight on Main Plot */}
                {resolvedInset && (
                  <rect
                    x={Math.min(xToPx(resolvedInset.xMin), xToPx(resolvedInset.xMax))}
                    y={Math.min(yToPx(resolvedInset.yMax), yToPx(resolvedInset.yMin))}
                    width={Math.max(4, Math.abs(xToPx(resolvedInset.xMax) - xToPx(resolvedInset.xMin)))}
                    height={Math.max(4, Math.abs(yToPx(resolvedInset.yMin) - yToPx(resolvedInset.yMax)))}
                    fill={theme.palette[0]}
                    fillOpacity={0.03}
                    stroke={theme.palette[0]}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                    strokeOpacity={0.36}
                  />
                )}

                {/* Tensile Mode Overlays */}
                {mode === 'tensile' && tensile && primarySeries && (
                  <g>
                    {(() => {
                      const x1 = tensile.elasticStrainStart;
                      const x2 = Math.min(bounds.xMax, tensile.elasticStrainEnd * 1.45);
                      const y1 = tensile.elasticSlope * x1 + tensile.elasticIntercept;
                      const y2 = tensile.elasticSlope * x2 + tensile.elasticIntercept;
                      return (
                        <line
                          x1={xToPx(x1)}
                          y1={yToPx(y1)}
                          x2={xToPx(x2)}
                          y2={yToPx(y2)}
                          stroke="#E11D48"
                          strokeWidth={2}
                          strokeDasharray="6 4"
                        />
                      );
                    })()}

                    {tensile.yieldStrengthMPa !== null && tensile.yieldStrainPercent !== null && (
                      <>
                        <line
                          x1={xToPx(Math.max(0, -tensile.elasticIntercept / tensile.elasticSlope + 0.2))}
                          y1={yToPx(0)}
                          x2={xToPx(tensile.yieldStrainPercent)}
                          y2={yToPx(tensile.yieldStrengthMPa)}
                          stroke="#F59E0B"
                          strokeWidth={1.6}
                          strokeDasharray="4 3"
                        />
                        <circle
                          cx={xToPx(tensile.yieldStrainPercent)}
                          cy={yToPx(tensile.yieldStrengthMPa)}
                          r={5}
                          fill="#F59E0B"
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                        />
                        <text
                          x={Math.min(pad.left + plotW - 145, xToPx(tensile.yieldStrainPercent) + 10)}
                          y={Math.min(pad.top + mainPlotH - 10, yToPx(tensile.yieldStrengthMPa) + 16)}
                          fill={theme.textColor}
                          fontSize={12}
                          fontWeight="600"
                        >
                          {lang === 'zh' ? '0.2% 屈服' : '0.2% Yield'}: {tensile.yieldStrengthMPa.toFixed(1)} MPa
                        </text>
                      </>
                    )}

                    <circle
                      cx={xToPx(tensile.utsStrainPercent)}
                      cy={yToPx(tensile.utsMPa)}
                      r={5.5}
                      fill="#E11D48"
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                    <text
                      x={Math.max(
                        pad.left + 72,
                        Math.min(pad.left + plotW - 72, xToPx(tensile.utsStrainPercent))
                      )}
                      y={Math.max(pad.top + 18, yToPx(tensile.utsMPa) - 12)}
                      textAnchor="middle"
                      fill={theme.textColor}
                      fontSize={12}
                      fontWeight="700"
                    >
                      {lang === 'zh' ? '最高抗拉' : 'UTS'}: {tensile.utsMPa.toFixed(1)} MPa
                    </text>
                  </g>
                )}

                {/* DSC Mode Overlays with collision-aware badge rows */}
                {mode === 'dsc' && dsc && (
                  <g>
                    {(() => {
                      const items: Array<{ key: string; temp: number; label: string; color: string; w: number }> = [];
                      if (dsc.tgC !== null)
                        items.push({ key: 'tg', temp: dsc.tgC, label: `Tg = ${dsc.tgC.toFixed(1)}°C`, color: '#0EA5E9', w: 94 });
                      if (dsc.tcC !== null)
                        items.push({ key: 'tc', temp: dsc.tcC, label: `Tc = ${dsc.tcC.toFixed(1)}°C`, color: '#10B981', w: 96 });
                      if (dsc.tmC !== null)
                        items.push({ key: 'tm', temp: dsc.tmC, label: `Tm = ${dsc.tmC.toFixed(1)}°C`, color: '#E11D48', w: 100 });
                      items.sort((a, b) => xToPx(a.temp) - xToPx(b.temp));
                      let prevRight = -Infinity;
                      let row = 0;
                      return items.map((it) => {
                        const px = Math.max(pad.left + it.w / 2 + 4, Math.min(pad.left + plotW - it.w / 2 - 4, xToPx(it.temp)));
                        if (px - it.w / 2 < prevRight + 8) row = (row + 1) % 2;
                        else row = 0;
                        prevRight = px + it.w / 2;
                        const badgeY = pad.top + 8 + row * 26;
                        const rawX = xToPx(it.temp);
                        return (
                          <g key={it.key}>
                            <line
                              x1={rawX}
                              y1={badgeY + 22}
                              x2={rawX}
                              y2={pad.top + mainPlotH}
                              stroke={it.color}
                              strokeWidth={1.6}
                              strokeDasharray="5 4"
                            />
                            <rect x={px - it.w / 2} y={badgeY} width={it.w} height={22} rx={4} fill={it.color} />
                            <text
                              x={px}
                              y={badgeY + 15}
                              textAnchor="middle"
                              fill="#FFFFFF"
                              fontSize={11.5}
                              fontWeight="700"
                            >
                              {it.label}
                            </text>
                          </g>
                        );
                      });
                    })()}
                  </g>
                )}

                {/* Peak Callout Labels with Staggered Collision Avoidance */}
                {staggeredPeakLabels.map(({ pk, idx, px, py, labelY, isDownwardDip }) => {
                  const col = theme.subPeakColors[idx % theme.subPeakColors.length];
                  return (
                    <g key={`pk-lbl-${pk.id}`}>
                      <line
                        x1={px}
                        y1={isDownwardDip ? py + 4 : py - 4}
                        x2={px}
                        y2={isDownwardDip ? labelY - 12 : labelY + 5}
                        stroke={col}
                        strokeWidth={1.1}
                        strokeDasharray="2 2"
                      />
                      <circle
                        cx={px}
                        cy={py}
                        r={pk.isManual ? 4.4 : 3.5}
                        fill={pk.isManual ? '#F59E0B' : col}
                        stroke={theme.background}
                        strokeWidth={1.2}
                      />
                      <text
                        x={px}
                        y={labelY}
                        textAnchor="middle"
                        fill={theme.textColor}
                        fontSize={11.5}
                        fontWeight="700"
                      >
                        {pk.isManual ? '★ ' : ''}
                        {pk.center.toFixed(mode === 'ftir' ? 0 : 2)}
                        {mode === 'xrd' ? '°' : ''}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Main Plot Axes Frame */}
              <g stroke={theme.axisColor} strokeWidth={1.6} fill="none">
                {theme.boxBorder ? (
                  <rect x={pad.left} y={pad.top} width={plotW} height={mainPlotH} />
                ) : (
                  <>
                    <line x1={pad.left} y1={pad.top + mainPlotH} x2={pad.left + plotW} y2={pad.top + mainPlotH} />
                    <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + mainPlotH} />
                  </>
                )}
              </g>

              {/* Main X Axis Ticks (hide tick numbers if residual plot sits immediately below) */}
              <g fontSize={Math.max(11, plotConfig.fontSize - 2)} fill={theme.textColor}>
                {xTicks.map((xv) => {
                  const px = xToPx(xv);
                  if (px < pad.left - 1 || px > pad.left + plotW + 1) return null;
                  return (
                    <g key={`xt-${xv}`}>
                      <line
                        x1={px}
                        y1={pad.top + mainPlotH}
                        x2={px}
                        y2={pad.top + mainPlotH + (showResidualsActive ? -5 : tickLen)}
                        stroke={theme.axisColor}
                        strokeWidth={1.3}
                      />
                      {theme.boxBorder && (
                        <line
                          x1={px}
                          y1={pad.top}
                          x2={px}
                          y2={pad.top - tickLen}
                          stroke={theme.axisColor}
                          strokeWidth={1.2}
                        />
                      )}
                      {!showResidualsActive && (
                        <text x={px} y={pad.top + mainPlotH + 20} textAnchor="middle">
                          {formatTick(xv)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>

              {/* Main Y Axis Ticks */}
              <g fontSize={Math.max(11, plotConfig.fontSize - 2)} fill={theme.textColor}>
                {yTicks.map((yv) => {
                  const py = yToPx(yv);
                  if (py < pad.top - 1 || py > pad.top + mainPlotH + 1) return null;
                  return (
                    <g key={`yt-${yv}`}>
                      <line
                        x1={pad.left}
                        y1={py}
                        x2={pad.left - tickLen}
                        y2={py}
                        stroke={theme.axisColor}
                        strokeWidth={1.3}
                      />
                      {theme.boxBorder && (
                        <line
                          x1={pad.left + plotW}
                          y1={py}
                          x2={pad.left + plotW + tickLen}
                          y2={py}
                          stroke={theme.axisColor}
                          strokeWidth={1.2}
                        />
                      )}
                      <text x={pad.left - 12} y={py + 4} textAnchor="end">
                        {formatTick(yv)}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Inset Zoom Box (画中画局部放大) */}
              {insetActive && resolvedInset && insetBox && (
                <g>
                  <rect
                    x={insetBox.x - 1}
                    y={insetBox.y - 1}
                    width={insetBox.w + 2}
                    height={insetBox.h + 2}
                    fill={theme.background}
                    fillOpacity={0.94}
                    stroke={theme.axisColor}
                    strokeWidth={1.3}
                    rx={2}
                  />
                  <rect x={insetBox.x} y={insetBox.y} width={insetBox.w} height={insetBox.h} fill={theme.plotBg} />
                  <g clipPath={`url(#${insetClipId})`}>
                    {primarySeries &&
                      peakFit &&
                      plotConfig.showSubPeaks &&
                      peakFit.componentCurves.map((compY, idx) => (
                        <path
                          key={`in-sub-${idx}`}
                          d={buildSubPeakAreaPath(
                            primarySeries.x,
                            compY,
                            peakFit.baselineCurve,
                            insetXToPx,
                            insetYToPx
                          )}
                          fill={theme.subPeakColors[idx % theme.subPeakColors.length]}
                          fillOpacity={0.22}
                          stroke={theme.subPeakColors[idx % theme.subPeakColors.length]}
                          strokeWidth={1.1}
                        />
                      ))}
                    {primarySeries && peakFit && plotConfig.showBaseline && (
                      <path
                        d={buildPolylinePath(primarySeries.x, peakFit.baselineCurve, insetXToPx, insetYToPx)}
                        fill="none"
                        stroke={theme.baselineColor}
                        strokeWidth={1.2}
                        strokeDasharray="4 3"
                      />
                    )}
                    {stackedData.map((s) => (
                      <g key={`in-s-${s.id}`}>
                        <path
                          d={buildPolylinePath(s.x, s.yShifted, insetXToPx, insetYToPx)}
                          fill="none"
                          stroke={s.stroke}
                          strokeWidth={Math.max(1.4, s.strokeWidth * 0.85)}
                          strokeDasharray={getStrokeDasharray(s.lineStyle)}
                        />
                        {renderSeriesMarkers(
                          s.x,
                          s.yShifted,
                          s.marker,
                          s.stroke,
                          theme.plotBg,
                          insetXToPx,
                          insetYToPx,
                          `in-${s.id}`,
                          2.6
                        )}
                      </g>
                    ))}
                    {primarySeries && peakFit && peakFit.peaks.length > 0 && plotConfig.showFittedCurve && (
                      <path
                        d={buildPolylinePath(primarySeries.x, peakFit.fittedCurve, insetXToPx, insetYToPx)}
                        fill="none"
                        stroke={theme.fitColor}
                        strokeWidth={1.6}
                        strokeDasharray="5 2.5"
                      />
                    )}
                  </g>
                  {/* Inset Ticks & Label */}
                  <g fontSize={9.5} fill={theme.subTextColor}>
                    {niceTicks(resolvedInset.xMin, resolvedInset.xMax, 3).map((xv) => {
                      const px = insetXToPx(xv);
                      if (px < insetBox.x + 8 || px > insetBox.x + insetBox.w - 8) return null;
                      return (
                        <g key={`in-xt-${xv}`}>
                          <line
                            x1={px}
                            y1={insetBox.y + insetBox.h}
                            x2={px}
                            y2={insetBox.y + insetBox.h - 4}
                            stroke={theme.axisColor}
                            strokeWidth={1}
                          />
                          <text x={px} y={insetBox.y + insetBox.h + 12} textAnchor="middle">
                            {formatTick(xv)}
                          </text>
                        </g>
                      );
                    })}
                    {niceTicks(resolvedInset.yMin, resolvedInset.yMax, 3).map((yv) => {
                      const py = insetYToPx(yv);
                      if (py < insetBox.y + 8 || py > insetBox.y + insetBox.h - 8) return null;
                      return (
                        <g key={`in-yt-${yv}`}>
                          <line
                            x1={insetBox.x}
                            y1={py}
                            x2={insetBox.x + 4}
                            y2={py}
                            stroke={theme.axisColor}
                            strokeWidth={1}
                          />
                          <text x={insetBox.x - 4} y={py + 3} textAnchor="end">
                            {formatTick(yv)}
                          </text>
                        </g>
                      );
                    })}
                    <text
                      x={insetBox.x + 7}
                      y={insetBox.y + 13}
                      fill={theme.textColor}
                      fontSize={10}
                      fontWeight="700"
                    >
                      {lang === 'zh' ? '局部放大' : 'Inset'}
                    </text>
                  </g>
                </g>
              )}

              {/* Bottom Residual Subplot (分峰误差残差图) */}
              {showResidualsActive && peakFit && primarySeries && (
                <g>
                  <rect x={pad.left} y={resTop} width={plotW} height={resH} fill={theme.plotBg} />
                  {plotConfig.showGrid && (
                    <g stroke={theme.gridColor} strokeDasharray="4 4" strokeWidth={0.8}>
                      {xTicks.map((xv) => {
                        const px = xToPx(xv);
                        return <line key={`rgx-${xv}`} x1={px} y1={resTop} x2={px} y2={resTop + resH} />;
                      })}
                    </g>
                  )}
                  <g clipPath={`url(#${resClipId})`}>
                    {/* Zero reference line */}
                    <line
                      x1={pad.left}
                      y1={resYToPx(0)}
                      x2={pad.left + plotW}
                      y2={resYToPx(0)}
                      stroke={theme.subTextColor}
                      strokeWidth={1.1}
                      strokeDasharray="4 3"
                    />
                    <path
                      d={buildPolylinePath(primarySeries.x, peakFit.residuals, xToPx, resYToPx)}
                      fill="none"
                      stroke={theme.fitColor}
                      strokeWidth={1.5}
                      strokeLinejoin="round"
                    />
                  </g>
                  {/* Residual Frame */}
                  <g stroke={theme.axisColor} strokeWidth={1.5} fill="none">
                    {theme.boxBorder ? (
                      <rect x={pad.left} y={resTop} width={plotW} height={resH} />
                    ) : (
                      <>
                        <line x1={pad.left} y1={resTop + resH} x2={pad.left + plotW} y2={resTop + resH} />
                        <line x1={pad.left} y1={resTop} x2={pad.left} y2={resTop + resH} />
                      </>
                    )}
                  </g>
                  {/* Shared X Axis Ticks under Residual Subplot */}
                  <g fontSize={Math.max(11, plotConfig.fontSize - 2)} fill={theme.textColor}>
                    {xTicks.map((xv) => {
                      const px = xToPx(xv);
                      if (px < pad.left - 1 || px > pad.left + plotW + 1) return null;
                      return (
                        <g key={`rxt-${xv}`}>
                          <line
                            x1={px}
                            y1={resTop + resH}
                            x2={px}
                            y2={resTop + resH + tickLen}
                            stroke={theme.axisColor}
                            strokeWidth={1.3}
                          />
                          <text x={px} y={resTop + resH + 20} textAnchor="middle">
                            {formatTick(xv)}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                  {/* Residual Y Ticks */}
                  <g fontSize={Math.max(10, plotConfig.fontSize - 3)} fill={theme.textColor}>
                    {resTicks.map((rv) => {
                      const py = resYToPx(rv);
                      if (py < resTop + 2 || py > resTop + resH - 2) return null;
                      return (
                        <g key={`ryt-${rv}`}>
                          <line
                            x1={pad.left}
                            y1={py}
                            x2={pad.left - tickLen}
                            y2={py}
                            stroke={theme.axisColor}
                            strokeWidth={1.2}
                          />
                          <text x={pad.left - 10} y={py + 3.5} textAnchor="end">
                            {formatTick(rv)}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                  {/* Residual Y Label & Stats Pill */}
                  <text
                    transform={`translate(24, ${resTop + resH / 2}) rotate(-90)`}
                    textAnchor="middle"
                    fill={theme.subTextColor}
                    fontSize={Math.max(10.5, plotConfig.fontSize - 1.5)}
                    fontWeight="600"
                  >
                    {lang === 'zh' ? '残差' : 'Residual'}
                  </text>
                  <text
                    x={pad.left + plotW - 10}
                    y={resTop + 15}
                    textAnchor="end"
                    fill={theme.subTextColor}
                    fontSize={10.5}
                    fontWeight="600"
                  >
                    {ui.residualStdLabel} = {peakFit.residualStd.toFixed(2)} | max|Δ| = {peakFit.maxAbsResidual.toFixed(2)}
                  </text>
                </g>
              )}

              {/* Axis Titles & Main Title */}
              <text
                x={pad.left + plotW / 2}
                y={30}
                textAnchor="middle"
                fill={theme.textColor}
                fontSize={plotConfig.fontSize + 4}
                fontWeight="700"
              >
                {plotConfig.title}
              </text>
              <text
                x={pad.left + plotW / 2}
                y={dims.h - 16}
                textAnchor="middle"
                fill={theme.textColor}
                fontSize={plotConfig.fontSize + 1}
                fontWeight="600"
              >
                {plotConfig.xLabel}
              </text>
              <text
                transform={`translate(24, ${pad.top + mainPlotH / 2}) rotate(-90)`}
                textAnchor="middle"
                fill={theme.textColor}
                fontSize={plotConfig.fontSize + 1}
                fontWeight="600"
              >
                {plotConfig.yLabel}
              </text>

              {/* Legend (automatically dodges Inset Box) */}
              {plotConfig.showLegend && stackedData.length > 0 && (
                <g transform={`translate(${legendPos.x}, ${legendPos.y})`}>
                  <rect
                    x={0}
                    y={0}
                    width={legendW}
                    height={legendH}
                    rx={6}
                    fill={theme.background}
                    fillOpacity={0.9}
                    stroke={theme.gridColor}
                    strokeWidth={1}
                  />
                  {stackedData.map((s, idx) => (
                    <g key={`leg-${s.id}`} transform={`translate(10, ${17 + idx * 22})`}>
                      <line
                        x1={0}
                        y1={0}
                        x2={24}
                        y2={0}
                        stroke={s.stroke}
                        strokeWidth={Math.min(3.5, s.strokeWidth)}
                        strokeDasharray={getStrokeDasharray(s.lineStyle)}
                      />
                      {s.marker &&
                        s.marker !== 'none' &&
                        renderMarkerSymbol(s.marker, 12, 0, s.stroke, theme.plotBg, 3.2, `leg-m-${s.id}`)}
                      <text x={32} y={4} fill={theme.textColor} fontSize={11.5} fontWeight="500">
                        {s.name.length > 22 ? s.name.slice(0, 21) + '…' : s.name}
                      </text>
                    </g>
                  ))}
                  {peakFit && peakFit.peaks.length > 0 && plotConfig.showFittedCurve && (
                    <g transform={`translate(10, ${17 + stackedData.length * 22})`}>
                      <line
                        x1={0}
                        y1={0}
                        x2={24}
                        y2={0}
                        stroke={theme.fitColor}
                        strokeWidth={2}
                        strokeDasharray="5 3"
                      />
                      <text x={32} y={4} fill={theme.textColor} fontSize={11.5} fontWeight="500">
                        {lang === 'zh'
                          ? `总拟合 (R²=${peakFit.r2.toFixed(4)})`
                          : `Total Fit (R²=${peakFit.r2.toFixed(4)})`}
                      </text>
                    </g>
                  )}
                </g>
              )}

              {/* Interactive Crosshair & Selection Box (ignored on SVG/PNG export) */}
              {hoverPt && !dragStart && (
                <g data-export-ignore="true" pointerEvents="none">
                  <line
                    x1={hoverPt.px}
                    y1={pad.top}
                    x2={hoverPt.px}
                    y2={pad.top + mainPlotH}
                    stroke={addPeakMode ? '#F59E0B' : insetDragMode ? '#0891B2' : '#6366F1'}
                    strokeWidth={addPeakMode ? 1.4 : 0.9}
                    strokeDasharray={addPeakMode ? '4 2' : '3 3'}
                    opacity={addPeakMode ? 0.85 : 0.55}
                  />
                  {!addPeakMode && (
                    <line
                      x1={pad.left}
                      y1={hoverPt.py}
                      x2={pad.left + plotW}
                      y2={hoverPt.py}
                      stroke={insetDragMode ? '#0891B2' : '#6366F1'}
                      strokeWidth={0.9}
                      strokeDasharray="3 3"
                      opacity={0.55}
                    />
                  )}
                </g>
              )}

              {dragStart && dragCurrent && !addPeakMode && (
                <rect
                  data-export-ignore="true"
                  x={Math.min(dragStart.px, dragCurrent.px)}
                  y={Math.min(dragStart.py, dragCurrent.py)}
                  width={Math.abs(dragCurrent.px - dragStart.px)}
                  height={Math.abs(dragCurrent.py - dragStart.py)}
                  fill={insetDragMode ? '#06B6D4' : '#6366F1'}
                  fillOpacity={0.14}
                  stroke={insetDragMode ? '#0891B2' : '#4F46E5'}
                  strokeWidth={1.3}
                  strokeDasharray="4 2"
                />
              )}
            </>
          )}
        </svg>
      </div>
    </div>
  );
};
