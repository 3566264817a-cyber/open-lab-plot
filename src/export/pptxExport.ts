import PptxGenJS from 'pptxgenjs';
import {
  DataSeries,
  DscMetrics,
  ExperimentMode,
  JournalTheme,
  Language,
  PeakFitResult,
  PlotConfig,
  TensileMetrics,
} from '../types';
import { svgToHighDpiPngDataUrl } from './svgExport';

export interface PptxExportPayload {
  svgElement: SVGSVGElement;
  series: DataSeries[];
  mode: ExperimentMode;
  plotConfig: PlotConfig;
  theme: JournalTheme;
  peakFit: PeakFitResult | null;
  tensile: TensileMetrics | null;
  dsc: DscMetrics | null;
  lang: Language;
}

/** Downsample series cleanly to <= 220 points so native PowerPoint XML chart opens fast & stays editable. */
function downsampleXY(x: number[], y: number[], maxPoints = 220): { x: number[]; y: number[] } {
  if (x.length <= maxPoints) return { x, y };
  const step = (x.length - 1) / (maxPoints - 1);
  const ox: number[] = [];
  const oy: number[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round(i * step);
    ox.push(Number(x[idx].toFixed(4)));
    oy.push(Number(y[idx].toFixed(4)));
  }
  return { x: ox, y: oy };
}

function stripHash(hex: string): string {
  return hex.replace(/^#/, '');
}

/**
 * Generate a 2-slide, 16:9 widescreen, advisor-editable native PowerPoint (.pptx):
 * - Slide 1: Editable title + native PowerPoint XY Scatter Chart (double-click to edit Excel data!) + editable summary metrics table
 * - Slide 2: 600DPI-grade full annotated figure (with deconvoluted sub-peaks / tangents / callouts) + editable peak table & method notes
 */
export async function exportEditablePptx(payload: PptxExportPayload): Promise<void> {
  const { svgElement, series, mode, plotConfig, theme, peakFit, tensile, dsc, lang } = payload;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in (16:9)
  pptx.author = 'OpenLabPlot (科研画图神器)';
  pptx.title = plotConfig.title || 'OpenLabPlot Research Report';

  const isDark = theme.id === 'dark_talk';
  const bgHex = isDark ? '0B1120' : 'FFFFFF';
  const cardBg = isDark ? '131C31' : 'F8FAFC';
  const primaryText = isDark ? 'F8FAFC' : '0F172A';
  const mutedText = isDark ? '94A3B8' : '475569';
  const accentHex = stripHash(theme.palette[0] || '#1D4ED8');

  // ==================== SLIDE 1: NATIVE EDITABLE CHART + SUMMARY ====================
  const slide1 = pptx.addSlide();
  slide1.background = { color: bgHex };

  // Top accent bar
  slide1.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.1,
    fill: { color: accentHex },
  });

  // Editable Title
  slide1.addText(
    plotConfig.title || (lang === 'zh' ? '实验表征结果汇报（原生可编辑版）' : 'Experimental Characterization Report'),
    {
      x: 0.6,
      y: 0.3,
      w: 10.5,
      h: 0.55,
      fontSize: 22,
      bold: true,
      color: primaryText,
      fontFace: lang === 'zh' ? 'Microsoft YaHei' : 'Arial',
    }
  );

  slide1.addText(
    lang === 'zh'
      ? '提示：下方图表与右侧表格均为 PowerPoint 原生对象，双击即可直接修改数据、字体和配色'
      : 'Native PowerPoint chart & table — double-click to edit data, fonts, or styling directly',
    {
      x: 0.6,
      y: 0.82,
      w: 12.1,
      h: 0.3,
      fontSize: 10.5,
      color: mutedText,
      fontFace: lang === 'zh' ? 'Microsoft YaHei' : 'Arial',
    }
  );

  // Build native OOXML XY Scatter chart (lines, smooth, no giant markers)
  const visibleSeries = series.filter((s) => s.visible);
  const chartData: Array<{ name: string; values: number[]; labels?: number[] }> = [];
  if (visibleSeries.length > 0) {
    // PptxGenJS scatter chart expects first element to carry X values and subsequent elements Y values
    const base = downsampleXY(visibleSeries[0].x, visibleSeries[0].y, 200);
    chartData.push({ name: plotConfig.xLabel || 'X', values: base.x });
    for (const s of visibleSeries.slice(0, 5)) {
      const ds = downsampleXY(s.x, s.y, base.x.length);
      // Ensure exact length match with X array
      const alignedY = base.x.map((_, idx) => ds.y[Math.min(idx, ds.y.length - 1)]);
      chartData.push({ name: s.name, values: alignedY });
    }
  }

  if (chartData.length >= 2) {
    slide1.addChart(pptx.ChartType.scatter, chartData, {
      x: 0.55,
      y: 1.25,
      w: 7.75,
      h: 5.55,
      showLegend: visibleSeries.length > 1,
      legendPos: 't',
      lineSize: 2,
      lineDataSymbol: 'none',
      chartColors: theme.palette.map(stripHash),
      plotArea: { fill: { color: isDark ? '0F172A' : 'FFFFFF' } },
      catAxisTitle: plotConfig.xLabel,
      showCatAxisTitle: true,
      catAxisTitleColor: primaryText,
      catAxisLabelColor: mutedText,
      valAxisTitle: plotConfig.yLabel,
      showValAxisTitle: true,
      valAxisTitleColor: primaryText,
      valAxisLabelColor: mutedText,
      valGridLine: { color: isDark ? '1E293B' : 'E2E8F0', style: 'dash' },
      catGridLine: { style: 'none' },
    });
  }

  // Right-side editable Key Metrics Card & Table
  slide1.addShape(pptx.ShapeType.roundRect, {
    x: 8.5,
    y: 1.25,
    w: 4.35,
    h: 5.55,
    fill: { color: cardBg },
    line: { color: isDark ? '1E293B' : 'E2E8F0', width: 1 },
    rectRadius: 0.08,
  });

  slide1.addText(lang === 'zh' ? '关键定量结论（可直接修改）' : 'Key Quantitative Findings', {
    x: 8.72,
    y: 1.42,
    w: 3.9,
    h: 0.4,
    fontSize: 14,
    bold: true,
    color: primaryText,
    fontFace: lang === 'zh' ? 'Microsoft YaHei' : 'Arial',
  });

  const summaryRows: Array<Array<{ text: string; options?: Record<string, unknown> }>> = [
    [
      { text: lang === 'zh' ? '指标' : 'Metric', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
      { text: lang === 'zh' ? '数值' : 'Value', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
    ],
  ];

  const pushMetric = (label: string, value: string) => {
    summaryRows.push([
      { text: label, options: { color: primaryText } },
      { text: value, options: { bold: true, color: accentHex, align: 'right' } },
    ]);
  };

  if (mode === 'tensile' && tensile) {
    pushMetric(lang === 'zh' ? '杨氏模量 E' : "Young's Modulus E", `${tensile.youngsModulusMPa.toFixed(1)} MPa`);
    pushMetric(lang === 'zh' ? '弹性段拟合 R²' : 'Elastic Fit R²', tensile.elasticFitR2.toFixed(5));
    if (tensile.yieldStrengthMPa !== null) {
      pushMetric(lang === 'zh' ? '0.2% 屈服强度' : '0.2% Offset Yield', `${tensile.yieldStrengthMPa.toFixed(2)} MPa`);
    }
    pushMetric(lang === 'zh' ? '抗拉强度 UTS' : 'UTS', `${tensile.utsMPa.toFixed(2)} MPa`);
    pushMetric(lang === 'zh' ? '断裂伸长率' : 'Fracture Strain', `${tensile.fractureStrainPercent.toFixed(2)} %`);
    pushMetric(lang === 'zh' ? '断裂韧性' : 'Toughness', `${tensile.toughnessMJm3.toFixed(2)} MJ/m³`);
  } else if (mode === 'dsc' && dsc) {
    if (dsc.tgC !== null) pushMetric(lang === 'zh' ? '玻璃化转变 Tg' : 'Glass Trans. Tg', `${dsc.tgC.toFixed(1)} °C`);
    if (dsc.tcC !== null) pushMetric(lang === 'zh' ? '冷结晶峰 Tc' : 'Cold Cryst. Tc', `${dsc.tcC.toFixed(1)} °C`);
    if (dsc.tcEnthalpyJg !== null) pushMetric('ΔHc (10°C/min)', `${dsc.tcEnthalpyJg.toFixed(1)} J/g`);
    if (dsc.tmC !== null) pushMetric(lang === 'zh' ? '熔融峰 Tm' : 'Melting Peak Tm', `${dsc.tmC.toFixed(1)} °C`);
    if (dsc.tmEnthalpyJg !== null) pushMetric('ΔHm (10°C/min)', `${dsc.tmEnthalpyJg.toFixed(1)} J/g`);
  } else if (peakFit && peakFit.peaks.length > 0) {
    pushMetric(lang === 'zh' ? '识别特征峰数' : 'Fitted Peaks', `${peakFit.peaks.length}`);
    pushMetric(lang === 'zh' ? '全谱拟合优度 R²' : 'Global Fit R²', peakFit.r2.toFixed(5));
    pushMetric(lang === 'zh' ? '残差标准差 σ' : 'Residual σ', peakFit.residualStd.toFixed(2));
    if (peakFit.crystallinityPercent !== undefined) {
      pushMetric(lang === 'zh' ? '估算结晶度' : 'Est. Crystallinity', `${peakFit.crystallinityPercent.toFixed(1)} %`);
    }
    const topPeak = [...peakFit.peaks].sort((a, b) => b.amplitude - a.amplitude)[0];
    if (topPeak) {
      pushMetric(lang === 'zh' ? '最强主峰位置' : 'Strongest Peak', topPeak.center.toFixed(2));
      pushMetric(lang === 'zh' ? '主峰半高宽 FWHM' : 'Main FWHM', topPeak.fwhm.toFixed(3));
      if (topPeak.crystalliteSizeNm) {
        pushMetric(lang === 'zh' ? '谢乐晶粒尺寸 D' : 'Scherrer Size D', `${topPeak.crystalliteSizeNm.toFixed(1)} nm`);
      }
    }
  } else {
    pushMetric(lang === 'zh' ? '曲线条数' : 'Series Count', `${visibleSeries.length}`);
    if (visibleSeries[0]) {
      pushMetric(lang === 'zh' ? '数据点数' : 'Data Points', `${visibleSeries[0].x.length}`);
    }
  }

  slide1.addTable(summaryRows as PptxGenJS.TableRow[], {
    x: 8.72,
    y: 1.92,
    w: 3.9,
    colW: [2.25, 1.65],
    fontSize: 11,
    fontFace: lang === 'zh' ? 'Microsoft YaHei' : 'Arial',
    border: { pt: 0.5, color: isDark ? '334155' : 'CBD5E1' },
    margin: [5, 8, 5, 8],
  });

  slide1.addText(
    lang === 'zh'
      ? '由 OpenLabPlot（科研画图神器）本地生成 · 零上传保护实验隐私'
      : 'Generated locally by OpenLabPlot · 100% browser-side, zero cloud upload',
    {
      x: 0.6,
      y: 7.02,
      w: 12.1,
      h: 0.3,
      fontSize: 9,
      color: mutedText,
      align: 'right',
    }
  );

  // ==================== SLIDE 2: 600DPI ANNOTATED PUBLICATION FIGURE + PEAK TABLE ====================
  const slide2 = pptx.addSlide();
  slide2.background = { color: bgHex };

  slide2.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.1,
    fill: { color: accentHex },
  });

  slide2.addText(
    lang === 'zh' ? '出版级完整精图与分峰详情（含拟合曲线与标注）' : 'Publication-Grade Figure & Peak Deconvolution Details',
    {
      x: 0.6,
      y: 0.28,
      w: 12.0,
      h: 0.5,
      fontSize: 20,
      bold: true,
      color: primaryText,
      fontFace: lang === 'zh' ? 'Microsoft YaHei' : 'Arial',
    }
  );

  // Render crisp high-DPI snapshot of the SVG with sub-peaks, baseline & annotations
  const pngDataUrl = await svgToHighDpiPngDataUrl(svgElement, 3, theme.background);
  const hasPeakTable = peakFit && peakFit.peaks.length > 0;

  slide2.addImage({
    data: pngDataUrl,
    x: 0.55,
    y: 0.95,
    w: hasPeakTable ? 7.65 : 10.8,
    h: hasPeakTable ? 5.1 : 6.0,
    sizing: { type: 'contain', w: hasPeakTable ? 7.65 : 10.8, h: hasPeakTable ? 5.1 : 6.0 },
  });

  if (hasPeakTable && peakFit) {
    const headerRow = [
      { text: '#', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
      { text: lang === 'zh' ? '峰位' : 'Center', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
      { text: 'FWHM', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
      { text: lang === 'zh' ? '面积%' : 'Area%', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
      {
        text: mode === 'xrd' ? 'D (nm)' : 'R² loc',
        options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' },
      },
      { text: lang === 'zh' ? '参考归属' : 'Assignment', options: { bold: true, fill: { color: accentHex }, color: 'FFFFFF' } },
    ];
    const peakRows = [
      headerRow,
      ...peakFit.peaks.slice(0, 8).map((p) => [
        { text: `P${p.id}`, options: { color: primaryText, bold: true } },
        { text: p.center.toFixed(2), options: { color: primaryText } },
        { text: p.fwhm.toFixed(2), options: { color: primaryText } },
        { text: `${p.areaPercent.toFixed(1)}%`, options: { color: primaryText } },
        {
          text:
            mode === 'xrd' && p.crystalliteSizeNm
              ? p.crystalliteSizeNm.toFixed(1)
              : p.r2Local.toFixed(3),
          options: { color: primaryText },
        },
        { text: p.annotation || '—', options: { color: mutedText, fontSize: 8.5 } },
      ]),
    ];
    slide2.addTable(peakRows as PptxGenJS.TableRow[], {
      x: 8.35,
      y: 0.98,
      w: 4.65,
      colW: [0.42, 0.72, 0.65, 0.68, 0.68, 1.5],
      fontSize: 9.0,
      fontFace: lang === 'zh' ? 'Microsoft YaHei' : 'Arial',
      border: { pt: 0.5, color: isDark ? '334155' : 'CBD5E1' },
      margin: [4, 4, 4, 4],
    });
  }

  const safeFileName = (plotConfig.title || 'OpenLabPlot_Report')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 50);
  await pptx.writeFile({ fileName: `${safeFileName}.pptx` });
}
