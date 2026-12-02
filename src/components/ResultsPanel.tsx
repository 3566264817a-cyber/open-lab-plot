import React, { useMemo } from 'react';
import {
  DataSeries,
  DetectedPeak,
  DscMetrics,
  ExperimentMode,
  Language,
  PeakFitResult,
  TensileMetrics,
} from '../types';
import { t } from '../i18n';
import { LayoutPresetKey } from './PlotCanvas';
import { CheckCircle2, Gauge, Trash2 } from 'lucide-react';

interface ResultsPanelProps {
  lang: Language;
  mode: ExperimentMode;
  series: DataSeries[];
  layoutModeKey: LayoutPresetKey;
  peakFit: PeakFitResult | null;
  tensile: TensileMetrics | null;
  dsc: DscMetrics | null;
  onDeletePeak?: (peak: DetectedPeak) => void;
}

const MetricCard: React.FC<{ label: string; value: string; sub?: string; accent?: string }> = ({
  label,
  value,
  sub,
  accent = 'text-indigo-700',
}) => (
  <div className="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 shadow-2xs">
    <div className="text-[11px] font-medium text-slate-500">{label}</div>
    <div className={`text-lg font-bold tracking-tight mt-0.5 truncate ${accent}`}>{value}</div>
    {sub && <div className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</div>}
  </div>
);

export const ResultsPanel: React.FC<ResultsPanelProps> = ({
  lang,
  mode,
  series,
  layoutModeKey,
  peakFit,
  tensile,
  dsc,
  onDeletePeak,
}) => {
  const ui = t(lang);

  const seriesSummary = useMemo(() => {
    const active = series.filter((s) => s.visible && s.x.length > 0);
    const list = active.length > 0 ? active : series.filter((s) => s.x.length > 0);
    if (list.length === 0) return null;

    let globalXMin = Infinity;
    let globalXMax = -Infinity;
    let globalYMin = Infinity;
    let globalYMax = -Infinity;
    let topName = list[0].name;
    let topMax = -Infinity;

    const rows = list.map((s) => {
      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;
      let sum = 0;
      for (const xv of s.x) {
        if (xv < xMin) xMin = xv;
        if (xv > xMax) xMax = xv;
      }
      for (const yv of s.y) {
        if (yv < yMin) yMin = yv;
        if (yv > yMax) yMax = yv;
        sum += yv;
      }
      if (xMin < globalXMin) globalXMin = xMin;
      if (xMax > globalXMax) globalXMax = xMax;
      if (yMin < globalYMin) globalYMin = yMin;
      if (yMax > globalYMax) globalYMax = yMax;
      if (yMax > topMax) {
        topMax = yMax;
        topName = s.name;
      }
      return {
        id: s.id,
        name: s.name,
        count: s.x.length,
        xMin,
        xMax,
        yMin,
        yMax,
        mean: sum / s.y.length,
      };
    });

    return {
      activeCount: active.length,
      totalCount: series.length,
      globalXMin,
      globalXMax,
      globalYMin,
      globalYMax,
      topName,
      topMax,
      rows,
    };
  }, [series]);

  const layoutLabel =
    layoutModeKey === 'grid_2x2'
      ? ui.layout2x2
      : layoutModeKey === 'grid_2x1'
        ? ui.layout2x1
        : layoutModeKey === 'grid_1x2'
          ? ui.layout1x2
          : layoutModeKey === 'waterfall'
            ? ui.layoutWaterfall
            : ui.layoutSingle;

  const showGenericSummary =
    seriesSummary &&
    ((mode !== 'tensile' && mode !== 'dsc' && (!peakFit || peakFit.peaks.length === 0)) ||
      (mode === 'tensile' && !tensile) ||
      (mode === 'dsc' && !dsc));

  return (
    <div className="p-4 space-y-3.5 bg-slate-50/70 border-t border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
          <Gauge className="w-4 h-4 text-indigo-600" />
          {ui.metricsTitle}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {ui.verifiedBadge}
        </span>
      </div>

      {/* Mode 1: Tensile Mechanics Cards */}
      {mode === 'tensile' && tensile && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <MetricCard
            label={lang === 'zh' ? '材料刚度 · 杨氏模量 E' : "Young's Modulus E"}
            value={
              tensile.youngsModulusMPa >= 1000
                ? `${(tensile.youngsModulusMPa / 1000).toFixed(2)} GPa`
                : `${tensile.youngsModulusMPa.toFixed(1)} MPa`
            }
            sub={`${lang === 'zh' ? '弹性段拟合' : 'Elastic'} R² = ${tensile.elasticFitR2.toFixed(4)}`}
          />
          <MetricCard
            label={lang === 'zh' ? '0.2% 屈服强度' : '0.2% Offset Yield'}
            value={
              tensile.yieldStrengthMPa !== null
                ? `${tensile.yieldStrengthMPa.toFixed(1)} MPa`
                : lang === 'zh'
                  ? '脆性无明显屈服'
                  : 'Brittle / N/A'
            }
            sub={
              tensile.yieldStrainPercent !== null
                ? `@ ${tensile.yieldStrainPercent.toFixed(2)}% ${lang === 'zh' ? '应变' : 'strain'}`
                : undefined
            }
            accent="text-amber-700"
          />
          <MetricCard
            label={lang === 'zh' ? '最高抗拉强度 UTS' : 'Ultimate Tensile (UTS)'}
            value={`${tensile.utsMPa.toFixed(1)} MPa`}
            sub={`@ ${tensile.utsStrainPercent.toFixed(2)}% ${lang === 'zh' ? '应变' : 'strain'}`}
            accent="text-rose-700"
          />
          <MetricCard
            label={lang === 'zh' ? '拉断伸长率' : 'Fracture Elongation'}
            value={`${tensile.fractureStrainPercent.toFixed(1)} %`}
            accent="text-emerald-700"
          />
          <MetricCard
            label={lang === 'zh' ? '吸收能量 · 韧性' : 'Toughness (Area)'}
            value={`${tensile.toughnessMJm3.toFixed(2)} MJ/m³`}
            sub={lang === 'zh' ? '梯形数值积分' : 'Trapezoid integral'}
            accent="text-violet-700"
          />
        </div>
      )}

      {/* Mode 2: DSC Thermal Cards */}
      {mode === 'dsc' && dsc && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <MetricCard
            label={lang === 'zh' ? '变软温度 · 玻璃化转变 Tg' : 'Glass Transition Tg'}
            value={dsc.tgC !== null ? `${dsc.tgC.toFixed(1)} °C` : '—'}
            sub={
              dsc.tgOnsetC !== null && dsc.tgEndsetC !== null
                ? `${dsc.tgOnsetC.toFixed(0)}–${dsc.tgEndsetC.toFixed(0)} °C`
                : undefined
            }
            accent="text-sky-700"
          />
          <MetricCard
            label={lang === 'zh' ? '冷结晶峰 Tc' : 'Cold Crystallization Tc'}
            value={dsc.tcC !== null ? `${dsc.tcC.toFixed(1)} °C` : '—'}
            accent="text-emerald-700"
          />
          <MetricCard
            label={lang === 'zh' ? '冷结晶放热焓 ΔHc' : 'ΔHc (10 °C/min)'}
            value={dsc.tcEnthalpyJg !== null ? `${dsc.tcEnthalpyJg.toFixed(1)} J/g` : '—'}
            accent="text-emerald-700"
          />
          <MetricCard
            label={lang === 'zh' ? '熔点 · 熔融峰 Tm' : 'Melting Peak Tm'}
            value={dsc.tmC !== null ? `${dsc.tmC.toFixed(1)} °C` : '—'}
            accent="text-rose-700"
          />
          <MetricCard
            label={lang === 'zh' ? '熔融吸热焓 ΔHm' : 'ΔHm (10 °C/min)'}
            value={dsc.tmEnthalpyJg !== null ? `${dsc.tmEnthalpyJg.toFixed(1)} J/g` : '—'}
            accent="text-rose-700"
          />
        </div>
      )}

      {/* Mode 3: XRD / FTIR / XY Peak Deconvolution Summary & Table */}
      {peakFit && peakFit.peaks.length > 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricCard
              label={lang === 'zh' ? '拟合还原度 R²' : 'Global Fit R²'}
              value={peakFit.r2.toFixed(5)}
              sub={`RMSE = ${peakFit.rmse.toFixed(2)} · σ = ${peakFit.residualStd.toFixed(2)}`}
            />
            <MetricCard
              label={lang === 'zh' ? '成功拆分特征峰' : 'Fitted Peaks'}
              value={`${peakFit.peaks.length} ${lang === 'zh' ? '个' : ''}`}
              sub={
                peakFit.peaks.some((p) => p.isManual)
                  ? lang === 'zh'
                    ? `含 ${peakFit.peaks.filter((p) => p.isManual).length} 个手动加峰`
                    : `Incl. ${peakFit.peaks.filter((p) => p.isManual).length} manual`
                  : undefined
              }
              accent="text-cyan-700"
            />
            {peakFit.crystallinityPercent !== undefined && (
              <MetricCard
                label={lang === 'zh' ? '估算结晶度（峰面积法）' : 'Est. Crystallinity'}
                value={`${peakFit.crystallinityPercent.toFixed(1)} %`}
                sub={lang === 'zh' ? '结晶峰面积 / 总面积' : 'Crystalline / Total area'}
                accent="text-emerald-700"
              />
            )}
            {(() => {
              const strongest = [...peakFit.peaks].sort((a, b) => b.amplitude - a.amplitude)[0];
              return strongest ? (
                <MetricCard
                  label={
                    mode === 'xrd'
                      ? lang === 'zh'
                        ? '主峰晶粒尺寸 D（谢乐）'
                        : 'Main Crystallite Size D'
                      : lang === 'zh'
                        ? '最强主峰位置'
                        : 'Strongest Peak'
                  }
                  value={
                    mode === 'xrd' && strongest.crystalliteSizeNm
                      ? `${strongest.crystalliteSizeNm.toFixed(1)} nm`
                      : `${strongest.center.toFixed(mode === 'ftir' ? 0 : 2)}`
                  }
                  sub={
                    mode === 'xrd' && strongest.dSpacingAngstrom
                      ? `2θ=${strongest.center.toFixed(2)}° · d=${strongest.dSpacingAngstrom.toFixed(2)} Å`
                      : strongest.annotation
                  }
                  accent="text-amber-700"
                />
              ) : null;
            })()}
          </div>

          <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-2xs">
            <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between text-xs font-bold text-slate-700">
              <span>{ui.peaksTableTitle}</span>
              <span className="text-[11px] font-normal text-slate-400">
                {lang === 'zh' ? '点击右侧垃圾桶可一键删峰并重算' : 'Click trash icon to delete any peak'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">{lang === 'zh' ? '编号' : '#'}</th>
                    <th className="py-2 px-3">
                      {mode === 'xrd'
                        ? lang === 'zh'
                          ? '峰位 2θ (°)'
                          : '2θ (°)'
                        : mode === 'ftir'
                          ? lang === 'zh'
                            ? '波数 (cm⁻¹)'
                            : 'Wavenumber'
                          : lang === 'zh'
                            ? '峰位 X'
                            : 'Center'}
                    </th>
                    <th className="py-2 px-3">{lang === 'zh' ? '半高宽 FWHM' : 'FWHM'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? '净峰高' : 'Amplitude'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? '积分面积' : 'Area'}</th>
                    <th className="py-2 px-3">{ui.areaPercentCol}</th>
                    <th className="py-2 px-3">{ui.r2LocalCol}</th>
                    {mode === 'xrd' && <th className="py-2 px-3">{lang === 'zh' ? '晶面间距 d (Å)' : 'd (Å)'}</th>}
                    {mode === 'xrd' && <th className="py-2 px-3">{lang === 'zh' ? '晶粒 D (nm)' : 'Size D (nm)'}</th>}
                    <th className="py-2 px-3">{lang === 'zh' ? '大白话参考提示' : 'Reference Hint'}</th>
                    {onDeletePeak && <th className="py-2 px-2 text-center w-10" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {peakFit.peaks.map((pk) => (
                    <tr key={pk.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 font-bold text-indigo-700 whitespace-nowrap">
                        <span>P{pk.id}</span>
                        <span
                          className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            pk.isManual
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {pk.isManual ? ui.manualPeakTag : ui.autoPeakTag}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold">
                        {pk.center.toFixed(mode === 'ftir' ? 1 : 2)}
                      </td>
                      <td className="py-2 px-3 font-mono">{pk.fwhm.toFixed(3)}</td>
                      <td className="py-2 px-3 font-mono">{pk.amplitude.toFixed(1)}</td>
                      <td className="py-2 px-3 font-mono">{pk.area.toFixed(1)}</td>
                      <td className="py-2 px-3 font-mono text-indigo-700 font-medium">
                        {pk.areaPercent.toFixed(1)}%
                      </td>
                      <td className="py-2 px-3 font-mono">{pk.r2Local.toFixed(4)}</td>
                      {mode === 'xrd' && (
                        <td className="py-2 px-3 font-mono">
                          {pk.dSpacingAngstrom ? pk.dSpacingAngstrom.toFixed(3) : '—'}
                        </td>
                      )}
                      {mode === 'xrd' && (
                        <td className="py-2 px-3 font-mono font-semibold text-emerald-700">
                          {pk.crystalliteSizeNm ? pk.crystalliteSizeNm.toFixed(1) : '—'}
                        </td>
                      )}
                      <td className="py-2 px-3 text-slate-600">{pk.annotation || '—'}</td>
                      {onDeletePeak && (
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => onDeletePeak(pk)}
                            className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title={ui.deletePeakTooltip}
                            aria-label={ui.deletePeakTooltip}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Mode 4: Multi-Panel / General XY Dataset Overview Cards & Comparison Table */}
      {showGenericSummary && seriesSummary && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricCard
              label={lang === 'zh' ? '已加载实验曲线' : 'Active Curves'}
              value={`${seriesSummary.activeCount} ${lang === 'zh' ? '条' : ''}`}
              sub={
                lang === 'zh'
                  ? `共 ${seriesSummary.totalCount} 条 · ${seriesSummary.rows[0]?.count ?? 0} 点/条`
                  : `${seriesSummary.totalCount} total · ${seriesSummary.rows[0]?.count ?? 0} pts/curve`
              }
            />
            <MetricCard
              label={lang === 'zh' ? '当前排版模式' : 'Figure Layout'}
              value={layoutLabel}
              sub={lang === 'zh' ? '支持矢量 SVG 与 600DPI PNG 导出' : 'Ready for SVG & 600DPI PNG'}
              accent="text-cyan-700"
            />
            <MetricCard
              label={lang === 'zh' ? '横轴 X 范围' : 'X Axis Range'}
              value={`${seriesSummary.globalXMin.toFixed(1)} – ${seriesSummary.globalXMax.toFixed(1)}`}
              sub={
                lang === 'zh'
                  ? `总跨度 ${(seriesSummary.globalXMax - seriesSummary.globalXMin).toFixed(1)}`
                  : `Span ${(seriesSummary.globalXMax - seriesSummary.globalXMin).toFixed(1)}`
              }
              accent="text-emerald-700"
            />
            <MetricCard
              label={lang === 'zh' ? '最高强度 / 峰值曲线' : 'Strongest Curve Peak'}
              value={`${seriesSummary.topMax.toFixed(1)}`}
              sub={`${seriesSummary.topName} · Y ${seriesSummary.globalYMin.toFixed(0)}–${seriesSummary.globalYMax.toFixed(0)}`}
              accent="text-amber-700"
            />
          </div>

          <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-2xs">
            <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between text-xs font-bold text-slate-700">
              <span>{lang === 'zh' ? '各曲线数值概览表' : 'Multi-Curve Statistical Summary'}</span>
              <span className="text-[11px] font-normal text-slate-400">
                {lang === 'zh' ? '可切回「单图」模式进行单曲线分峰拟合' : 'Switch to Overlay mode for single-curve peak deconvolution'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">{lang === 'zh' ? '子图/序号' : 'Panel'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? '曲线名称' : 'Curve Name'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? '点数' : 'Points'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? 'X 范围' : 'X Range'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? 'Y 最小值' : 'Y Min'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? 'Y 最大值' : 'Y Max'}</th>
                    <th className="py-2 px-3">{lang === 'zh' ? 'Y 均值' : 'Y Mean'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {seriesSummary.rows.map((row, idx) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 font-mono font-bold text-indigo-700">
                        ({String.fromCharCode(97 + idx)})
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-800">{row.name}</td>
                      <td className="py-2 px-3 font-mono">{row.count}</td>
                      <td className="py-2 px-3 font-mono">
                        {row.xMin.toFixed(1)} – {row.xMax.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 font-mono">{row.yMin.toFixed(2)}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-indigo-700">
                        {row.yMax.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 font-mono">{row.mean.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
