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
  if (/xrd|2theta|2-theta|2θ|diffract|theta|bragg|衍射/.test(combined)) return 'xrd';
  if (/ftir|ir|wavenumber|cm-1|cm\^-1|cm⁻¹|transmittance|absorbance|波数|红外|\.jdx/.test(combined)) return 'ftir';
  if (/dsc|heat\s*flow|endo|exo|enthalpy|tg|tga|热流|温度/.test(combined)) return 'dsc';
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

type TableDelimiter = 'tab' | 'semicolon' | 'comma' | 'whitespace';

function detectTableDelimiter(lines: string[]): TableDelimiter {
  let tabCount = 0;
  let semiCount = 0;
  let commaCount = 0;
  const sample = lines.slice(0, 30);
  for (const line of sample) {
    if (line.includes('\t')) tabCount++;
    if (line.includes(';')) semiCount++;
    if (line.includes(',')) commaCount++;
  }
  if (tabCount >= Math.max(1, sample.length * 0.3)) return 'tab';
  if (semiCount >= Math.max(1, sample.length * 0.4)) return 'semicolon';
  if (commaCount >= Math.max(1, sample.length * 0.4)) return 'comma';
  return 'whitespace';
}

function splitTableRow(rawLine: string, delimiter: TableDelimiter): string[] {
  let cells: string[];
  if (delimiter === 'tab') {
    cells = rawLine.split('\t');
  } else if (delimiter === 'semicolon') {
    cells = rawLine.split(';');
  } else if (delimiter === 'comma') {
    cells = rawLine.split(',');
  } else {
    cells = rawLine.trim().split(/\s+/);
  }
  // Trim trailing empty cells caused by Excel trailing tabs
  while (cells.length > 0 && cells[cells.length - 1].trim() === '') {
    cells.pop();
  }
  return cells.map((c) => c.trim().replace(/^"(.*)"$/, '$1').trim());
}

function parseTableNumber(token: string, delimiter: TableDelimiter): number {
  const cleaned = token.trim();
  if (!cleaned) return NaN;
  if (delimiter === 'tab') {
    // Allow thousand-separator commas like "1,234.56" when tab-delimited (Excel / WPS)
    const noThousands = cleaned.replace(/,(?=\d{3}(?:\.\d+)?$)/g, '');
    return Number(noThousands);
  }
  if (delimiter === 'semicolon') {
    // Allow European decimal comma when semicolon-delimited (e.g. "12,34")
    if (/^[+-]?\d+,\d+(?:[eE][+-]?\d+)?$/.test(cleaned)) {
      return Number(cleaned.replace(',', '.'));
    }
  }
  return Number(cleaned);
}

/**
 * Parse clipboard table pasted directly from Excel, WPS Spreadsheets, Google Sheets,
 * OriginLab worksheets (including multi-row Long Name / Units / Comments headers), or CSV/TSV text.
 * Supports 2 columns (X, Y) or multi-column (X, Y1, Y2, ..., Yn), even with ragged Y column lengths.
 */
export function parseClipboardTable(
  text: string,
  options: { defaultName?: string; minRows?: number } = {}
): ParsedFileResult {
  const defaultName = options.defaultName ?? '粘贴数据';
  const minRows = options.minRows ?? 2;

  const nonEmptyLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);

  if (nonEmptyLines.length < minRows) {
    throw new Error('剪贴板中未检测到有效表格数据（请至少复制 2 列 × 2 行数字）。');
  }

  const dataCandidateLines = nonEmptyLines.filter((l) => {
    const t = l.trim();
    return !t.startsWith('#') && !t.startsWith('//');
  });
  const delimiter = detectTableDelimiter(dataCandidateLines);

  const headerLines: string[] = [];
  const headerRows: string[][] = [];
  const numericRows: number[][] = [];
  let maxCols = 0;

  for (const rawLine of nonEmptyLines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
      headerLines.push(trimmed);
      continue;
    }

    const cells = splitTableRow(rawLine, delimiter);
    if (cells.length < 2) {
      if (numericRows.length === 0) headerLines.push(trimmed);
      continue;
    }

    const parsed = cells.map((c) => parseTableNumber(c, delimiter));
    const nonEmptyCount = cells.filter((c) => c.length > 0).length;
    const finiteCount = parsed.filter((v) => Number.isFinite(v)).length;

    // A numeric data row must have valid X (col 0) and at least one valid Y, and mostly numeric cells
    const isDataRow =
      Number.isFinite(parsed[0]) &&
      finiteCount >= 2 &&
      finiteCount >= Math.ceil(nonEmptyCount * 0.6);

    if (isDataRow) {
      numericRows.push(parsed);
      if (parsed.length > maxCols) maxCols = parsed.length;
    } else if (numericRows.length === 0) {
      headerLines.push(trimmed);
      headerRows.push(cells);
    }
  }

  if (numericRows.length < minRows || maxCols < 2) {
    throw new Error('未能从剪贴板中解析出有效的数字列（请从 Excel / WPS / Origin 复制至少 2 列数字）。');
  }

  // Extract column names (first header row) and optional units (second header row, Origin style)
  const primaryHeaders = headerRows[0] ?? [];
  const unitRow =
    headerRows.length >= 2 && headerRows[1].length >= 2 ? headerRows[1] : undefined;

  const formatAxisHeader = (colIdx: number): string | undefined => {
    const name = primaryHeaders[colIdx]?.trim();
    const unit = unitRow?.[colIdx]?.trim();
    if (!name) return undefined;
    if (unit && !name.includes(unit) && unit.length <= 16) {
      return `${name} (${unit})`;
    }
    return name;
  };

  const series: DataSeries[] = [];
  const maxSeriesCols = Math.min(maxCols, 17); // up to 16 Y series

  for (let c = 1; c < maxSeriesCols; c++) {
    const rawX: number[] = [];
    const rawY: number[] = [];
    for (const row of numericRows) {
      if (c < row.length && Number.isFinite(row[0]) && Number.isFinite(row[c])) {
        rawX.push(row[0]);
        rawY.push(row[c]);
      }
    }
    if (rawX.length < minRows) continue;

    const sorted = sortByX(rawX, rawY);
    const colHeader = primaryHeaders[c]?.trim();
    const label =
      colHeader ||
      (maxCols === 2 ? defaultName : `${defaultName} · 列${c + 1}`);

    series.push({
      id: `paste-${Date.now()}-${c}-${Math.random().toString(36).slice(2, 6)}`,
      name: label,
      x: sorted.x,
      y: sorted.y,
      visible: true,
      sourceFile: 'clipboard_paste.tsv',
    });
  }

  if (series.length === 0) {
    throw new Error('未找到有效的成对 (X, Y) 数值列。');
  }

  const first = series[0];
  const suggestedMode = detectExperimentMode(
    defaultName,
    headerLines.join(' '),
    first.x,
    first.y
  );

  const xHeader = formatAxisHeader(0);
  const yHeader = formatAxisHeader(1);

  return {
    series,
    suggestedMode,
    detectedHeaders: xHeader || yHeader ? { x: xHeader, y: yHeader } : undefined,
  };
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

  const baseName = fileName.replace(/\.[^.]+$/, '');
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
  const series: DataSeries[] = [];

  for (let c = 1; c < Math.min(colCount, 17); c++) {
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

/**
 * Immutably update a single cell in a DataSeries (for Excel-like live data table editing).
 */
export function updateSeriesCell(
  series: DataSeries,
  rowIndex: number,
  axis: 'x' | 'y',
  newValue: number,
  options: { sortX?: boolean } = {}
): DataSeries {
  if (!Number.isFinite(newValue)) return series;
  if (rowIndex < 0 || rowIndex >= series.x.length || rowIndex >= series.y.length) {
    return series;
  }
  const nextX = [...series.x];
  const nextY = [...series.y];
  if (axis === 'x') nextX[rowIndex] = newValue;
  else nextY[rowIndex] = newValue;

  if (options.sortX) {
    const sorted = sortByX(nextX, nextY);
    return { ...series, x: sorted.x, y: sorted.y };
  }
  return { ...series, x: nextX, y: nextY };
}

/**
 * Immutably insert a row into a DataSeries (defaults to appending a smart extrapolated point).
 */
export function insertSeriesRow(
  series: DataSeries,
  rowIndex?: number,
  xVal?: number,
  yVal?: number
): DataSeries {
  const n = series.x.length;
  const idx = rowIndex === undefined ? n : Math.max(0, Math.min(n, rowIndex));

  let nextXVal = xVal;
  let nextYVal = yVal;

  if (nextXVal === undefined || !Number.isFinite(nextXVal)) {
    if (n === 0) {
      nextXVal = 0;
    } else if (idx === n) {
      const step = n >= 2 ? series.x[n - 1] - series.x[n - 2] : 1;
      nextXVal = Number((series.x[n - 1] + step).toFixed(4));
    } else if (idx === 0) {
      const step = n >= 2 ? series.x[1] - series.x[0] : 1;
      nextXVal = Number((series.x[0] - step).toFixed(4));
    } else {
      nextXVal = Number(((series.x[idx - 1] + series.x[idx]) * 0.5).toFixed(4));
    }
  }

  if (nextYVal === undefined || !Number.isFinite(nextYVal)) {
    if (n === 0) {
      nextYVal = 0;
    } else if (idx === n) {
      nextYVal = series.y[n - 1];
    } else if (idx === 0) {
      nextYVal = series.y[0];
    } else {
      nextYVal = Number(((series.y[idx - 1] + series.y[idx]) * 0.5).toFixed(4));
    }
  }

  const nextX = [...series.x.slice(0, idx), nextXVal, ...series.x.slice(idx)];
  const nextY = [...series.y.slice(0, idx), nextYVal, ...series.y.slice(idx)];
  return { ...series, x: nextX, y: nextY };
}

/**
 * Immutably delete a row from a DataSeries (keeps at least 2 points so charts stay valid).
 */
export function deleteSeriesRow(series: DataSeries, rowIndex: number): DataSeries {
  if (series.x.length <= 2) return series;
  if (rowIndex < 0 || rowIndex >= series.x.length) return series;
  return {
    ...series,
    x: [...series.x.slice(0, rowIndex), ...series.x.slice(rowIndex + 1)],
    y: [...series.y.slice(0, rowIndex), ...series.y.slice(rowIndex + 1)],
  };
}

/**
 * Sort a DataSeries monotonically ascending by X.
 */
export function sortSeriesByX(series: DataSeries): DataSeries {
  const sorted = sortByX(series.x, series.y);
  return { ...series, x: sorted.x, y: sorted.y };
}

/**
 * Serialize one or more DataSeries to Excel/Origin-ready TSV text for clipboard copying.
 */
export function seriesToTsv(
  seriesList: DataSeries[],
  headers?: { x?: string; y?: string }
): string {
  if (seriesList.length === 0) return '';
  if (seriesList.length === 1) {
    const s = seriesList[0];
    const lines = [`${headers?.x || 'X'}\t${headers?.y || s.name}`];
    for (let i = 0; i < s.x.length; i++) {
      lines.push(`${s.x[i]}\t${s.y[i]}`);
    }
    return lines.join('\n');
  }

  const maxLen = Math.max(...seriesList.map((s) => s.x.length));
  const headerCols = [headers?.x || 'X', ...seriesList.map((s) => s.name)];
  const lines = [headerCols.join('\t')];
  const baseX = seriesList[0].x;
  for (let i = 0; i < maxLen; i++) {
    const row: string[] = [i < baseX.length ? String(baseX[i]) : ''];
    for (const s of seriesList) {
      row.push(i < s.y.length ? String(s.y[i]) : '');
    }
    lines.push(row.join('\t'));
  }
  return lines.join('\n');
}
