import { DataSeries, ExperimentMode } from '../types';
import { sortByX } from '../math/signal';

export interface ParsedFileResult {
  series: DataSeries[];
  suggestedMode: ExperimentMode;
  detectedHeaders?: { x?: string; y?: string };
}

function parseJcampDx(content: string, fileName: string): DataSeries | null {
  const lines = content.split(/\r?\n/);
  let xFactor = 1;
  let yFactor = 1;
  let firstX = NaN;
  let lastX = NaN;
  let deltaX = NaN;
  let title = fileName.replace(/\.[^.]+$/, '');
  let inXyData = false;
  let mode: 'xydata' | 'xypoints' = 'xydata';

  const xs: number[] = [];
  const ys: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('$$')) continue;
    if (line.startsWith('##')) {
      const upper = line.toUpperCase();
      if (upper.startsWith('##TITLE=')) title = line.slice(8).trim() || title;
      else if (upper.startsWith('##XFACTOR=')) xFactor = parseFloat(line.split('=')[1]) || 1;
      else if (upper.startsWith('##YFACTOR=')) yFactor = parseFloat(line.split('=')[1]) || 1;
      else if (upper.startsWith('##FIRSTX=')) firstX = parseFloat(line.split('=')[1]);
      else if (upper.startsWith('##LASTX=')) lastX = parseFloat(line.split('=')[1]);
      else if (upper.startsWith('##DELTAX=')) deltaX = parseFloat(line.split('=')[1]);
      else if (upper.startsWith('##XYDATA=')) {
        inXyData = true;
        mode = 'xydata';
      } else if (upper.startsWith('##XYPOINTS=')) {
        inXyData = true;
        mode = 'xypoints';
      } else if (upper.startsWith('##END=')) {
        inXyData = false;
      } else {
        inXyData = false;
      }
      continue;
    }

    if (!inXyData) continue;
    if (mode === 'xypoints') {
      const pairs = line.split(/[;\s]+/).filter(Boolean);
      for (const p of pairs) {
        const parts = p.split(',').map(Number);
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          xs.push(parts[0] * xFactor);
          ys.push(parts[1] * yFactor);
        }
      }
    } else {
      const nums = line
        .replace(/,/g, ' ')
        .split(/\s+/)
        .map(Number)
        .filter((v) => Number.isFinite(v));
      if (nums.length >= 2) {
        const rowX = nums[0] * xFactor;
        const step = Number.isFinite(deltaX) ? deltaX : 1;
        for (let k = 1; k < nums.length; k++) {
          xs.push(rowX + (k - 1) * step);
          ys.push(nums[k] * yFactor);
        }
      }
    }
  }

  if (xs.length < 3) return null;
  // Re-calibrate deltaX if FIRSTX/LASTX provided
  if (Number.isFinite(firstX) && Number.isFinite(lastX) && !Number.isFinite(deltaX) && xs.length > 1) {
    const step = (lastX - firstX) / (xs.length - 1);
    for (let i = 0; i < xs.length; i++) xs[i] = firstX + i * step;
  }

  const sorted = sortByX(xs, ys);
  return {
    id: `series-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: title,
    x: sorted.x,
    y: sorted.y,
    visible: true,
    sourceFile: fileName,
  };
}

/**
 * Heuristically detect experiment type from filename, header names, and X/Y numeric range.
 */
export function detectExperimentMode(
  fileName: string,
  headerText: string,
  x: number[],
  y: number[]
): ExperimentMode {
  const combined = `${fileName} ${headerText}`.toLowerCase();
  if (/xrd|2theta|2-theta|diffract|theta|bragg/.test(combined)) return 'xrd';
  if (/ftir|ir|wavenumber|cm-1|cm\^-1|transmittance|absorbance|\.jdx/.test(combined)) return 'ftir';
  if (/dsc|heat\s*flow|endo|exo|enthalpy|tg|tga/.test(combined)) return 'dsc';
  if (/stress|strain|tensile|modulus|mpa|gpa|拉伸|应力|应变/.test(combined)) return 'tensile';

  if (x.length >= 5) {
    const xMin = Math.min(...x);
    const xMax = Math.max(...x);
    const yMin = Math.min(...y);
    const yMax = Math.max(...y);
    if (xMax > 1500 && xMin >= 350 && xMax <= 4500) return 'ftir';
    if (xMin >= 2 && xMax <= 120 && yMin >= -50 && yMax > 100) return 'xrd';
    if (xMin >= -100 && xMax >= 150 && xMax <= 600 && Math.abs(yMax - yMin) < 30) return 'dsc';
    if (xMin >= -1 && xMin <= 2 && xMax > 1 && xMax <= 600 && yMin >= -2 && yMax > 5 && yMax < 2500) {
      return 'tensile';
    }
  }
  return 'xy';
}

/**
 * Parse open ASCII/tabular scientific files (.csv, .tsv, .txt, .xy, .dat, .jdx).
 * Automatically skips instrument metadata headers, supports multi-Y columns, and sorts X monotonically.
 */
export function parseLabFile(content: string, fileName: string): ParsedFileResult {
  if (/\.jdx$|\.dx$/i.test(fileName) || /^##TITLE=/m.test(content)) {
    const jdx = parseJcampDx(content, fileName);
    if (jdx) {
      return {
        series: [jdx],
        suggestedMode: detectExperimentMode(fileName, content.slice(0, 600), jdx.x, jdx.y),
      };
    }
  }

  const lines = content.split(/\r?\n/);
  const headerLines: string[] = [];
  let columnHeaders: string[] = [];
  const rows: number[][] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith(';')) {
      headerLines.push(trimmed);
      continue;
    }

    // Split by comma, tab, semicolon, or whitespace
    const tokens = trimmed.split(/[\t,;]+|\s+/).filter(Boolean);
    const nums = tokens.map((tok) => Number(tok));
    const numericCount = nums.filter((v) => Number.isFinite(v)).length;

    if (numericCount >= 2 && numericCount === tokens.length) {
      rows.push(nums);
    } else if (rows.length === 0) {
      headerLines.push(trimmed);
      if (tokens.length >= 2) {
        columnHeaders = trimmed.split(/[\t,;]+/).map((s) => s.trim().replace(/^"|"$/g, ''));
      }
    }
  }

  if (rows.length < 3) {
    throw new Error(`未能从 ${fileName} 中解析出有效的数值列（至少需要 2 列数字数据）。`);
  }

  const colCount = Math.min(...rows.map((r) => r.length));
  const baseName = fileName.replace(/\.[^.]+$/, '');
  const series: DataSeries[] = [];

  for (let c = 1; c < Math.min(colCount, 8); c++) {
    const rawX = rows.map((r) => r[0]);
    const rawY = rows.map((r) => r[c]);
    const sorted = sortByX(rawX, rawY);
    const colLabel =
      colCount === 2
        ? baseName
        : columnHeaders[c]
          ? `${baseName} · ${columnHeaders[c]}`
          : `${baseName} · 列${c + 1}`;
    series.push({
      id: `series-${Date.now()}-${c}-${Math.random().toString(36).slice(2, 6)}`,
      name: colLabel,
      x: sorted.x,
      y: sorted.y,
      visible: true,
      sourceFile: fileName,
    });
  }

  const first = series[0];
  const suggestedMode = detectExperimentMode(
    fileName,
    headerLines.join(' '),
    first.x,
    first.y
  );

  return {
    series,
    suggestedMode,
    detectedHeaders:
      columnHeaders.length >= 2
        ? { x: columnHeaders[0], y: columnHeaders[1] }
        : undefined,
  };
}
