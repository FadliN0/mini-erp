import React from 'react';

function Bar({ className = 'h-4 w-full' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-block rounded-lg ${className}`}
    />
  );
}

/**
 * Skeleton standar untuk halaman daftar (Produk, Pelanggan, Vendor, Pembelian, QO, SO, DO, Invoice, User, Audit Log).
 */
export function ListPageSkeleton({
  withStats = true,
  rows = 6,
}: {
  withStats?: boolean;
  rows?: number;
}) {
  return (
    <div
      aria-busy="true"
      className="space-y-6 max-w-[1500px] mx-auto pb-12"
    >
      <p className="sr-only" role="status" aria-live="polite">
        Memuat halaman...
      </p>

      {/* Header Card */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2.5 flex-1">
          <Bar className="h-7 w-52 max-w-[70%]" />
          <Bar className="h-4 w-80 max-w-[90%]" />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Bar className="h-10 w-28 rounded-xl" />
          <Bar className="h-10 w-36 rounded-xl" />
        </div>
      </div>

      {/* Ringkasan KPI */}
      {withStats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
            >
              <Bar className="h-3 w-28" />
              <Bar className="h-7 w-36" />
              <Bar className="h-3 w-24" />
            </div>
          ))}
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3 justify-between">
        <Bar className="h-10 w-full sm:max-w-md rounded-xl" />
        <div className="flex gap-2">
          <Bar className="h-10 w-24 rounded-xl" />
          <Bar className="h-10 w-28 rounded-xl" />
        </div>
      </div>

      {/* Tabel Data */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 grid grid-cols-4 sm:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Bar
              key={i}
              className={`h-3 w-20 ${i >= 4 ? 'hidden sm:block' : ''}`}
            />
          ))}
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: rows }).map((_, i) => (
            <div
              key={i}
              className="px-5 py-4 grid grid-cols-4 sm:grid-cols-6 gap-4 items-center"
            >
              <Bar className="h-4 w-24" />
              <Bar className="h-4 w-40 max-w-full col-span-2" />
              <Bar className="h-4 w-24" />
              <Bar className="h-6 w-20 rounded-full hidden sm:block" />
              <Bar className="h-8 w-20 rounded-lg hidden sm:block ml-auto" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton untuk halaman analitik (Dashboard Beranda, Monitoring Eksekutif, Target & KPI, Laporan).
 */
export function DashboardSkeleton() {
  return (
    <div
      aria-busy="true"
      className="space-y-6 max-w-[1500px] mx-auto pb-12"
    >
      <p className="sr-only" role="status" aria-live="polite">
        Memuat ringkasan data...
      </p>

      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2.5 flex-1">
          <Bar className="h-7 w-60 max-w-[75%]" />
          <Bar className="h-4 w-96 max-w-[95%]" />
        </div>
        <Bar className="h-10 w-44 rounded-xl shrink-0" />
      </div>

      {/* 4 Kartu KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3"
          >
            <Bar className="h-3 w-32" />
            <Bar className="h-8 w-40" />
            <Bar className="h-2.5 w-full rounded-full" />
          </div>
        ))}
      </div>

      {/* Panel Grafik / Tab */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <Bar className="h-5 w-48" />
          <Bar className="h-56 w-full rounded-xl" />
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <Bar className="h-5 w-40" />
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <Bar className="h-4 w-36" />
                <Bar className="h-4 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton untuk halaman detail dokumen cetak A4 (QO, SO, DO, Invoice).
 */
export function DocumentDetailSkeleton() {
  return (
    <div
      aria-busy="true"
      className="w-full max-w-[1200px] mx-auto space-y-6 pb-10"
    >
      <p className="sr-only" role="status" aria-live="polite">
        Memuat detail dokumen...
      </p>

      {/* Panel Kontrol Atas */}
      <div className="w-full max-w-[210mm] mx-auto bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Bar className="h-10 w-10 rounded-xl" />
          <div className="space-y-2">
            <Bar className="h-3 w-20" />
            <Bar className="h-7 w-32 rounded-lg" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Bar className="h-10 w-24 rounded-xl" />
          <Bar className="h-10 w-28 rounded-xl" />
        </div>
      </div>

      {/* Kertas A4 Skeleton */}
      <div className="w-full max-w-[210mm] mx-auto bg-white rounded-2xl border border-slate-200 shadow-lg p-8 sm:p-12 space-y-8">
        <div className="flex justify-between items-start gap-6">
          <div className="space-y-2.5 flex-1">
            <Bar className="h-10 w-28" />
            <Bar className="h-5 w-56" />
            <Bar className="h-3 w-72 max-w-full" />
          </div>
          <div className="space-y-2 text-right">
            <Bar className="h-8 w-44 ml-auto" />
            <Bar className="h-4 w-32 ml-auto" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="p-4 rounded-xl border border-slate-100 space-y-2.5">
            <Bar className="h-3 w-20" />
            <Bar className="h-5 w-48" />
            <Bar className="h-3 w-full" />
            <Bar className="h-3 w-4/5" />
          </div>
          <div className="p-4 rounded-xl border border-slate-100 space-y-2.5">
            <Bar className="h-3 w-24" />
            <Bar className="h-4 w-full" />
            <Bar className="h-4 w-3/4" />
            <Bar className="h-8 w-full rounded-lg" />
          </div>
        </div>

        <div className="space-y-3">
          <Bar className="h-9 w-full rounded-lg" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Bar key={i} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton untuk halaman detail/form (Detail Pembelian, Tambah Data, Edit).
 */
export function FormPageSkeleton() {
  return (
    <div aria-busy="true" className="max-w-5xl mx-auto space-y-6 pb-10">
      <p className="sr-only" role="status" aria-live="polite">
        Memuat halaman...
      </p>

      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <Bar className="h-7 w-52" />
          <Bar className="h-4 w-72 max-w-full" />
        </div>
        <Bar className="h-10 w-28 rounded-xl shrink-0" />
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Bar className="h-3 w-24" />
              <Bar className="h-11 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <Bar className="h-44 w-full rounded-xl" />
      </div>
    </div>
  );
}
