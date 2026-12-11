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
    <div className="print:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3 max-w-[210mm] mx-auto">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onExitPreview}
          className="btn-secondary text-xs px-3 py-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Detail
        </button>
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-900 truncate">{title}</p>
          {subtitle && (
            <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {extraControls}
        {canPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="btn-primary text-xs px-3.5 py-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            {printLabel}
          </button>
        )}
      </div>
    </div>
  );
}
