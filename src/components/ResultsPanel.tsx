import React from 'react';
import { DscMetrics, ExperimentMode, Language, PeakFitResult, TensileMetrics } from '../types';
import { t } from '../i18n';
import { CheckCircle2, Gauge } from 'lucide-react';

interface ResultsPanelProps {
  lang: Language;
  mode: ExperimentMode;
  peakFit: PeakFitResult | null;
  tensile: TensileMetrics | null;
  dsc: DscMetrics | null;
}

const MetricCard: React.FC<{ label: string; value: string; sub?: string; accent?: string }> = ({
  label,
  value,
  sub,
  accent = 'text-indigo-700',
}) => (
  <div className="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 shadow-2xs">
    <div className="text-[11px] font-medium text-slate-500">{label}</div>
    <div className={`text-lg font-bold tracking-tight mt-0.5 ${accent}`}>{value}</div>
    {sub && <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>}
  </div>
);

export const ResultsPanel: React.FC<ResultsPanelProps> = ({
  lang,
  mode,
  peakFit,
  tensile,
  dsc,
}) => {
  const ui = t(lang);

  return (
    <div className="p-4 space-y-4 bg-slate-50/70 border-t border-slate-200">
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
            sub={`弹性段拟合 R² = ${tensile.elasticFitR2.toFixed(4)}`}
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
              sub={`RMSE = ${peakFit.rmse.toFixed(2)}`}
            />
            <MetricCard
              label={lang === 'zh' ? '成功拆分特征峰' : 'Fitted Peaks'}
              value={`${peakFit.peaks.length} ${lang === 'zh' ? '个' : ''}`}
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
            <div className="px-4 py-2.5 border-b border-slate-100 text-xs font-bold text-slate-700">
              {ui.peaksTableTitle}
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
                    {mode === 'xrd' && <th className="py-2 px-3">{lang === 'zh' ? '晶面间距 d (Å)' : 'd (Å)'}</th>}
                    {mode === 'xrd' && <th className="py-2 px-3">{lang === 'zh' ? '晶粒大小 D (nm)' : 'Size D (nm)'}</th>}
                    <th className="py-2 px-3">{lang === 'zh' ? '大白话参考提示' : 'Reference Hint'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {peakFit.peaks.map((pk) => (
                    <tr key={pk.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 font-bold text-indigo-700">P{pk.id}</td>
                      <td className="py-2 px-3 font-mono font-semibold">
                        {pk.center.toFixed(mode === 'ftir' ? 1 : 2)}
                      </td>
                      <td className="py-2 px-3 font-mono">{pk.fwhm.toFixed(3)}</td>
                      <td className="py-2 px-3 font-mono">{pk.amplitude.toFixed(1)}</td>
                      <td className="py-2 px-3 font-mono">{pk.area.toFixed(1)}</td>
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
