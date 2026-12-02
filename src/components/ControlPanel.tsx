import React from 'react';
import {
  DataSeries,
  ExperimentMode,
  JournalThemeId,
  Language,
  PeakShape,
  PlotConfig,
  ProcessingOptions,
} from '../types';
import { MODE_META, t } from '../i18n';
import { JOURNAL_THEME_LIST } from '../styles/themes';
import { Eye, EyeOff, Trash2, SlidersHorizontal, Palette, Layers, Activity } from 'lucide-react';

interface ControlPanelProps {
  lang: Language;
  mode: ExperimentMode;
  onChangeMode: (m: ExperimentMode) => void;
  processing: ProcessingOptions;
  onChangeProcessing: (next: Partial<ProcessingOptions>) => void;
  peakEnabled: boolean;
  onTogglePeakEnabled: (v: boolean) => void;
  peakShape: PeakShape;
  onChangePeakShape: (s: PeakShape) => void;
  peakSensitivity: number;
  onChangePeakSensitivity: (v: number) => void;
  maxPeaks: number;
  onChangeMaxPeaks: (v: number) => void;
  themeId: JournalThemeId;
  onChangeThemeId: (id: JournalThemeId) => void;
  plotConfig: PlotConfig;
  onChangePlotConfig: (next: Partial<PlotConfig>) => void;
  series: DataSeries[];
  onToggleSeries: (id: string) => void;
  onRemoveSeries: (id: string) => void;
}

const MODES: ExperimentMode[] = ['xrd', 'tensile', 'dsc', 'ftir', 'xy'];

export const ControlPanel: React.FC<ControlPanelProps> = ({
  lang,
  mode,
  onChangeMode,
  processing,
  onChangeProcessing,
  peakEnabled,
  onTogglePeakEnabled,
  peakShape,
  onChangePeakShape,
  peakSensitivity,
  onChangePeakSensitivity,
  maxPeaks,
  onChangeMaxPeaks,
  themeId,
  onChangeThemeId,
  plotConfig,
  onChangePlotConfig,
  series,
  onToggleSeries,
  onRemoveSeries,
}) => {
  const ui = t(lang);

  return (
    <aside className="w-full lg:w-[330px] xl:w-[350px] shrink-0 bg-white border-r border-slate-200 p-4 space-y-5 overflow-y-auto custom-scrollbar">
      {/* Section 1: Experiment Mode */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <Activity className="w-3.5 h-3.5 text-indigo-600" />
          {ui.sectionMode}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {MODES.map((m) => {
            const meta = MODE_META[m];
            const active = mode === m;
            return (
              <button
                key={m}
                onClick={() => onChangeMode(m)}
                className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-50 border-indigo-500 text-indigo-900 font-semibold shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                } ${m === 'xy' ? 'col-span-2' : ''}`}
              >
                <div>{lang === 'zh' ? meta.shortZh : meta.shortEn}</div>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500 bg-slate-50 rounded-md px-2.5 py-1.5 border border-slate-200/70">
          {lang === 'zh' ? MODE_META[mode].plainZh : MODE_META[mode].plainEn}
        </p>
      </section>

      {/* Section 2: Plain-Language Data Cleaning & Smart Analysis */}
      <section className="space-y-3 pt-3 border-t border-slate-200/80">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
          {ui.sectionProcess}
        </div>

        {/* Smoothing */}
        <div className="space-y-1.5">
          <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
            <span>{ui.smoothLabel}</span>
            <input
              type="checkbox"
              checked={processing.smoothEnabled}
              onChange={(e) => onChangeProcessing({ smoothEnabled: e.target.checked })}
              className="accent-indigo-600 w-4 h-4 rounded"
            />
          </label>
          {processing.smoothEnabled && (
            <div className="pl-2 space-y-1">
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>{ui.smoothWindow}</span>
                <span className="font-mono">{processing.smoothWindow}</span>
              </div>
              <input
                type="range"
                min={5}
                max={31}
                step={2}
                value={processing.smoothWindow}
                onChange={(e) => onChangeProcessing({ smoothWindow: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
          )}
        </div>

        {/* Baseline Removal */}
        {(mode === 'xrd' || mode === 'ftir' || mode === 'xy') && (
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
              <span>{ui.baselineLabel}</span>
              <input
                type="checkbox"
                checked={processing.baselineEnabled}
                onChange={(e) => onChangeProcessing({ baselineEnabled: e.target.checked })}
                className="accent-indigo-600 w-4 h-4 rounded"
              />
            </label>
            {processing.baselineEnabled && (
              <div className="pl-2 space-y-1">
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>{ui.baselineStrength}</span>
                  <span className="font-mono">10^{processing.baselineLambda.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={3.5}
                  max={7.5}
                  step={0.5}
                  value={processing.baselineLambda}
                  onChange={(e) => onChangeProcessing({ baselineLambda: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
            )}
          </div>
        )}

        {/* Mode-specific switches */}
        {mode === 'ftir' && (
          <>
            <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
              <span>{ui.invertXLabel}</span>
              <input
                type="checkbox"
                checked={processing.invertX}
                onChange={(e) => onChangeProcessing({ invertX: e.target.checked })}
                className="accent-indigo-600 w-4 h-4 rounded"
              />
            </label>
            <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
              <span>{ui.ftirAbsLabel}</span>
              <input
                type="checkbox"
                checked={processing.ftirConvertToAbs}
                onChange={(e) => onChangeProcessing({ ftirConvertToAbs: e.target.checked })}
                className="accent-indigo-600 w-4 h-4 rounded"
              />
            </label>
          </>
        )}

        {mode === 'dsc' && (
          <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
            <span>{ui.dscEndoUpLabel}</span>
            <input
              type="checkbox"
              checked={processing.dscEndoUp}
              onChange={(e) => onChangeProcessing({ dscEndoUp: e.target.checked })}
              className="accent-indigo-600 w-4 h-4 rounded"
            />
          </label>
        )}

        {/* Normalize & Waterfall Stack */}
        <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
          <span>{ui.normalizeLabel}</span>
          <input
            type="checkbox"
            checked={processing.normalizeEnabled}
            onChange={(e) => onChangeProcessing({ normalizeEnabled: e.target.checked })}
            className="accent-indigo-600 w-4 h-4 rounded"
          />
        </label>

        {series.length > 1 && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-slate-700 font-medium">
              <span>{ui.stackLabel}</span>
              <span className="font-mono text-indigo-600">{Math.round(processing.stackedOffset * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.4}
              step={0.1}
              value={processing.stackedOffset}
              onChange={(e) => onChangeProcessing({ stackedOffset: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>
        )}

        {/* Peak Deconvolution Controls */}
        {(mode === 'xrd' || mode === 'ftir' || mode === 'xy') && (
          <div className="rounded-lg bg-indigo-50/60 border border-indigo-200/70 p-3 space-y-2.5">
            <label className="flex items-center justify-between text-xs font-bold text-indigo-950 cursor-pointer">
              <span>{ui.peakFitTitle}</span>
              <input
                type="checkbox"
                checked={peakEnabled}
                onChange={(e) => onTogglePeakEnabled(e.target.checked)}
                className="accent-indigo-600 w-4 h-4 rounded"
              />
            </label>

            {peakEnabled && (
              <>
                <div className="grid grid-cols-3 gap-1">
                  {(['pseudo_voigt', 'gaussian', 'lorentzian'] as PeakShape[]).map((sh) => (
                    <button
                      key={sh}
                      onClick={() => onChangePeakShape(sh)}
                      className={`py-1 px-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                        peakShape === sh
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {sh === 'pseudo_voigt'
                        ? lang === 'zh'
                          ? '混合 Voigt'
                          : 'Voigt'
                        : sh === 'gaussian'
                          ? lang === 'zh'
                            ? '高斯峰'
                            : 'Gauss'
                          : lang === 'zh'
                            ? '洛伦兹'
                            : 'Lorentz'}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>{ui.peakSensitivity}</span>
                    <span className="font-mono">{Math.round((1 - peakSensitivity) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.03}
                    max={0.22}
                    step={0.01}
                    value={0.25 - peakSensitivity}
                    onChange={(e) => onChangePeakSensitivity(Number((0.25 - Number(e.target.value)).toFixed(2)))}
                    className="w-full accent-indigo-600"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>{ui.maxPeaks}</span>
                    <span className="font-mono">{maxPeaks}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={maxPeaks}
                    onChange={(e) => onChangeMaxPeaks(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-slate-700">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plotConfig.showSubPeaks}
                      onChange={(e) => onChangePlotConfig({ showSubPeaks: e.target.checked })}
                      className="accent-indigo-600"
                    />
                    {ui.showSubPeaks}
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plotConfig.showFittedCurve}
                      onChange={(e) => onChangePlotConfig({ showFittedCurve: e.target.checked })}
                      className="accent-indigo-600"
                    />
                    {ui.showFit}
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plotConfig.showBaseline}
                      onChange={(e) => onChangePlotConfig({ showBaseline: e.target.checked })}
                      className="accent-indigo-600"
                    />
                    {ui.showBaseline}
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plotConfig.showPeakLabels}
                      onChange={(e) => onChangePlotConfig({ showPeakLabels: e.target.checked })}
                      className="accent-indigo-600"
                    />
                    {ui.showPeakLabels}
                  </label>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Section 3: Journal Theme & Labels */}
      <section className="space-y-3 pt-3 border-t border-slate-200/80">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <Palette className="w-3.5 h-3.5 text-indigo-600" />
          {ui.sectionStyle}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {JOURNAL_THEME_LIST.map((th) => {
            const active = themeId === th.id;
            return (
              <button
                key={th.id}
                onClick={() => onChangeThemeId(th.id)}
                className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1 mb-1">
                  {th.palette.slice(0, 4).map((c) => (
                    <span
                      key={c}
                      className="w-2.5 h-2.5 rounded-full inline-block border border-black/10"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <div className="text-xs font-semibold text-slate-800">
                  {lang === 'zh' ? th.nameZh : th.nameEn}
                </div>
              </button>
            );
          })}
        </div>

        {/* Editable Title / Axes */}
        <div className="space-y-2 text-xs">
          <div>
            <label className="text-[11px] text-slate-500">{ui.titleInput}</label>
            <input
              type="text"
              value={plotConfig.title}
              onChange={(e) => onChangePlotConfig({ title: e.target.value })}
              className="mt-0.5 w-full px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-800 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-slate-500">{ui.xLabelInput}</label>
              <input
                type="text"
                value={plotConfig.xLabel}
                onChange={(e) => onChangePlotConfig({ xLabel: e.target.value })}
                className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">{ui.yLabelInput}</label>
              <input
                type="text"
                value={plotConfig.yLabel}
                onChange={(e) => onChangePlotConfig({ yLabel: e.target.value })}
                className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={plotConfig.showGrid}
                onChange={(e) => onChangePlotConfig({ showGrid: e.target.checked })}
                className="accent-indigo-600"
              />
              {ui.showGrid}
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={plotConfig.showLegend}
                onChange={(e) => onChangePlotConfig({ showLegend: e.target.checked })}
                className="accent-indigo-600"
              />
              {ui.showLegend}
            </label>
          </div>
        </div>
      </section>

      {/* Section 4: Loaded Curves */}
      <section className="space-y-2 pt-3 border-t border-slate-200/80">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <Layers className="w-3.5 h-3.5 text-indigo-600" />
          {ui.sectionCurves} ({series.length})
        </div>
        <div className="space-y-1.5">
          {series.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
            >
              <span className="truncate font-medium text-slate-700" title={s.name}>
                {s.name}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onToggleSeries(s.id)}
                  className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                  title="显示/隐藏"
                >
                  {s.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
                {series.length > 1 && (
                  <button
                    onClick={() => onRemoveSeries(s.id)}
                    className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="移除"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
};
