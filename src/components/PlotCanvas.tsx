import React, { useMemo, useRef, useState } from 'react';
import {
  DataSeries,
  DscMetrics,
  ExperimentMode,
  JournalTheme,
  Language,
  PeakFitResult,
  PlotConfig,
  ProcessingOptions,
  TensileMetrics,
} from '../types';
import { t } from '../i18n';
import { RotateCcw } from 'lucide-react';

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
}) => {
  const ui = t(lang);
  const [zoomBox, setZoomBox] = useState<{ xMin: number; xMax: number; yMin: number; yMax: number } | null>(null);
  const [dragStart, setDragStart] = useState<{ px: number; py: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ px: number; py: number } | null>(null);
  const [hoverPt, setHoverPt] = useState<{ px: number; py: number; xVal: number; yVal: number } | null>(null);

  const dims = useMemo(() => {
    if (plotConfig.aspectRatio === '4:3') return { w: 900, h: 675 };
    if (plotConfig.aspectRatio === '16:9') return { w: 960, h: 540 };
    return { w: 960, h: 600 };
  }, [plotConfig.aspectRatio]);

  const pad = { top: 54, right: 38, bottom: 72, left: 86 };
  const plotW = dims.w - pad.left - pad.right;
  const plotH = dims.h - pad.top - pad.bottom;

  const visibleSeries = useMemo(() => series.filter((s) => s.visible && s.x.length > 1), [series]);

  // Compute waterfall-stacked Y curves when stackedOffset > 0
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
    }));
  }, [visibleSeries, processing.stackedOffset, theme.palette]);

  // Compute natural data bounds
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
      yMax: yMax + dy * 0.14,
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
    return pad.top + (1 - frac) * plotH;
  };

  const pxToX = (px: number): number => {
    const frac = (px - pad.left) / plotW;
    const oriented = processing.invertX ? 1 - frac : frac;
    return bounds.xMin + oriented * (bounds.xMax - bounds.xMin);
  };

  const pxToY = (py: number): number => {
    const frac = 1 - (py - pad.top) / plotH;
    return bounds.yMin + frac * (bounds.yMax - bounds.yMin);
  };

  const xTicks = useMemo(() => niceTicks(bounds.xMin, bounds.xMax, 7), [bounds.xMin, bounds.xMax]);
  const yTicks = useMemo(() => niceTicks(bounds.yMin, bounds.yMax, 6), [bounds.yMin, bounds.yMax]);

  const buildPolylinePath = (xs: number[], ys: number[]): string => {
    if (xs.length === 0) return '';
    // Adaptive decimation only when > 2000 pts so SVG stays crisp and fast
    const step = xs.length > 2200 ? Math.ceil(xs.length / 1800) : 1;
    const parts: string[] = [];
    for (let i = 0; i < xs.length; i += step) {
      const px = xToPx(xs[i]);
      const py = yToPx(ys[i]);
      parts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(2)},${py.toFixed(2)}`);
    }
    return parts.join(' ');
  };

  const buildSubPeakAreaPath = (xs: number[], compY: number[], baseY: number[]): string => {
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
  };

  const getSvgCoords = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * dims.w;
    const py = ((e.clientY - rect.top) / rect.height) * dims.h;
    return { px, py };
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = getSvgCoords(e);
    if (!pt) return;
    if (pt.px >= pad.left && pt.px <= pad.left + plotW && pt.py >= pad.top && pt.py <= pad.top + plotH) {
      setDragStart(pt);
      setDragCurrent(pt);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = getSvgCoords(e);
    if (!pt) return;
    if (pt.px >= pad.left && pt.px <= pad.left + plotW && pt.py >= pad.top && pt.py <= pad.top + plotH) {
      setHoverPt({ px: pt.px, py: pt.py, xVal: pxToX(pt.px), yVal: pxToY(pt.py) });
    } else {
      setHoverPt(null);
    }
    if (dragStart) {
      setDragCurrent({
        px: Math.max(pad.left, Math.min(pad.left + plotW, pt.px)),
        py: Math.max(pad.top, Math.min(pad.top + plotH, pt.py)),
      });
    }
  };

  const handleMouseUp = () => {
    if (dragStart && dragCurrent) {
      const wPx = Math.abs(dragCurrent.px - dragStart.px);
      const hPx = Math.abs(dragCurrent.py - dragStart.py);
      if (wPx > 14 && hPx > 14) {
        const x1 = pxToX(dragStart.px);
        const x2 = pxToX(dragCurrent.px);
        const y1 = pxToY(dragStart.py);
        const y2 = pxToY(dragCurrent.py);
        setZoomBox({
          xMin: Math.min(x1, x2),
          xMax: Math.max(x1, x2),
          yMin: Math.min(y1, y2),
          yMax: Math.max(y1, y2),
        });
      }
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  const primarySeries = stackedData[0];
  const tickLen = theme.inwardTicks ? -6 : 6;
  const clipId = useRef(`plot-clip-${Math.random().toString(36).slice(2, 7)}`).current;

  return (
    <div className="relative flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200/80 bg-white/80 text-xs text-slate-500">
        <div className="flex items-center gap-3">
          <span>{ui.zoomTip}</span>
          {hoverPt && (
            <span className="font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
              X: {hoverPt.xVal.toFixed(2)} &nbsp;|&nbsp; Y: {hoverPt.yVal.toFixed(2)}
            </span>
          )}
        </div>
        {zoomBox && (
          <button
            onClick={() => setZoomBox(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {ui.resetZoom}
          </button>
        )}
      </div>

      <div className="p-3 sm:p-4 flex justify-center bg-slate-100/60">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          className="w-full max-w-[980px] h-auto rounded-lg shadow-sm border border-slate-200/90 select-none cursor-crosshair"
          style={{ background: theme.background, fontFamily: theme.fontFamily }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            setHoverPt(null);
            setDragStart(null);
            setDragCurrent(null);
          }}
          onDoubleClick={() => setZoomBox(null)}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          {/* Canvas & Plot Background */}
          <rect x={0} y={0} width={dims.w} height={dims.h} fill={theme.background} />
          <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill={theme.plotBg} />

          {/* Grid Lines */}
          {plotConfig.showGrid && (
            <g stroke={theme.gridColor} strokeDasharray="4 4" strokeWidth={0.9}>
              {xTicks.map((xv) => {
                const px = xToPx(xv);
                return <line key={`gx-${xv}`} x1={px} y1={pad.top} x2={px} y2={pad.top + plotH} />;
              })}
              {yTicks.map((yv) => {
                const py = yToPx(yv);
                return <line key={`gy-${yv}`} x1={pad.left} y1={py} x2={pad.left + plotW} y2={py} />;
              })}
            </g>
          )}

          {/* Clipped Data Curves & Analysis Overlays */}
          <g clipPath={`url(#${clipId})`}>
            {/* Deconvoluted Sub-Peak Shaded Areas */}
            {primarySeries &&
              peakFit &&
              plotConfig.showSubPeaks &&
              peakFit.componentCurves.map((compY, idx) => (
                <path
                  key={`subpeak-${idx}`}
                  d={buildSubPeakAreaPath(primarySeries.x, compY, peakFit.baselineCurve)}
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
                d={buildPolylinePath(primarySeries.x, peakFit.baselineCurve)}
                fill="none"
                stroke={theme.baselineColor}
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            )}

            {/* Experimental Curves */}
            {stackedData.map((s) => (
              <path
                key={s.id}
                d={buildPolylinePath(s.x, s.yShifted)}
                fill="none"
                stroke={s.stroke}
                strokeWidth={plotConfig.lineWidth}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {/* Total Fitted Curve */}
            {primarySeries && peakFit && peakFit.peaks.length > 0 && plotConfig.showFittedCurve && (
              <path
                d={buildPolylinePath(primarySeries.x, peakFit.fittedCurve)}
                fill="none"
                stroke={theme.fitColor}
                strokeWidth={Math.max(1.8, plotConfig.lineWidth * 0.9)}
                strokeDasharray="6 3"
              />
            )}

            {/* Tensile Mode Overlays: Elastic Modulus Line, 0.2% Offset Yield & UTS Marker */}
            {mode === 'tensile' && tensile && primarySeries && (
              <g>
                {/* Elastic linear regression tangent */}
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

                {/* 0.2% offset yield line & point */}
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
                      x={xToPx(tensile.yieldStrainPercent) + 8}
                      y={yToPx(tensile.yieldStrengthMPa) + 4}
                      fill={theme.textColor}
                      fontSize={12}
                      fontWeight="600"
                    >
                      {lang === 'zh' ? '0.2% 屈服点' : '0.2% Yield'}: {tensile.yieldStrengthMPa.toFixed(1)} MPa
                    </text>
                  </>
                )}

                {/* UTS Peak Marker */}
                <circle
                  cx={xToPx(tensile.utsStrainPercent)}
                  cy={yToPx(tensile.utsMPa)}
                  r={5.5}
                  fill="#E11D48"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                <text
                  x={xToPx(tensile.utsStrainPercent)}
                  y={yToPx(tensile.utsMPa) - 12}
                  textAnchor="middle"
                  fill={theme.textColor}
                  fontSize={12}
                  fontWeight="700"
                >
                  {lang === 'zh' ? '最高抗拉' : 'UTS'}: {tensile.utsMPa.toFixed(1)} MPa
                </text>
              </g>
            )}

            {/* DSC Mode Overlays: Tg, Tc, Tm Vertical Callouts */}
            {mode === 'dsc' && dsc && (
              <g>
                {dsc.tgC !== null && (
                  <g>
                    <line
                      x1={xToPx(dsc.tgC)}
                      y1={pad.top + 26}
                      x2={xToPx(dsc.tgC)}
                      y2={pad.top + plotH}
                      stroke="#0EA5E9"
                      strokeWidth={1.6}
                      strokeDasharray="5 4"
                    />
                    <rect
                      x={xToPx(dsc.tgC) - 46}
                      y={pad.top + 8}
                      width={92}
                      height={22}
                      rx={4}
                      fill="#0EA5E9"
                    />
                    <text
                      x={xToPx(dsc.tgC)}
                      y={pad.top + 23}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={11.5}
                      fontWeight="700"
                    >
                      Tg = {dsc.tgC.toFixed(1)}°C
                    </text>
                  </g>
                )}
                {dsc.tcC !== null && (
                  <g>
                    <line
                      x1={xToPx(dsc.tcC)}
                      y1={pad.top + 26}
                      x2={xToPx(dsc.tcC)}
                      y2={pad.top + plotH}
                      stroke="#10B981"
                      strokeWidth={1.6}
                      strokeDasharray="5 4"
                    />
                    <rect
                      x={xToPx(dsc.tcC) - 48}
                      y={pad.top + 8}
                      width={96}
                      height={22}
                      rx={4}
                      fill="#10B981"
                    />
                    <text
                      x={xToPx(dsc.tcC)}
                      y={pad.top + 23}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={11.5}
                      fontWeight="700"
                    >
                      Tc = {dsc.tcC.toFixed(1)}°C
                    </text>
                  </g>
                )}
                {dsc.tmC !== null && (
                  <g>
                    <line
                      x1={xToPx(dsc.tmC)}
                      y1={pad.top + 26}
                      x2={xToPx(dsc.tmC)}
                      y2={pad.top + plotH}
                      stroke="#E11D48"
                      strokeWidth={1.6}
                      strokeDasharray="5 4"
                    />
                    <rect
                      x={xToPx(dsc.tmC) - 50}
                      y={pad.top + 8}
                      width={100}
                      height={22}
                      rx={4}
                      fill="#E11D48"
                    />
                    <text
                      x={xToPx(dsc.tmC)}
                      y={pad.top + 23}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={11.5}
                      fontWeight="700"
                    >
                      Tm = {dsc.tmC.toFixed(1)}°C
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* Peak Callout Labels (XRD / FTIR / XY) */}
            {peakFit &&
              plotConfig.showPeakLabels &&
              peakFit.peaks.map((pk, idx) => {
                const px = xToPx(pk.center);
                const py = yToPx(pk.height);
                if (px < pad.left || px > pad.left + plotW) return null;
                const col = theme.subPeakColors[idx % theme.subPeakColors.length];
                const isDownwardDip = mode === 'ftir' && !processing.ftirConvertToAbs;
                const labelY = isDownwardDip
                  ? Math.min(pad.top + plotH - 10, py + 24 + (idx % 2) * 14)
                  : Math.max(pad.top + 18, py - 24 - (idx % 2) * 14);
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
                    <circle cx={px} cy={py} r={3.5} fill={col} stroke={theme.background} strokeWidth={1} />
                    <text
                      x={px}
                      y={labelY}
                      textAnchor="middle"
                      fill={theme.textColor}
                      fontSize={11.5}
                      fontWeight="700"
                    >
                      {pk.center.toFixed(mode === 'ftir' ? 0 : 2)}
                      {mode === 'xrd' ? '°' : ''}
                    </text>
                  </g>
                );
              })}
          </g>

          {/* Axes Frame */}
          <g stroke={theme.axisColor} strokeWidth={1.6} fill="none">
            {theme.boxBorder ? (
              <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
            ) : (
              <>
                <line x1={pad.left} y1={pad.top + plotH} x2={pad.left + plotW} y2={pad.top + plotH} />
                <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + plotH} />
              </>
            )}
          </g>

          {/* X Axis Ticks & Labels */}
          <g fontSize={Math.max(11, plotConfig.fontSize - 2)} fill={theme.textColor}>
            {xTicks.map((xv) => {
              const px = xToPx(xv);
              if (px < pad.left - 1 || px > pad.left + plotW + 1) return null;
              return (
                <g key={`xt-${xv}`}>
                  <line
                    x1={px}
                    y1={pad.top + plotH}
                    x2={px}
                    y2={pad.top + plotH + tickLen}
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
                  <text x={px} y={pad.top + plotH + 20} textAnchor="middle">
                    {formatTick(xv)}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Y Axis Ticks & Labels */}
          <g fontSize={Math.max(11, plotConfig.fontSize - 2)} fill={theme.textColor}>
            {yTicks.map((yv) => {
              const py = yToPx(yv);
              if (py < pad.top - 1 || py > pad.top + plotH + 1) return null;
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
            y={dims.h - 18}
            textAnchor="middle"
            fill={theme.textColor}
            fontSize={plotConfig.fontSize + 1}
            fontWeight="600"
          >
            {plotConfig.xLabel}
          </text>
          <text
            transform={`translate(24, ${pad.top + plotH / 2}) rotate(-90)`}
            textAnchor="middle"
            fill={theme.textColor}
            fontSize={plotConfig.fontSize + 1}
            fontWeight="600"
          >
            {plotConfig.yLabel}
          </text>

          {/* Legend */}
          {plotConfig.showLegend && stackedData.length > 0 && (
            <g
              transform={`translate(${
                mode === 'dsc' ? pad.left + 14 : pad.left + plotW - 220
              }, ${mode === 'dsc' ? pad.top + 42 : pad.top + 14})`}
            >
              <rect
                x={0}
                y={0}
                width={208}
                height={stackedData.length * 22 + (peakFit && plotConfig.showFittedCurve ? 22 : 0) + 12}
                rx={6}
                fill={theme.background}
                fillOpacity={0.86}
                stroke={theme.gridColor}
                strokeWidth={1}
              />
              {stackedData.map((s, idx) => (
                <g key={`leg-${s.id}`} transform={`translate(10, ${17 + idx * 22})`}>
                  <line x1={0} y1={0} x2={22} y2={0} stroke={s.stroke} strokeWidth={2.4} />
                  <text x={30} y={4} fill={theme.textColor} fontSize={11.5} fontWeight="500">
                    {s.name.length > 20 ? s.name.slice(0, 19) + '…' : s.name}
                  </text>
                </g>
              ))}
              {peakFit && peakFit.peaks.length > 0 && plotConfig.showFittedCurve && (
                <g transform={`translate(10, ${17 + stackedData.length * 22})`}>
                  <line
                    x1={0}
                    y1={0}
                    x2={22}
                    y2={0}
                    stroke={theme.fitColor}
                    strokeWidth={2}
                    strokeDasharray="5 3"
                  />
                  <text x={30} y={4} fill={theme.textColor} fontSize={11.5} fontWeight="500">
                    {lang === 'zh' ? `总拟合 (R²=${peakFit.r2.toFixed(4)})` : `Total Fit (R²=${peakFit.r2.toFixed(4)})`}
                  </text>
                </g>
              )}
            </g>
          )}

          {/* Interactive Crosshair & Drag Zoom Selection (ignored on export) */}
          {hoverPt && !dragStart && (
            <g data-export-ignore="true" pointerEvents="none">
              <line
                x1={hoverPt.px}
                y1={pad.top}
                x2={hoverPt.px}
                y2={pad.top + plotH}
                stroke="#6366F1"
                strokeWidth={0.9}
                strokeDasharray="3 3"
                opacity={0.55}
              />
              <line
                x1={pad.left}
                y1={hoverPt.py}
                x2={pad.left + plotW}
                y2={hoverPt.py}
                stroke="#6366F1"
                strokeWidth={0.9}
                strokeDasharray="3 3"
                opacity={0.55}
              />
            </g>
          )}

          {dragStart && dragCurrent && (
            <rect
              data-export-ignore="true"
              x={Math.min(dragStart.px, dragCurrent.px)}
              y={Math.min(dragStart.py, dragCurrent.py)}
              width={Math.abs(dragCurrent.px - dragStart.px)}
              height={Math.abs(dragCurrent.py - dragStart.py)}
              fill="#6366F1"
              fillOpacity={0.14}
              stroke="#4F46E5"
              strokeWidth={1.2}
              strokeDasharray="4 2"
            />
          )}
        </svg>
      </div>
    </div>
  );
};
