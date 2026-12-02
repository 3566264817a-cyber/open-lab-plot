import React, { useMemo, useState } from 'react';
import { ClipboardPaste, PlusCircle, Sparkles, X, AlertCircle, Table2 } from 'lucide-react';
import { Language } from '../types';
import { t, MODE_META } from '../i18n';
import { parseClipboardTable, ParsedFileResult } from '../data/parsers';

interface PasteExcelModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onApply: (parsed: ParsedFileResult, appendMode: boolean) => void;
}

const DEMO_EXCEL_TSV = `2theta\tSample_A\tSample_B
18.0\t120\t105
19.0\t145\t118
20.0\t260\t180
21.0\t1480\t920
21.5\t4210\t2850
22.0\t1620\t1140
23.0\t490\t360
23.9\t1710\t1290
24.5\t510\t390
25.3\t840\t610
26.5\t210\t175
28.0\t155\t130`;

export const PasteExcelModal: React.FC<PasteExcelModalProps> = ({
  open,
  lang,
  onClose,
  onApply,
}) => {
  const ui = t(lang);
  const [text, setText] = useState('');
  const [appendMode, setAppendMode] = useState(false);

  const preview = useMemo<{ ok: true; result: ParsedFileResult } | { ok: false; error: string } | null>(() => {
    if (!text.trim()) return null;
    try {
      const result = parseClipboardTable(text, {
        defaultName: lang === 'zh' ? 'Excel 粘贴曲线' : 'Pasted Series',
      });
      return { ok: true, result };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [text, lang]);

  if (!open) return null;

  const handleConfirm = () => {
    if (!preview || !preview.ok) return;
    onApply(preview.result, appendMode);
    setText('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ui.pasteModalTitle}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <ClipboardPaste className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{ui.pasteModalTitle}</h2>
              <p className="text-[11px] text-slate-500">
                {lang === 'zh'
                  ? '支持 2 列 (X, Y) 或多列 (X, Y1, Y2...) · 自动识别表头与单位'
                  : 'Supports 2 columns (X, Y) or multi-column (X, Y1, Y2...) with headers'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-500 cursor-pointer"
            aria-label={ui.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
              <Table2 className="w-3.5 h-3.5 text-indigo-600" />
              {lang === 'zh'
                ? '在 Excel 选中两列或多列按 Ctrl+C，再在下方按 Ctrl+V：'
                : 'Copy columns in Excel/WPS/Origin and paste below:'}
            </span>
            <button
              type="button"
              onClick={() => setText(DEMO_EXCEL_TSV)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-medium transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'zh' ? '填入测试表格试试' : 'Fill Sample Table'}
            </button>
          </div>

          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={ui.pastePlaceholder}
            rows={8}
            className="w-full rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 p-3 text-xs font-mono text-slate-800 bg-slate-50/50 outline-none resize-y"
          />

          {preview && preview.ok && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 space-y-1">
              <div className="font-semibold flex items-center justify-between">
                <span>
                  {lang === 'zh'
                    ? `识别成功：${preview.result.series.length} 条曲线 · 每条约 ${preview.result.series[0]?.x.length ?? 0} 个数据点`
                    : `Detected ${preview.result.series.length} curve(s) · ~${preview.result.series[0]?.x.length ?? 0} points`}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px]">
                  {lang === 'zh'
                    ? MODE_META[preview.result.suggestedMode].shortZh
                    : MODE_META[preview.result.suggestedMode].shortEn}
                </span>
              </div>
              <div className="text-[11px] text-emerald-700 truncate">
                {preview.result.series.map((s) => s.name).join(' · ')}
              </div>
            </div>
          )}

          {preview && !preview.ok && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{preview.error}</span>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={appendMode}
              onChange={(e) => setAppendMode(e.target.checked)}
              className="accent-indigo-600 w-4 h-4 rounded"
            />
            <PlusCircle className="w-3.5 h-3.5 text-indigo-600" />
            {lang === 'zh'
              ? '追加到当前画布曲线一起对比（不勾选则替换当前数据）'
              : 'Append to existing curves for comparison (unchecked replaces current data)'}
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
          >
            {ui.close}
          </button>
          <button
            type="button"
            disabled={!preview || !preview.ok}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            {ui.pasteApplyBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
