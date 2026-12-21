'use client';

import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';

interface PrintPreviewToolbarProps {
  title: string;
  subtitle?: string;
  onExitPreview: () => void;
  onPrint: () => void;
  printLabel?: string;
  canPrint?: boolean;
  extraControls?: React.ReactNode;
}

export default function PrintPreviewToolbar({
  title,
  subtitle,
  onExitPreview,
  onPrint,
  printLabel = 'Cetak PDF',
  canPrint = true,
  extraControls,
}: PrintPreviewToolbarProps) {
  return (
    <div
      className="print:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 max-w-[210mm] mx-auto"
      style={{ top: 'max(0px, env(safe-area-inset-top, 0px))' }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onExitPreview}
          className="btn-secondary min-h-[44px] sm:min-h-[38px] text-xs px-3 py-2 shrink-0 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Kembali</span>
        </button>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
            {title}
          </p>
          {subtitle ? (
            <p className="text-xs text-slate-600 truncate">{subtitle}</p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        {extraControls}
        {canPrint ? (
          <button
            type="button"
            onClick={onPrint}
            className="btn-primary min-h-[44px] sm:min-h-[38px] text-xs px-3.5 py-2 whitespace-nowrap flex-1 sm:flex-none"
          >
            <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{printLabel}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
