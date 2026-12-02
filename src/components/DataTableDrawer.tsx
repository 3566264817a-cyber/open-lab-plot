import React, { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Copy,
  Plus,
  Table2,
  Trash2,
  X,
  ClipboardPaste,
} from 'lucide-react';
import { DataSeries, Language } from '../types';
import { t } from '../i18n';
import {
  deleteSeriesRow,
  insertSeriesRow,
  seriesToTsv,
  sortSeriesByX,
  updateSeriesCell,
} from '../data/parsers';

interface DataTableDrawerProps {
  open: boolean;
  lang: Language;
  series: DataSeries[];
  xHeader?: string;
  yHeader?: string;
  onUpdateSeries: (seriesId: string, updated: DataSeries) => void;
  onOpenPasteModal: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface EditingCell {
  row: number;
  axis: 'x' | 'y';
  draft: string;
}

const PAGE_SIZE = 300;

export const DataTableDrawer: React.FC<DataTableDrawerProps> = ({
  open,
  lang,
  series,
  xHeader,
  yHeader,
  onUpdateSeries,
  onOpenPasteModal,
  onClose,
  onNotify,
}) => {
  const ui = t(lang);
  const [selectedId, setSelectedId] = useState<string>(series[0]?.id ?? '');
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [copied, setCopied] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (!series.some((s) => s.id === selectedId)) {
      setSelectedId(series[0]?.id ?? '');
      setPage(0);
    }
  }, [series, selectedId]);

  if (!open) return null;

  const activeSeries = series.find((s) => s.id === selectedId) ?? series[0];
  if (!activeSeries) return null;

  const totalRows = activeSeries.x.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const startIdx = safePage * PAGE_SIZE;
  const endIdx = Math.min(totalRows, startIdx + PAGE_SIZE);

  const startEdit = (row: number, axis: 'x' | 'y') => {
    const val = axis === 'x' ? activeSeries.x[row] : activeSeries.y[row];
    setEditing({ row, axis, draft: String(val) });
  };

  const commitEdit = () => {
    if (!editing) return;
    const parsed = Number(editing.draft.trim());
    if (Number.isFinite(parsed)) {
      const updated = updateSeriesCell(activeSeries, editing.row, editing.axis, parsed);
      onUpdateSeries(activeSeries.id, updated);
    }
    setEditing(null);
  };

  const handleCopyTsv = async () => {
    const tsv = seriesToTsv(series, { x: xHeader || 'X', y: yHeader || activeSeries.name });
    try {
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      onNotify(
        lang === 'zh'
          ? '已复制为制表符表格，可直接去 Excel / Origin 粘贴！'
          : 'Copied TSV table — ready to paste into Excel or Origin!'
      );
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify(lang === 'zh' ? '浏览器剪贴板写入受限' : 'Clipboard write blocked');
    }
  };

  return (
    <aside
      className="w-full xl:w-[350px] shrink-0 bg-white border-t xl:border-t-0 xl:border-l border-slate-200 flex flex-col h-[360px] xl:h-auto xl:max-h-[600px]"
      aria-label={ui.dataTableTitle}
    >
      {/* Drawer Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Table2 className="w-4 h-4 text-indigo-600 shrink-0" />
          <div className="truncate">
            <div className="text-xs font-bold text-slate-900 truncate">{ui.dataTableBtn}</div>
            <div className="text-[10px] text-slate-500 truncate">
              {lang === 'zh'
                ? `双击数字直接改 · 共 ${totalRows} 行`
                : `Double-click cell to edit · ${totalRows} rows`}
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-slate-200 text-slate-500 cursor-pointer shrink-0"
          title={ui.close}
          aria-label={ui.close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Curve Tabs if multiple */}
      {series.length > 1 && (
        <div className="px-2.5 py-1.5 border-b border-slate-100 bg-slate-50/50 flex items-center gap-1 overflow-x-auto custom-scrollbar">
          {series.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setSelectedId(s.id);
                setEditing(null);
                setPage(0);
              }}
              className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                s.id === activeSeries.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
              title={s.name}
            >
              {s.name.length > 14 ? `${s.name.slice(0, 13)}…` : s.name}
            </button>
          ))}
        </div>
      )}

      {/* Action Strip */}
      <div className="px-2.5 py-1.5 border-b border-slate-200 flex flex-wrap items-center gap-1.5 bg-white">
        <button
          type="button"
          onClick={() => onUpdateSeries(activeSeries.id, insertSeriesRow(activeSeries))}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          {ui.addRowBtn}
        </button>

        <button
          type="button"
          onClick={() => onUpdateSeries(activeSeries.id, sortSeriesByX(activeSeries))}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
          title={lang === 'zh' ? '按 X 轴从小到大排序' : 'Sort ascending by X'}
        >
          <ArrowUpDown className="w-3 h-3" />
          {lang === 'zh' ? '排 X' : 'Sort X'}
        </button>

        <button
          type="button"
          onClick={handleCopyTsv}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          {ui.copyTsvBtn}
        </button>

        <button
          type="button"
          onClick={onOpenPasteModal}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-medium cursor-pointer ml-auto"
        >
          <ClipboardPaste className="w-3 h-3" />
          {lang === 'zh' ? '重粘' : 'Paste'}
        </button>
      </div>

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto custom-scrollbar">
        <table className="w-full text-xs border-collapse font-mono">
          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="py-1.5 px-2 text-center font-sans text-[11px] font-semibold w-10 border-r border-slate-200">
                #
              </th>
              <th
                className="py-1.5 px-2 text-right font-sans text-[11px] font-semibold border-r border-slate-200 truncate max-w-[110px]"
                title={xHeader || 'X'}
              >
                {xHeader ? xHeader.slice(0, 12) : 'X'}
              </th>
              <th
                className="py-1.5 px-2 text-right font-sans text-[11px] font-semibold border-r border-slate-200 truncate max-w-[110px]"
                title={yHeader || activeSeries.name}
              >
                {yHeader ? yHeader.slice(0, 12) : 'Y'}
              </th>
              <th className="py-1.5 px-1.5 text-center w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activeSeries.x.slice(startIdx, endIdx).map((xv, offset) => {
              const rowIdx = startIdx + offset;
              const yv = activeSeries.y[rowIdx];
              const isEditX = editing?.row === rowIdx && editing.axis === 'x';
              const isEditY = editing?.row === rowIdx && editing.axis === 'y';

              return (
                <tr key={rowIdx} className="hover:bg-indigo-50/40 group">
                  <td className="py-1 px-2 text-center text-[10px] text-slate-400 bg-slate-50/70 border-r border-slate-100 select-none">
                    {rowIdx + 1}
                  </td>

                  <td
                    onDoubleClick={() => startEdit(rowIdx, 'x')}
                    className="py-0.5 px-2 text-right text-slate-800 border-r border-slate-100 cursor-text"
                    title={lang === 'zh' ? '双击修改 X' : 'Double-click to edit X'}
                  >
                    {isEditX ? (
                      <input
                        type="number"
                        step="any"
                        autoFocus
                        value={editing.draft}
                        onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit();
                          if (e.key === 'Escape') setEditing(null);
                        }}
                        className="w-full text-right bg-white border border-indigo-500 rounded px-1 py-0.5 text-xs outline-none"
                      />
                    ) : (
                      <span>{xv}</span>
                    )}
                  </td>

                  <td
                    onDoubleClick={() => startEdit(rowIdx, 'y')}
                    className="py-0.5 px-2 text-right text-slate-800 border-r border-slate-100 cursor-text"
                    title={lang === 'zh' ? '双击修改 Y' : 'Double-click to edit Y'}
                  >
                    {isEditY ? (
                      <input
                        type="number"
                        step="any"
                        autoFocus
                        value={editing.draft}
                        onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                        onBlur={commitEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEdit();
                          if (e.key === 'Escape') setEditing(null);
                        }}
                        className="w-full text-right bg-white border border-indigo-500 rounded px-1 py-0.5 text-xs outline-none"
                      />
                    ) : (
                      <span>{yv}</span>
                    )}
                  </td>

                  <td className="py-0.5 px-1 text-center">
                    <button
                      type="button"
                      disabled={totalRows <= 2}
                      onClick={() => onUpdateSeries(activeSeries.id, deleteSeriesRow(activeSeries, rowIdx))}
                      className="p-0.5 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-25 cursor-pointer"
                      title={lang === 'zh' ? '删除此行' : 'Delete row'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer for huge datasets */}
      {totalPages > 1 && (
        <div className="px-3 py-1.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-600">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="px-2 py-0.5 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            {lang === 'zh' ? '上一页' : 'Prev'}
          </button>
          <span>
            {startIdx + 1}–{endIdx} / {totalRows}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="px-2 py-0.5 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
          >
            {lang === 'zh' ? '下一页' : 'Next'}
          </button>
        </div>
      )}
    </aside>
  );
};
