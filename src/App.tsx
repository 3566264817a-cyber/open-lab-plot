import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DataSeries,
  DetectedPeak,
  ExperimentMode,
  InsetZoomConfig,
  JournalThemeId,
  Language,
  OlpProjectFile,
  PeakFitResult,
  PeakShape,
  PlotConfig,
  ProcessingOptions,
} from './types';
import { MODE_META, t } from './i18n';
import { BUILTIN_SAMPLES, BuiltinSample } from './data/samples';
import { parseClipboardTable, parseLabFile, ParsedFileResult } from './data/parsers';
import { buildMultiPanelLayout, computeAutoInsetBounds } from './data/panelLayout';
import { JOURNAL_THEMES } from './styles/themes';
import { aslsBaseline, normalizeMinMax, savitzkyGolay } from './math/signal';
import { fitMultiPeaks } from './math/peaks';
import { analyzeTensile } from './math/mechanics';
import { analyzeDsc } from './math/thermal';
import { isTransmittanceSpectrum, transmittanceToAbsorbance } from './math/ftir';
import { downloadHighDpiPng, downloadSvg } from './export/svgExport';
import { exportEditablePptx } from './export/pptxExport';
import { generatePythonScript } from './export/pythonExport';
import {
  downloadFitCurvesCsv,
  downloadPeakTableCsv,
  downloadProjectFile,
  downloadTextFile,
  generateMultiSeriesCsv,
  parseProjectFile,
} from './export/dataExport';
import { Header } from './components/Header';
import { ControlPanel } from './components/ControlPanel';
import { LayoutPresetKey, PlotCanvas } from './components/PlotCanvas';
import { ResultsPanel } from './components/ResultsPanel';
import { DataTableDrawer } from './components/DataTableDrawer';
import { PasteExcelModal } from './components/PasteExcelModal';
import { UploadCloud, Copy, Check, X, FlaskConical, ClipboardPaste } from 'lucide-react';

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
  const [manualPeakCenters, setManualPeakCenters] = useState<number[]>([]);
  const [excludedPeakCenters, setExcludedPeakCenters] = useState<number[]>([]);
  const [themeId, setThemeId] = useState<JournalThemeId>('acs');
  const [layoutModeKey, setLayoutModeKey] = useState<LayoutPresetKey>('single');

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
    showResiduals: false,
    inset: {
      enabled: false,
      autoFocusMainPeak: true,
      position: 'top-right',
    },
    lineWidth: 2.0,
    fontSize: 13,
    aspectRatio: '16:10',
  });

  const [addPeakMode, setAddPeakMode] = useState(false);
  const [insetDragMode, setInsetDragMode] = useState(false);
  const [tableDrawerOpen, setTableDrawerOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [pythonModalOpen, setPythonModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const ui = t(lang);
  const theme = JOURNAL_THEMES[themeId];
  const canPeakFit = mode === 'xrd' || mode === 'ftir' || mode === 'xy';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4200);
  }, []);

  const applyModeDefaults = useCallback(
    (
      nextMode: ExperimentMode,
      nextLang: Language = lang,
      titleOverride?: string,
      headerOverride?: { x?: string; y?: string }
    ) => {
      const meta = MODE_META[nextMode];
      setMode(nextMode);
      setAddPeakMode(false);
      setInsetDragMode(false);
      setPlotConfig((prev) => ({
        ...prev,
        title: titleOverride ?? prev.title,
        xLabel: headerOverride?.x || (nextLang === 'zh' ? meta.xLabelZh : meta.xLabelEn),
        yLabel: headerOverride?.y || (nextLang === 'zh' ? meta.yLabelZh : meta.yLabelEn),
        inset: prev.inset
          ? {
              enabled: prev.inset.enabled,
              autoFocusMainPeak: true,
              position: prev.inset.position,
            }
          : { enabled: false, autoFocusMainPeak: true, position: 'top-right' },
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
      setManualPeakCenters([]);
      setExcludedPeakCenters([]);
      setLayoutModeKey(sample.mode === 'xy' ? 'waterfall' : 'single');
      applyModeDefaults(sample.mode, lang, lang === 'zh' ? sample.nameZh : sample.nameEn);
    },
    [applyModeDefaults, lang]
  );

  const restoreProject = useCallback(
    (proj: OlpProjectFile) => {
      setActiveSampleId('custom');
      setMode(proj.mode);
      setThemeId(proj.themeId);
      setRawSeries(proj.series);
      setProcessing(proj.processing);
      setPlotConfig({
        ...proj.plotConfig,
        showResiduals: proj.plotConfig.showResiduals ?? false,
        inset: proj.plotConfig.inset ?? {
          enabled: false,
          autoFocusMainPeak: true,
          position: 'top-right',
        },
      });
      setPeakEnabled(proj.peakSettings.enabled);
      setPeakShape(proj.peakSettings.shape);
      setPeakSensitivity(proj.peakSettings.sensitivity);
      setMaxPeaks(proj.peakSettings.maxPeaks);
      setManualPeakCenters(proj.peakSettings.manualPeakCenters ?? []);
      setExcludedPeakCenters(proj.peakSettings.excludedPeakCenters ?? []);
      setAddPeakMode(false);
      setInsetDragMode(false);

      const mpMode = proj.plotConfig.multiPanel?.mode;
      if (mpMode && mpMode !== 'single') {
        setLayoutModeKey(mpMode);
      } else if (proj.processing.stackedOffset > 0) {
        setLayoutModeKey('waterfall');
      } else {
        setLayoutModeKey('single');
      }

      if (proj.lang && proj.lang !== lang) {
        setLang(proj.lang);
      }
      showToast(ui.projectLoadedToast);
    },
    [lang, showToast, ui.projectLoadedToast]
  );

  const applyParsedSeries = useCallback(
    (parsed: ParsedFileResult, appendMode: boolean, customTitle?: string) => {
      setManualPeakCenters([]);
      setExcludedPeakCenters([]);
      setActiveSampleId('custom');

      if (appendMode) {
        setRawSeries((prev) => [...prev, ...parsed.series]);
        showToast(
          lang === 'zh'
            ? `已追加 ${parsed.series.length} 条曲线到当前画布！`
            : `Appended ${parsed.series.length} curve(s) to plot!`
        );
        return;
      }

      setRawSeries(parsed.series);
      const nextMode = parsed.suggestedMode;
      const useStack = parsed.series.length > 1 && (nextMode === 'xrd' || nextMode === 'xy');
      setLayoutModeKey(useStack ? 'waterfall' : 'single');
      applyModeDefaults(
        nextMode,
        lang,
        customTitle ??
          (parsed.series.length === 1
            ? parsed.series[0].name
            : `${parsed.series.length} ${lang === 'zh' ? '组实验数据对比' : 'Datasets Comparison'}`),
        parsed.detectedHeaders
      );
      if (useStack) {
        setProcessing((p) => ({ ...p, stackedOffset: 0.85 }));
      }
    },
    [applyModeDefaults, lang, showToast]
  );

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      try {
        // Handle .olp.json / .json project restore
        if (list.length === 1 && /\.(olp\.json|json)$/i.test(list[0].name)) {
          const text = await list[0].text();
          const proj = parseProjectFile(text);
          restoreProject(proj);
          return;
        }

        const parsedAll: DataSeries[] = [];
        let firstMode: ExperimentMode = mode;
        let firstHeaders: { x?: string; y?: string } | undefined;
        for (let i = 0; i < list.length; i++) {
          const text = await list[i].text();
          if (/\.(olp\.json|json)$/i.test(list[i].name)) {
            const proj = parseProjectFile(text);
            restoreProject(proj);
            return;
          }
          const parsed = parseLabFile(text, list[i].name);
          if (i === 0) {
            firstMode = parsed.suggestedMode;
            firstHeaders = parsed.detectedHeaders;
          }
          parsedAll.push(...parsed.series);
        }

        applyParsedSeries(
          {
            series: parsedAll,
            suggestedMode: firstMode,
            detectedHeaders: firstHeaders,
          },
          false,
          list.length === 1
            ? list[0].name.replace(/\.[^.]+$/, '')
            : `${list.length} ${lang === 'zh' ? '组实验数据对比' : 'Datasets Comparison'}`
        );

        showToast(
          lang === 'zh'
            ? `已本地导入 ${parsedAll.length} 条曲线，自动识别为「${MODE_META[firstMode].shortZh}」`
            : `Loaded ${parsedAll.length} curve(s), auto-detected ${MODE_META[firstMode].shortEn}`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : '文件解析失败，请确认文件包含两列数字数据。');
      }
    },
    [applyParsedSeries, lang, mode, restoreProject, showToast]
  );

  // Global Ctrl+V clipboard Excel/WPS/Origin paste handler
  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      if (pasteModalOpen) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
      ) {
        return;
      }
      const clipText = e.clipboardData?.getData('text/plain');
      if (!clipText || !clipText.trim()) return;
      try {
        const parsed = parseClipboardTable(clipText, {
          defaultName: lang === 'zh' ? 'Excel 粘贴数据' : 'Excel Data',
        });
        e.preventDefault();
        applyParsedSeries(parsed, false);
        showToast(ui.pasteSuccess);
      } catch {
        // Ignore non-tabular text pastes outside inputs, or gently inform user if multi-line
        if (clipText.includes('\n')) {
          showToast(
            lang === 'zh'
              ? '剪贴板内容未识别为有效数值表，请复制至少 2 列数字后重试（或点“粘贴 Excel 数据”）。'
              : 'Clipboard did not look like a 2+ column numeric table.'
          );
        }
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [applyParsedSeries, lang, pasteModalOpen, showToast, ui.pasteSuccess]);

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
  const peakFit = useMemo<PeakFitResult | null>(() => {
    if (!peakEnabled || !primaryVisible || !canPeakFit) {
      return null;
    }
    if (layoutModeKey !== 'single' && layoutModeKey !== 'waterfall') {
      return null;
    }
    if (processedSeries.filter((s) => s.visible).length > 1 && processing.stackedOffset > 0) {
      return null;
    }

    const x = primaryVisible.x;
    const y = primaryVisible.y;
    const lam = Math.pow(10, processing.baselineLambda);

    // FTIR in %T mode has downward absorption dips: invert around top envelope, then reflect back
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
        manualPeakCenters,
        excludedPeakCenters,
      });
      return {
        ...resInv,
        peaks: resInv.peaks.map((pk) => ({
          ...pk,
          height: ceiling - pk.height,
          baselineAtPeak: ceiling,
        })),
        fittedCurve: resInv.fittedCurve.map((v) => ceiling - v),
        residuals: resInv.residuals.map((v) => -v),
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
      manualPeakCenters,
      excludedPeakCenters,
    });
  }, [
    peakEnabled,
    primaryVisible,
    canPeakFit,
    layoutModeKey,
    processedSeries,
    processing,
    mode,
    peakShape,
    peakSensitivity,
    maxPeaks,
    lang,
    manualPeakCenters,
    excludedPeakCenters,
  ]);

  const tensileMetrics = useMemo(() => {
    if (mode !== 'tensile' || !primaryVisible) return null;
    return analyzeTensile(primaryVisible.x, primaryVisible.y);
  }, [mode, primaryVisible]);

  const dscMetrics = useMemo(() => {
    if (mode !== 'dsc' || !primaryVisible) return null;
    return analyzeDsc(primaryVisible.x, primaryVisible.y, { endoUp: processing.dscEndoUp });
  }, [mode, primaryVisible, processing.dscEndoUp]);

  // Compute live MultiPanelLayout when in 2x1 / 1x2 / 2x2
  const effectivePlotConfig = useMemo<PlotConfig>(() => {
    if (layoutModeKey === 'grid_2x1' || layoutModeKey === 'grid_1x2' || layoutModeKey === 'grid_2x2') {
      return {
        ...plotConfig,
        multiPanel: buildMultiPanelLayout(processedSeries, layoutModeKey, {
          sharedXAxis: layoutModeKey === 'grid_2x1',
          sharedYAxis: layoutModeKey === 'grid_1x2',
          showPanelLabels: true,
          labelStyle: 'lower_paren',
        }),
      };
    }
    return { ...plotConfig, multiPanel: undefined };
  }, [plotConfig, layoutModeKey, processedSeries]);

  const pythonScript = useMemo(
    () =>
      generatePythonScript({
        series: processedSeries,
        mode,
        processing,
        plotConfig: effectivePlotConfig,
        theme,
        peakShape,
        peakFit,
      }),
    [processedSeries, mode, processing, effectivePlotConfig, theme, peakShape, peakFit]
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

  const handleAddManualPeak = useCallback(
    (xVal: number) => {
      setPeakEnabled(true);
      setManualPeakCenters((prev) => {
        if (prev.some((c) => Math.abs(c - xVal) < 1e-3)) return prev;
        return [...prev, xVal];
      });
      setExcludedPeakCenters((prev) => prev.filter((c) => Math.abs(c - xVal) > 0.35));
      showToast(
        lang === 'zh'
          ? `已在 X = ${xVal.toFixed(mode === 'ftir' ? 0 : 2)} 处添加手动拟合峰`
          : `Added manual peak at X = ${xVal.toFixed(mode === 'ftir' ? 0 : 2)}`
      );
    },
    [lang, mode, showToast]
  );

  const handleDeletePeak = useCallback(
    (peak: DetectedPeak) => {
      if (peak.isManual) {
        setManualPeakCenters((prev) => {
          if (prev.length === 0) return prev;
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let i = 0; i < prev.length; i++) {
            const d = Math.abs(prev[i] - peak.center);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          return prev.filter((_, i) => i !== bestIdx);
        });
      }
      setExcludedPeakCenters((prev) => [...prev, peak.center]);
      showToast(
        lang === 'zh'
          ? `已删除峰 P${peak.id} (${peak.center.toFixed(mode === 'ftir' ? 0 : 2)}) 并重新拟合`
          : `Removed peak P${peak.id} (${peak.center.toFixed(mode === 'ftir' ? 0 : 2)}) & re-fitted`
      );
    },
    [lang, mode, showToast]
  );

  const handleSelectLayoutMode = useCallback(
    (key: LayoutPresetKey) => {
      setLayoutModeKey(key);
      if (key === 'single') {
        setProcessing((p) => ({ ...p, stackedOffset: 0 }));
      } else if (key === 'waterfall') {
        setProcessing((p) => ({
          ...p,
          stackedOffset: p.stackedOffset > 0 ? p.stackedOffset : 0.85,
        }));
      } else {
        setAddPeakMode(false);
        setInsetDragMode(false);
        setProcessing((p) => ({ ...p, stackedOffset: 0 }));
      }
    },
    []
  );

  const handleUpdateInset = useCallback(
    (patch: Partial<InsetZoomConfig>) => {
      setPlotConfig((prev) => {
        const current: InsetZoomConfig = prev.inset ?? {
          enabled: false,
          autoFocusMainPeak: true,
          position: 'top-right',
        };
        const next: InsetZoomConfig = { ...current, ...patch };
        if (patch.enabled === true && current.enabled === false) {
          const auto = computeAutoInsetBounds(processedSeries, peakFit, {
            invertX: processing.invertX,
            isDownwardPeaks: mode === 'ftir' && !processing.ftirConvertToAbs,
          });
          if (auto && !patch.position) {
            next.position = auto.suggestedPosition;
          }
          next.autoFocusMainPeak = true;
        }
        return { ...prev, inset: next };
      });
      if (patch.enabled === false) setInsetDragMode(false);
    },
    [processedSeries, peakFit, processing.invertX, mode, processing.ftirConvertToAbs]
  );

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    downloadSvg(svgRef.current, effectivePlotConfig.title || 'open-lab-plot');
  };

  const handleExportPng = async () => {
    if (!svgRef.current) return;
    await downloadHighDpiPng(
      svgRef.current,
      effectivePlotConfig.title || 'open-lab-plot',
      theme.background
    );
  };

  const handleExportPptx = async () => {
    if (!svgRef.current) return;
    setExportingPptx(true);
    try {
      await exportEditablePptx({
        svgElement: svgRef.current,
        series: processedSeries,
        mode,
        plotConfig: effectivePlotConfig,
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

  const handleExportFitCsv = () => {
    if (!primaryVisible) return;
    if (peakFit) {
      downloadFitCurvesCsv(primaryVisible, peakFit, effectivePlotConfig.title || 'open-lab-plot', {
        xHeader: effectivePlotConfig.xLabel,
        yHeader: effectivePlotConfig.yLabel,
      });
    } else if (processedSeries.length > 1) {
      const csv = generateMultiSeriesCsv(processedSeries);
      downloadTextFile(
        csv,
        `${(effectivePlotConfig.title || 'open-lab-plot').replace(/[\\/:*?"<>|]/g, '_').slice(0, 50)}_curves.csv`,
        'text/csv;charset=utf-8',
        true
      );
    } else {
      downloadFitCurvesCsv(primaryVisible, null, effectivePlotConfig.title || 'open-lab-plot', {
        xHeader: effectivePlotConfig.xLabel,
        yHeader: effectivePlotConfig.yLabel,
      });
    }
  };

  const handleExportPeaksCsv = () => {
    if (!peakFit || peakFit.peaks.length === 0) return;
    downloadPeakTableCsv(peakFit, mode, effectivePlotConfig.title || 'open-lab-plot');
  };

  const handleSaveProject = () => {
    downloadProjectFile(
      {
        lang,
        mode,
        themeId,
        series: rawSeries,
        processing,
        plotConfig: effectivePlotConfig,
        peakSettings: {
          enabled: peakEnabled,
          shape: peakShape,
          sensitivity: peakSensitivity,
          maxPeaks,
          manualPeakCenters,
          excludedPeakCenters,
        },
      },
      effectivePlotConfig.title || 'open-lab-plot'
    );
    showToast(ui.projectSavedToast);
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
        onOpenPasteModal={() => setPasteModalOpen(true)}
        onExportFitCsv={handleExportFitCsv}
        onExportPeaksCsv={handleExportPeaksCsv}
        hasPeakFit={Boolean(peakFit && peakFit.peaks.length > 0)}
        onSaveProject={handleSaveProject}
        onOpenProject={() => projectInputRef.current?.click()}
        exportingPptx={exportingPptx}
      />

      {/* Hidden Project Picker */}
      <input
        ref={projectInputRef}
        type="file"
        accept=".olp.json,.json"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Quick Upload & Instant Sample Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-5 py-2">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".csv,.txt,.xy,.tsv,.dat,.jdx,.dx,.olp.json,.json"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5 text-indigo-600" />
              {ui.uploadBtn}
            </button>
            <button
              type="button"
              onClick={() => setPasteModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-medium transition-colors cursor-pointer xl:hidden"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Ctrl+V
            </button>
            <span className="text-[11px] text-slate-400 hidden 2xl:inline">{ui.dropHint}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 mr-0.5">
              <FlaskConical className="w-3.5 h-3.5 text-indigo-500" />
              {ui.samplesTitle}
            </span>
            {BUILTIN_SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => loadSample(s)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  activeSampleId === s.id
                    ? 'bg-indigo-600 text-white shadow-2xs'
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
              if (patch.stackedOffset !== undefined && (layoutModeKey === 'single' || layoutModeKey === 'waterfall')) {
                setLayoutModeKey(patch.stackedOffset > 0 ? 'waterfall' : 'single');
              }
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
          manualPeakCount={manualPeakCenters.length}
          excludedPeakCount={excludedPeakCenters.length}
          onClearManualPeaks={() => {
            setManualPeakCenters([]);
            setExcludedPeakCenters([]);
            showToast(lang === 'zh' ? '已重置为纯自动找峰' : 'Reset to automatic peak detection');
          }}
          themeId={themeId}
          onChangeThemeId={setThemeId}
          plotConfig={effectivePlotConfig}
          onChangePlotConfig={(patch) => setPlotConfig((prev) => ({ ...prev, ...patch }))}
          onUpdateInset={handleUpdateInset}
          isMultiPanel={Boolean(effectivePlotConfig.multiPanel && effectivePlotConfig.multiPanel.mode !== 'single')}
          series={rawSeries}
          onToggleSeries={(id) =>
            setRawSeries((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)))
          }
          onRemoveSeries={(id) => setRawSeries((prev) => prev.filter((s) => s.id !== id))}
          onUpdateSeriesStyle={(id, patch) =>
            setRawSeries((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
          }
        />

        <main className="flex-1 flex flex-col min-w-0 bg-white">
          <div className="flex flex-col xl:flex-row min-w-0">
            <div className="flex-1 min-w-0">
              <PlotCanvas
                svgRef={svgRef}
                series={processedSeries}
                mode={mode}
                processing={processing}
                plotConfig={effectivePlotConfig}
                theme={theme}
                peakFit={peakFit}
                tensile={tensileMetrics}
                dsc={dscMetrics}
                lang={lang}
                canPeakFit={canPeakFit}
                peakEnabled={peakEnabled}
                addPeakMode={addPeakMode}
                onToggleAddPeakMode={() => {
                  setInsetDragMode(false);
                  if (!peakEnabled) setPeakEnabled(true);
                  setAddPeakMode((v) => !v);
                }}
                onAddManualPeak={handleAddManualPeak}
                insetDragMode={insetDragMode}
                onToggleInsetDragMode={() => {
                  setAddPeakMode(false);
                  setInsetDragMode((v) => !v);
                }}
                onToggleResiduals={() =>
                  setPlotConfig((prev) => ({ ...prev, showResiduals: !prev.showResiduals }))
                }
                onToggleInset={() =>
                  handleUpdateInset({ enabled: !(effectivePlotConfig.inset?.enabled ?? false) })
                }
                onUpdateInsetBounds={(patch) => {
                  handleUpdateInset(patch);
                  if (patch.autoFocusMainPeak === false) {
                    setInsetDragMode(false);
                    showToast(
                      lang === 'zh'
                        ? '已更新画中画局部放大范围！'
                        : 'Updated inset zoom region!'
                    );
                  }
                }}
                layoutModeKey={layoutModeKey}
                onSelectLayoutMode={handleSelectLayoutMode}
                tableDrawerOpen={tableDrawerOpen}
                onToggleTableDrawer={() => setTableDrawerOpen((v) => !v)}
              />
            </div>

            <DataTableDrawer
              open={tableDrawerOpen}
              lang={lang}
              series={rawSeries}
              xHeader={effectivePlotConfig.xLabel}
              yHeader={effectivePlotConfig.yLabel}
              onUpdateSeries={(id, updated) => {
                setRawSeries((prev) => prev.map((s) => (s.id === id ? updated : s)));
              }}
              onOpenPasteModal={() => setPasteModalOpen(true)}
              onClose={() => setTableDrawerOpen(false)}
              onNotify={showToast}
            />
          </div>

          <ResultsPanel
            lang={lang}
            mode={mode}
            series={processedSeries}
            layoutModeKey={layoutModeKey}
            peakFit={peakFit}
            tensile={tensileMetrics}
            dsc={dscMetrics}
            onDeletePeak={canPeakFit ? handleDeletePeak : undefined}
          />
        </main>
      </div>

      {/* Paste Excel Modal */}
      <PasteExcelModal
        open={pasteModalOpen}
        lang={lang}
        onClose={() => setPasteModalOpen(false)}
        onApply={(parsed, appendMode) => {
          applyParsedSeries(parsed, appendMode);
          showToast(ui.pasteSuccess);
        }}
      />

      {/* Fullscreen Drag Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-indigo-950/60 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-2xl border-2 border-dashed border-indigo-500">
            <UploadCloud className="w-12 h-12 text-indigo-600 mx-auto mb-3" />
            <div className="text-lg font-bold text-slate-900">
              {lang === 'zh' ? '松手即可本地导入实验数据或工程' : 'Drop Files or .olp.json Project'}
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
                  type="button"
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
                  type="button"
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
