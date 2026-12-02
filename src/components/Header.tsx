import React, { useEffect, useRef, useState } from 'react';
import { Language } from '../types';
import { t } from '../i18n';
import {
  ChevronDown,
  ClipboardPaste,
  Code2,
  Download,
  FileDown,
  FileSpreadsheet,
  FolderOpen,
  ImageDown,
  Languages,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface HeaderProps {
  lang: Language;
  onToggleLang: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
  onExportPptx: () => void;
  onOpenPython: () => void;
  onOpenPasteModal: () => void;
  onExportFitCsv: () => void;
  onExportPeaksCsv: () => void;
  hasPeakFit: boolean;
  onSaveProject: () => void;
  onOpenProject: () => void;
  exportingPptx: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  onToggleLang,
  onExportSvg,
  onExportPng,
  onExportPptx,
  onOpenPython,
  onOpenPasteModal,
  onExportFitCsv,
  onExportPeaksCsv,
  hasPeakFit,
  onSaveProject,
  onOpenProject,
  exportingPptx,
}) => {
  const ui = t(lang);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-5 py-2.5">
      <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                {ui.appName}
              </h1>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                v2.0
              </span>
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <ShieldCheck className="w-3.5 h-3.5" />
                {ui.privacyBadge}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">{ui.appSub}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenPasteModal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            {ui.pasteExcelBtn}
          </button>

          {/* Data & Project Dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-indigo-600" />
              {ui.exportMenuBtn}
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white shadow-xl border border-slate-200 py-1.5 z-50 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportFitCsv();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-indigo-600" />
                  <span>{ui.exportFitCsv}</span>
                </button>
                <button
                  type="button"
                  disabled={!hasPeakFit}
                  onClick={() => {
                    setMenuOpen(false);
                    onExportPeaksCsv();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 text-slate-700 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-cyan-600" />
                  <span>{ui.exportPeaksCsv}</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSaveProject();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 font-medium cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{ui.saveProjectBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProject();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 font-medium cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                  <span>{ui.openProjectBtn}</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenPython}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            {ui.copyPython}
          </button>

          <button
            type="button"
            onClick={onExportSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {ui.exportSvg}
          </button>

          <button
            type="button"
            onClick={onExportPng}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <ImageDown className="w-3.5 h-3.5" />
            {ui.exportPng}
          </button>

          <button
            type="button"
            onClick={onExportPptx}
            disabled={exportingPptx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {exportingPptx ? ui.exportingPptx : ui.exportPptx}
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            title="Switch Language / 切换中英文"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
        </div>
      </div>
    </header>
  );
};
