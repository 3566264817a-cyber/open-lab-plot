import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  DataSeries,
  ExperimentMode,
  JournalThemeId,
  Language,
  PeakShape,
  PlotConfig,
  ProcessingOptions,
} from './types';
import { MODE_META, t } from './i18n';
import { BUILTIN_SAMPLES, BuiltinSample } from './data/samples';
import { parseLabFile } from './data/parsers';
import { JOURNAL_THEMES } from './styles/themes';
import { aslsBaseline, normalizeMinMax, savitzkyGolay } from './math/signal';
import { fitMultiPeaks } from './math/peaks';
import { analyzeTensile } from './math/mechanics';
import { analyzeDsc } from './math/thermal';
import { isTransmittanceSpectrum, transmittanceToAbsorbance } from './math/ftir';
import { downloadHighDpiPng, downloadSvg } from './export/svgExport';
import { exportEditablePptx } from './export/pptxExport';
import { generatePythonScript } from './export/pythonExport';
import { Header } from './components/Header';
import { ControlPanel } from './components/ControlPanel';
import { PlotCanvas } from './components/PlotCanvas';
import { ResultsPanel } from './components/ResultsPanel';
import { UploadCloud, Copy, Check, X, FlaskConical } from 'lucide-react';

const DEFAULT_PROCESSING: ProcessingOptions = {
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
};

export function App() {
  const [lang, setLang] = useState<Language>('zh');
  const [mode, setMode] = useState<ExperimentMode>('xrd');
  const [activeSampleId, setActiveSampleId] = useState<string>(BUILTIN_SAMPLES[0].id);
  const [rawSeries, setRawSeries] = useState<DataSeries[]>(BUILTIN_SAMPLES[0].series);
  const [processing, setProcessing] = useState<ProcessingOptions>(DEFAULT_PROCESSING);
  const [peakEnabled, setPeakEnabled] = useState<boolean>(true);
  const [peakShape, setPeakShape] = useState<PeakShape>('pseudo_voigt');
  const [peakSensitivity, setPeakSensitivity] = useState<number>(0.07);
  const [maxPeaks, setMaxPeaks] = useState<number>(5);
  const [themeId, setThemeId] = useState<JournalThemeId>('acs');
  const [plotConfig, setPlotConfig] = useState<PlotConfig>({
    title: 'HDPE / TiO₂ 复合材料 XRD 分峰拟合分析',
    xLabel: MODE_META.xrd.xLabelZh,
    yLabel: MODE_META.xrd.yLabelZh,
    showGrid: false,
    showLegend: true,
    showBaseline: true,
    showFittedCurve: true,
    showSubPeaks: true,
    showPeakLabels: true,
    lineWidth: 2.0,
    fontSize: 13,
    aspectRatio: '16:10',
  });

  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [pythonModalOpen, setPythonModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ui = t(lang);
  const theme = JOURNAL_THEMES[themeId];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4200);
  }, []);

  const applyModeDefaults = useCallback(
    (nextMode: ExperimentMode, nextLang: Language = lang, titleOverride?: string) => {
      const meta = MODE_META[nextMode];
      setMode(nextMode);
      setPlotConfig((prev) => ({
        ...prev,
        title: titleOverride ?? prev.title,
        xLabel: nextLang === 'zh' ? meta.xLabelZh : meta.xLabelEn,
        yLabel: nextLang === 'zh' ? meta.yLabelZh : meta.yLabelEn,
      }));
      setProcessing((prev) => ({
        ...prev,
        baselineEnabled: nextMode === 'xrd',
        smoothEnabled: nextMode === 'xrd' || nextMode === 'dsc',
        invertX: nextMode === 'ftir',
        ftirConvertToAbs: false,
        stackedOffset: nextMode === 'xy' ? 0.85 : 0,
      }));
      setPeakEnabled(nextMode === 'xrd' || nextMode === 'ftir');
    },
    [lang]
  );

  const loadSample = useCallback(
    (sample: BuiltinSample) => {
      setActiveSampleId(sample.id);
      setRawSeries(sample.series);
      applyModeDefaults(sample.mode, lang, lang === 'zh' ? sample.nameZh : sample.nameEn);
    },
    [applyModeDefaults, lang]
  );

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      try {
        const parsedAll: DataSeries[] = [];
        let firstMode: ExperimentMode = mode;
        for (let i = 0; i < list.length; i++) {
          const text = await list[i].text();
          const parsed = parseLabFile(text, list[i].name);
          if (i === 0) firstMode = parsed.suggestedMode;
          parsedAll.push(...parsed.series);
        }
        setActiveSampleId('custom');
        setRawSeries(parsedAll);
        applyModeDefaults(
          firstMode,
          lang,
          list.length === 1 ? list[0].name.replace(/\.[^.]+$/, '') : `${list.length} 组实验数据对比`
        );
        if (parsedAll.length > 1 && firstMode === 'xrd') {
          setProcessing((p) => ({ ...p, stackedOffset: 0.8 }));
        }
        showToast(
          lang === 'zh'
            ? `已本地导入 ${parsedAll.length} 条曲线，自动识别为「${MODE_META[firstMode].shortZh}」`
            : `Loaded ${parsedAll.length} curve(s), auto-detected ${MODE_META[firstMode].shortEn}`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : '文件解析失败，请确认文件包含两列数字数据。');
      }
    },
    [applyModeDefaults, lang, mode, showToast]
  );

  // Process all series cleanly (pure deterministic in-browser math)
  const processedSeries = useMemo<DataSeries[]>(() => {
    const lam = Math.pow(10, processing.baselineLambda);
    return rawSeries.map((s) => {
      let y = [...s.y];
      if (mode === 'ftir' && processing.ftirConvertToAbs) {
        y = transmittanceToAbsorbance(y);
      }
      if (processing.smoothEnabled && y.length >= 7) {
        y = savitzkyGolay(y, processing.smoothWindow, processing.smoothPolyOrder);
      }
      if (processing.baselineEnabled && (mode === 'xrd' || mode === 'xy') && y.length >= 7) {
        const base = aslsBaseline(y, lam, processing.baselineP, 10);
        // Keep raw + baseline separate when single-curve deconvolution is active so user can visually see baseline!
        if (!(peakEnabled && rawSeries.length === 1)) {
          y = y.map((v, i) => v - base[i]);
        }
      }
      if (processing.normalizeEnabled) {
        y = normalizeMinMax(y);
      }
      return { ...s, y };
    });
  }, [rawSeries, mode, processing, peakEnabled]);

  const primaryVisible = useMemo(
    () => processedSeries.find((s) => s.visible) ?? processedSeries[0],
    [processedSeries]
  );

  // Run peak deconvolution for XRD / FTIR / XY
  const peakFit = useMemo(() => {
    if (!peakEnabled || !primaryVisible || (mode !== 'xrd' && mode !== 'ftir' && mode !== 'xy')) {
      return null;
    }
    if (processedSeries.filter((s) => s.visible).length > 1 && processing.stackedOffset > 0) {
      return null;
    }

    const x = primaryVisible.x;
    const y = primaryVisible.y;
    const lam = Math.pow(10, processing.baselineLambda);

    // FTIR in %T mode has downward absorption dips: invert around top envelope for fitting, then invert back
    if (mode === 'ftir' && !processing.ftirConvertToAbs && isTransmittanceSpectrum(y)) {
      const ceiling = Math.max(...y);
      const inverted = y.map((v) => ceiling - v);
      const baseInv = new Array<number>(y.length).fill(0);
      const resInv = fitMultiPeaks(x, inverted, baseInv, {
        shape: peakShape,
        sensitivity: peakSensitivity,
        maxPeaks,
        mode,
        lang,
      });
      return {
        ...resInv,
        peaks: resInv.peaks.map((pk) => ({
          ...pk,
          height: ceiling - pk.height,
          baselineAtPeak: ceiling,
        })),
        fittedCurve: resInv.fittedCurve.map((v) => ceiling - v),
        componentCurves: resInv.componentCurves.map((comp) => comp.map((v) => ceiling - v)),
        baselineCurve: resInv.baselineCurve.map((v) => ceiling - v),
      };
    }

    const base =
      processing.baselineEnabled && y.length >= 7
        ? aslsBaseline(y, lam, processing.baselineP, 10)
        : new Array<number>(y.length).fill(Math.min(...y));

    return fitMultiPeaks(x, y, base, {
      shape: peakShape,
      sensitivity: peakSensitivity,
      maxPeaks,
      mode,
      wavelengthNm: processing.xrdWavelengthNm,
      scherrerK: processing.xrdScherrerK,
      lang,
    });
  }, [peakEnabled, primaryVisible, processedSeries, processing, mode, peakShape, peakSensitivity, maxPeaks, lang]);

  const tensileMetrics = useMemo(() => {
    if (mode !== 'tensile' || !primaryVisible) return null;
    return analyzeTensile(primaryVisible.x, primaryVisible.y);
  }, [mode, primaryVisible]);

  const dscMetrics = useMemo(() => {
    if (mode !== 'dsc' || !primaryVisible) return null;
    return analyzeDsc(primaryVisible.x, primaryVisible.y, { endoUp: processing.dscEndoUp });
  }, [mode, primaryVisible, processing.dscEndoUp]);

  const pythonScript = useMemo(
    () =>
      generatePythonScript({
        series: processedSeries,
        mode,
        processing,
        plotConfig,
        theme,
        peakShape,
        peakFit,
      }),
    [processedSeries, mode, processing, plotConfig, theme, peakShape, peakFit]
  );

  const handleToggleLang = () => {
    const next: Language = lang === 'zh' ? 'en' : 'zh';
    setLang(next);
    const meta = MODE_META[mode];
    setPlotConfig((prev) => ({
      ...prev,
      xLabel: next === 'zh' ? meta.xLabelZh : meta.xLabelEn,
      yLabel:
        mode === 'ftir' && processing.ftirConvertToAbs
          ? next === 'zh'
            ? '吸光度 Absorbance (a.u.)'
            : 'Absorbance (a.u.)'
          : next === 'zh'
            ? meta.yLabelZh
            : meta.yLabelEn,
    }));
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    downloadSvg(svgRef.current, plotConfig.title || 'open-lab-plot');
  };

  const handleExportPng = async () => {
    if (!svgRef.current) return;
    await downloadHighDpiPng(svgRef.current, plotConfig.title || 'open-lab-plot', theme.background);
  };

  const handleExportPptx = async () => {
    if (!svgRef.current) return;
    setExportingPptx(true);
    try {
      await exportEditablePptx({
        svgElement: svgRef.current,
        series: processedSeries,
        mode,
        plotConfig,
        theme,
        peakFit,
        tensile: tensileMetrics,
        dsc: dscMetrics,
        lang,
      });
      showToast(ui.pptxSuccess);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PPT 导出失败');
    } finally {
      setExportingPptx(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col bg-slate-50"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <Header
        lang={lang}
        onToggleLang={handleToggleLang}
        onExportSvg={handleExportSvg}
        onExportPng={handleExportPng}
        onExportPptx={handleExportPptx}
        onOpenPython={() => setPythonModalOpen(true)}
        exportingPptx={exportingPptx}
      />

      {/* Quick Upload & Instant Sample Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".csv,.txt,.xy,.tsv,.dat,.jdx,.dx"
              className="hidden"
              onChange={(e) => e.target.files && handleFiles(e.target.files)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 text-indigo-600" />
              {ui.uploadBtn}
            </button>
            <span className="text-xs text-slate-400 hidden xl:inline">{ui.dropHint}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 mr-1">
              <FlaskConical className="w-3.5 h-3.5 text-indigo-500" />
              {ui.samplesTitle}
            </span>
            {BUILTIN_SAMPLES.map((s) => (
              <button
                key={s.id}
                onClick={() => loadSample(s)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  activeSampleId === s.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
                }`}
              >
                {lang === 'zh' ? s.nameZh : s.nameEn}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Studio Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row max-w-[1600px] w-full mx-auto">
        <ControlPanel
          lang={lang}
          mode={mode}
          onChangeMode={(m) => applyModeDefaults(m, lang)}
          processing={processing}
          onChangeProcessing={(patch) => {
            setProcessing((prev) => {
              const next = { ...prev, ...patch };
              if (mode === 'ftir' && patch.ftirConvertToAbs !== undefined) {
                setPlotConfig((c) => ({
                  ...c,
                  yLabel: patch.ftirConvertToAbs
                    ? lang === 'zh'
                      ? '吸光度 Absorbance (a.u.)'
                      : 'Absorbance (a.u.)'
                    : lang === 'zh'
                      ? MODE_META.ftir.yLabelZh
                      : MODE_META.ftir.yLabelEn,
                }));
              }
              return next;
            });
          }}
          peakEnabled={peakEnabled}
          onTogglePeakEnabled={setPeakEnabled}
          peakShape={peakShape}
          onChangePeakShape={setPeakShape}
          peakSensitivity={peakSensitivity}
          onChangePeakSensitivity={setPeakSensitivity}
          maxPeaks={maxPeaks}
          onChangeMaxPeaks={setMaxPeaks}
          themeId={themeId}
          onChangeThemeId={setThemeId}
          plotConfig={plotConfig}
          onChangePlotConfig={(patch) => setPlotConfig((prev) => ({ ...prev, ...patch }))}
          series={rawSeries}
          onToggleSeries={(id) =>
            setRawSeries((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)))
          }
          onRemoveSeries={(id) => setRawSeries((prev) => prev.filter((s) => s.id !== id))}
        />

        <main className="flex-1 flex flex-col min-w-0 bg-white">
          <PlotCanvas
            svgRef={svgRef}
            series={processedSeries}
            mode={mode}
            processing={processing}
            plotConfig={plotConfig}
            theme={theme}
            peakFit={peakFit}
            tensile={tensileMetrics}
            dsc={dscMetrics}
            lang={lang}
          />
          <ResultsPanel
            lang={lang}
            mode={mode}
            peakFit={peakFit}
            tensile={tensileMetrics}
            dsc={dscMetrics}
          />
        </main>
      </div>

      {/* Fullscreen Drag Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-indigo-950/60 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-2xl border-2 border-dashed border-indigo-500">
            <UploadCloud className="w-12 h-12 text-indigo-600 mx-auto mb-3" />
            <div className="text-lg font-bold text-slate-900">
              {lang === 'zh' ? '松手即可本地导入实验数据' : 'Drop Files to Import Locally'}
            </div>
            <p className="text-xs text-slate-500 mt-1.5">{ui.dropHint}</p>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs sm:text-sm px-4 py-3 rounded-xl shadow-xl border border-slate-700 max-w-md">
          {toast}
        </div>
      )}

      {/* Reproducible Python Code Modal */}
      {pythonModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">{ui.pythonModalTitle}</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(pythonScript);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCode ? ui.copied : ui.copyCode}
                </button>
                <button
                  onClick={() => setPythonModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto p-4 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed">
              <code>{pythonScript}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
