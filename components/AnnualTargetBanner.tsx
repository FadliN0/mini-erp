'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarRange, Target } from 'lucide-react';
import { fmtRp, fmtRpCompact } from '@/lib/format';

interface AnnualTargetBannerProps {
  year: number;
  currentMonth: number; // 1-12
  annualTarget: number;
  annualActual: number;
  canEdit?: boolean;
}

export default function AnnualTargetBanner({
  year,
  currentMonth,
  annualTarget,
  annualActual,
  canEdit = false,
}: AnnualTargetBannerProps) {
  const hasTarget = annualTarget > 0;
  const pct = hasTarget ? (annualActual / annualTarget) * 100 : 0;
  const clippedPct = Math.min(Math.max(pct, 0), 100);
  const gap = annualTarget - annualActual;
  const clampedMonth = Math.min(Math.max(currentMonth, 1), 12);
  const timeElapsedPct = Math.round((clampedMonth / 12) * 100);
  const monthsRemaining = Math.max(1, 12 - clampedMonth + 1);
  const avgNeededPerMonth = gap > 0 ? Math.ceil(gap / monthsRemaining) : 0;

  const statusMeta = !hasTarget
    ? {
        label: 'Belum Diatur',
        accentBorder: 'border-l-slate-400',
        iconBg: 'bg-slate-100 text-slate-600',
        badgeClass: 'bg-slate-100 text-slate-700 ring-slate-500/20',
        barClass: 'bg-slate-300',
        pctClass: 'text-slate-500',
      }
    : pct >= 100
      ? {
          label: 'Target Tercapai',
          accentBorder: 'border-l-emerald-600',
          iconBg: 'bg-emerald-50 text-emerald-700',
          badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
          barClass: 'bg-emerald-500',
          pctClass: 'text-emerald-700',
        }
      : pct >= 75
        ? {
            label: 'Mendekati Target',
            accentBorder: 'border-l-amber-500',
            iconBg: 'bg-amber-50 text-amber-700',
            badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/20',
            barClass: 'bg-amber-500',
            pctClass: 'text-amber-700',
          }
        : {
            label: 'Perlu Dorongan',
            accentBorder: 'border-l-blue-600',
            iconBg: 'bg-blue-50 text-blue-700',
            badgeClass: 'bg-blue-50 text-blue-700 ring-blue-600/20',
            barClass: 'bg-blue-600',
            pctClass: 'text-blue-700',
          };

  return (
    <section
      aria-label={`Tracking Target Tahunan Perusahaan ${year}`}
      className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${statusMeta.accentBorder} shadow-sm p-4 sm:p-5 space-y-4`}
    >
      {/* Baris Atas: Judul, Status, & Aksi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${statusMeta.iconBg}`}
          >
            <Target className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Target Tahunan Perusahaan {year}
              </h2>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ring-1 ring-inset ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Akumulasi omzet invoice aktif sepanjang {year} (YTD)
            </p>
          </div>
        </div>

        {canEdit ? (
          <Link
            href={`/dashboard/customer-targets?month=${clampedMonth}&year=${year}`}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-xs font-bold text-slate-700 hover:text-blue-700 transition-colors shrink-0"
          >
            {hasTarget ? 'Atur Target' : 'Set Target Tahunan'}
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {/* Baris Angka Utama + Persentase */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span
            className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 tabular-nums"
            title={fmtRp(annualActual)}
          >
            {fmtRp(annualActual)}
          </span>
          <span
            className="text-xs sm:text-sm font-semibold text-slate-600 tabular-nums"
            title={hasTarget ? fmtRp(annualTarget) : undefined}
          >
            {hasTarget
              ? `/ target ${fmtRp(annualTarget)}`
              : '(Target tahunan belum diatur)'}
          </span>
        </div>

        <div
          className={`text-2xl sm:text-3xl font-black tabular-nums leading-none ${statusMeta.pctClass}`}
        >
          {hasTarget ? `${pct.toFixed(1)}%` : '-'}
        </div>
      </div>

      {/* Progress Bar + Penanda Kuartal & Waktu Berjalan */}
      <div className="space-y-2">
        <div className="relative">
          <div
            role="progressbar"
            aria-label={`Pencapaian target tahunan ${year}`}
            aria-valuenow={hasTarget ? Math.round(pct) : 0}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-3 w-full rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/80 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${statusMeta.barClass}`}
              style={{ width: `${hasTarget ? clippedPct : 0}%` }}
            />
          </div>
          {/* Penanda kuartal 25%, 50%, 75% */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/4 w-px bg-white/80 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-px bg-white/80 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-3/4 w-px bg-white/80 pointer-events-none"
          />
          {hasTarget && timeElapsedPct > 0 && timeElapsedPct < 100 ? (
            <div
              title={`Waktu berjalan: Bulan ${clampedMonth}/12 (${timeElapsedPct}%)`}
              className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-800 rounded-full pointer-events-none"
              style={{ left: `${timeElapsedPct}%` }}
            />
          ) : null}
        </div>

        {/* Baris Metrik Pendukung */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 pt-2 border-t border-slate-100 text-xs tabular-nums">
          <div>
            <span className="text-slate-500 font-medium">Sisa Target: </span>
            {!hasTarget ? (
              <span className="text-slate-600 font-semibold">Belum diatur</span>
            ) : gap > 0 ? (
              <strong className="text-slate-900">{fmtRpCompact(gap)}</strong>
            ) : (
              <strong className="text-emerald-700">
                Terlampaui +{fmtRpCompact(Math.abs(gap))}
              </strong>
            )}
          </div>

          <div className="sm:text-center">
            {hasTarget && gap > 0 ? (
              <>
                <span className="text-slate-500 font-medium">
                  Butuh rata-rata:{' '}
                </span>
                <strong className="text-slate-900">
                  {fmtRpCompact(avgNeededPerMonth)}/bln
                </strong>
                <span className="text-slate-500">
                  {' '}
                  ({monthsRemaining} bln tersisa)
                </span>
              </>
            ) : hasTarget ? (
              <span className="text-emerald-700 font-semibold">
                Target tahunan sudah terpenuhi
              </span>
            ) : (
              <span className="text-slate-500">
                Atur target di menu Target &amp; KPI
              </span>
            )}
          </div>

          <div className="sm:text-right inline-flex sm:justify-end items-center gap-1.5 text-slate-600">
            <CalendarRange
              className="w-3.5 h-3.5 text-slate-500 shrink-0"
              aria-hidden="true"
            />
            <span>
              Waktu berjalan:{' '}
              <strong className="text-slate-800">
                Bulan {clampedMonth}/12 ({timeElapsedPct}%)
              </strong>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
