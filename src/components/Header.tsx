import React from 'react';
import { Language } from '../types';
import { t } from '../i18n';
import {
  Download,
  FileSpreadsheet,
  Code2,
  ShieldCheck,
  Languages,
  Sparkles,
  ImageDown,
} from 'lucide-react';

interface HeaderProps {
  lang: Language;
  onToggleLang: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  onExportPptx: () => void;
  onOpenPython: () => void;
  exportingPptx: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  onToggleLang,
  onExportSvg,
  onExportPng,
  onExportPptx,
  onOpenPython,
  exportingPptx,
}) => {
  const ui = t(lang);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 py-3">
      <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-sm">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                {ui.appName}
              </h1>
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <ShieldCheck className="w-3.5 h-3.5" />
                {ui.privacyBadge}
              </span>
            </div>
            <p className="text-xs text-slate-500">{ui.appSub}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onExportPptx}
            disabled={exportingPptx}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {exportingPptx ? ui.exportingPptx : ui.exportPptx}
          </button>

          <button
            onClick={onExportPng}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
          >
            <ImageDown className="w-4 h-4" />
            {ui.exportPng}
          </button>

          <button
            onClick={onExportSvg}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {ui.exportSvg}
          </button>

          <button
            onClick={onOpenPython}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs sm:text-sm font-medium transition-colors cursor-pointer"
          >
            <Code2 className="w-4 h-4" />
            {ui.copyPython}
          </button>

          <button
            onClick={onToggleLang}
            title="Switch Language / 切换中英文"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Languages className="w-4 h-4" />
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
        </div>
      </div>
    </header>
  );
};
