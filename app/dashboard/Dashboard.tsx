'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FileClock,
  FileWarning,
  PackageOpen,
  ShoppingCart,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import type { Tables } from '@/lib/database.types';
import type { MonitoringSummaryAlerts } from './monitoring/queries';
import { fmtDateID, fmtRp, fmtRpCompact } from '@/lib/format';
import PageHeader from '@/components/ui/PageHeader';
import EmptyState from '@/components/ui/EmptyState';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import AnnualTargetBanner from '@/components/AnnualTargetBanner';
import { StatusBadge } from '@/components/ui/status-badges';
import {
  AgingStackedBar,
  CashInByCustomerChart,
  KpiSparkline,
  RevenueCashTrendChart,
  type AgingSummary,
  type CustomerCashInPoint,
  type MonthlyTrendPoint,
} from '@/components/DashboardCharts';

interface Props {
  userName: string;
  userRole?: string | null;
  todayISO: string;
  monitoringAlerts?: MonitoringSummaryAlerts | null;
  kpi: {
    omsetBulanIni: number;
    targetBulanIni: number;
    omsetTahunIni: number;
    targetTahunIni: number;
    currentYear: number;
    currentMonth: number;
    uangMasukBulanIni: number;
    piutangBeredar: number;
    pesananAktif: number;
  };
  recentTrx: Tables<'v_transaction_lifecycle'>[];
  customerLogos?: Record<string, string | null>;
  trendData: MonthlyTrendPoint[];
  cashInByCustomer: CustomerCashInPoint[];
  agingTotals: AgingSummary;
}

function paymentTone(
  status: string | null,
): 'success' | 'info' | 'danger' | 'neutral' {
  const s = (status || '').toLowerCase();
  if (s === 'paid') return 'success';
  if (s === 'partial') return 'info';
  if (s === 'unpaid') return 'danger';
  return 'neutral';
}

function paymentLabel(status: string | null): string {
  const s = (status || '').toLowerCase();
  if (s === 'paid') return 'Lunas';
  if (s === 'partial') return 'Parsial';
  if (s === 'unpaid') return 'Belum Bayar';
  return status || 'Belum Tagih';
}

function deliveryLabel(status: string | null): string {
  if (status === 'Completed') return 'Terkirim';
  if (status === 'Partial') return 'Parsial';
  return 'Belum Kirim';
}

function deliveryTone(
  status: string | null,
): 'success' | 'info' | 'neutral' {
  if (status === 'Completed') return 'success';
  if (status === 'Partial') return 'info';
  return 'neutral';
}

export default function DashboardClient({
  userName,
  userRole = null,
  todayISO,
  monitoringAlerts = null,
  kpi,
  recentTrx,
  customerLogos = {},
  trendData,
  cashInByCustomer,
  agingTotals,
}: Props) {
  const canViewTargets = userRole === 'atasan' || userRole === 'superadmin';
  const omsetSpark = trendData.map((d) => d.omset);
  const cashSpark = trendData.map((d) => d.uangMasuk);
  const piutangSpark = trendData.map((d) => d.piutang);
  const soSpark = trendData.map((d) => d.soCount);

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      {/* ─── HEADER ─── */}
      <PageHeader
        title={`Selamat datang, ${userName}`}
        subtitle="Ringkasan performa penjualan, arus kas, dan status operasional hari ini."
        meta={
          <span>
            Per tanggal:{' '}
            <strong className="text-slate-700">{fmtDateID(todayISO)}</strong>
          </span>
        }
        actions={
          userRole === 'atasan' || userRole === 'superadmin' ? (
            <Link href="/dashboard/monitoring" className="btn-primary text-xs">
              Buka Monitoring
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          ) : (
            <Link
              href="/dashboard/quotations/create"
              className="btn-primary text-xs"
            >
              Buat Quotation
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )
        }
      />

      {/* ─── BANNER TARGET TAHUNAN PERUSAHAAN (KHUSUS ATASAN & SUPERADMIN) ─── */}
      {canViewTargets && (
        <AnnualTargetBanner
          year={kpi.currentYear}
          currentMonth={kpi.currentMonth}
          annualTarget={kpi.targetTahunIni}
          annualActual={kpi.omsetTahunIni}
          canEdit={canViewTargets}
        />
      )}

      {/* ─── LANTAI 1: 4 KARTU KPI FLAT ERP + SPARKLINE ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Omset Bulan Ini */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Omset Bulan Ini
              </p>
              <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {fmtRp(kpi.omsetBulanIni)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" strokeWidth={2} />
            </div>
          </div>
          <div className="space-y-1">
            <KpiSparkline values={omsetSpark} color="#2563eb" />
            {canViewTargets && kpi.targetBulanIni > 0 ? (
              <p className="text-[11px] text-slate-600 tabular-nums">
                Target bulan ini:{' '}
                <strong className="text-slate-800">
                  {fmtRpCompact(kpi.targetBulanIni)}
                </strong>{' '}
                (
                <span className="font-bold text-blue-700">
                  {Math.round((kpi.omsetBulanIni / kpi.targetBulanIni) * 100)}%
                </span>
                )
              </p>
            ) : (
              <p className="text-[11px] text-slate-600">
                Total invoice aktif diterbitkan bulan berjalan
              </p>
            )}
          </div>
        </div>

        {/* KPI 2: Uang Masuk Bulan Ini */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Uang Masuk Bulan Ini
              </p>
              <p className="text-xl sm:text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {fmtRp(kpi.uangMasukBulanIni)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" strokeWidth={2} />
            </div>
          </div>
          <div className="space-y-1">
            <KpiSparkline values={cashSpark} color="#059669" />
            <p className="text-[11px] text-slate-600">
              Pembayaran pelanggan diterima bulan berjalan
            </p>
          </div>
        </div>

        {/* KPI 3: Sisa Piutang Berjalan */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sisa Piutang Berjalan
              </p>
              <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {fmtRp(kpi.piutangBeredar)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" strokeWidth={2} />
            </div>
          </div>
          <div className="space-y-1">
            <KpiSparkline values={piutangSpark} color="#e11d48" />
            <p className="text-[11px] text-slate-600 tabular-nums">
              {agingTotals.d1_30 + agingTotals.d31_60 + agingTotals.d60_plus > 0 ? (
                <span className="text-rose-600 font-semibold">
                  Overdue:{' '}
                  {fmtRpCompact(
                    agingTotals.d1_30 +
                      agingTotals.d31_60 +
                      agingTotals.d60_plus,
                  )}
                </span>
              ) : (
                'Tidak ada piutang jatuh tempo'
              )}
            </p>
          </div>
        </div>

        {/* KPI 4: SO Belum Dikirim */}
        <Link
          href={
            userRole === 'atasan'
              ? '/dashboard/monitoring?tab=pesanan&alert=old_no_do'
              : '/dashboard/sales-orders?kirim=belum'
          }
          className="group bg-white rounded-xl border border-slate-200 hover:border-blue-300 shadow-sm p-4 flex flex-col justify-between gap-3 transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                SO Belum Dikirim
              </p>
              <p className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {kpi.pesananAktif}{' '}
                <span className="text-sm font-medium text-slate-500">
                  Dokumen
                </span>
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" strokeWidth={2} />
            </div>
          </div>
          <div className="space-y-1">
            <KpiSparkline values={soSpark} color="#64748b" />
            <p className="text-[11px] font-medium text-blue-600 group-hover:text-blue-700 inline-flex items-center gap-1">
              Belum ada Surat Jalan (DO)
              <ArrowRight className="w-3 h-3" />
            </p>
          </div>
        </Link>
      </div>

      {/* ─── STRIP ALARM PERLU PERHATIAN (ADMIN, ATASAN & SUPERADMIN) ─── */}
      {monitoringAlerts && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Perlu Perhatian Hari Ini
              </h2>
              <p className="text-xs text-slate-500">
                {userRole === 'atasan' || userRole === 'superadmin'
                  ? 'Pilih indikator untuk langsung membedah rincian di halaman Monitoring.'
                  : 'Ringkasan dokumen yang membutuhkan tindak lanjut operasional hari ini.'}
              </p>
            </div>
            {(userRole === 'atasan' || userRole === 'superadmin') && (
              <Link
                href="/dashboard/monitoring"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
              >
                Monitoring Lengkap
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <Link
              href={
                userRole === 'atasan' || userRole === 'superadmin'
                  ? '/dashboard/monitoring?tab=pesanan&alert=overdue'
                  : '/dashboard/invoices?status=Unpaid'
              }
              className="p-3 rounded-lg border border-slate-200 hover:border-rose-300 hover:bg-rose-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-rose-700">
                <span>Invoice Overdue</span>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {monitoringAlerts.overdueInvoiceCount}
              </p>
              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                {fmtRpCompact(monitoringAlerts.overdueInvoiceTotal)}
              </p>
            </Link>

            <Link
              href={
                userRole === 'atasan' || userRole === 'superadmin'
                  ? '/dashboard/monitoring?tab=pesanan&alert=old_no_do'
                  : '/dashboard/sales-orders?kirim=belum'
              }
              className="p-3 rounded-lg border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-amber-800">
                <span>SO Belum DO &gt;14h</span>
                <Clock className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {monitoringAlerts.oldNoDoCount14d}
              </p>
              <p className="text-[11px] text-slate-500">
                Melewati ambang 14 hr
              </p>
            </Link>

            <Link
              href={
                userRole === 'atasan' || userRole === 'superadmin'
                  ? '/dashboard/monitoring?tab=pesanan&alert=done_no_inv'
                  : '/dashboard/sales-orders?kirim=selesai&tagih=belum'
              }
              className="p-3 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-blue-700">
                <span>DO Selesai Blm INV</span>
                <FileWarning className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {monitoringAlerts.doneNoInvoiceCount}
              </p>
              <p className="text-[11px] text-slate-500">Siap ditagih</p>
            </Link>

            <Link
              href={
                userRole === 'atasan' || userRole === 'superadmin'
                  ? '/dashboard/monitoring?tab=pesanan&alert=not_purchased'
                  : '/dashboard/sales-orders?beli=belum'
              }
              className="p-3 rounded-lg border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-amber-800">
                <span>SO Belum Dibeli</span>
                <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {monitoringAlerts.notPurchasedSoCount}
              </p>
              <p className="text-[11px] text-slate-500">
                Belum beli ke vendor
              </p>
            </Link>

            <Link
              href={
                userRole === 'atasan' || userRole === 'superadmin'
                  ? '/dashboard/monitoring?tab=qo-expired'
                  : '/dashboard/quotations?status=expired'
              }
              className="p-3 rounded-lg border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-amber-800">
                <span>Quotation Expired</span>
                <FileClock className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {monitoringAlerts.staleQuotationCount}
              </p>
              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                {fmtRpCompact(monitoringAlerts.staleQuotationTotal)}
              </p>
            </Link>

            <Link
              href={
                userRole === 'atasan' || userRole === 'superadmin'
                  ? '/dashboard/monitoring?tab=qo-lost'
                  : '/dashboard/quotations?status=lost'
              }
              className="p-3 rounded-lg border border-slate-200 hover:border-rose-300 hover:bg-rose-50/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-rose-700">
                <span>Quotation Lost</span>
                <FileWarning className="w-3.5 h-3.5 shrink-0" />
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {monitoringAlerts.lostQuotationCount}
              </p>
              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                {fmtRpCompact(monitoringAlerts.lostQuotationTotal)}
              </p>
            </Link>
          </div>
        </div>
      )}

      {/* ─── LANTAI 2: GRAFIK UTAMA (TREN 6 BLN + UANG MASUK PER CUSTOMER) ─── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7">
          <RevenueCashTrendChart data={trendData} />
        </div>
        <div className="xl:col-span-5">
          <CashInByCustomerChart data={cashInByCustomer} />
        </div>
      </div>

      {/* ─── LANTAI 3: AGING PIUTANG (STACKED BAR HORIZONTAL) ─── */}
      <AgingStackedBar aging={agingTotals} />

      {/* ─── LANTAI 4: AKTIVITAS TRANSAKSI TERKINI (TABEL ERP RAPAT) ─── */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="erp-card-header">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Aktivitas Transaksi Terkini
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              6 pesanan terbaru beserta status pengiriman dan pembayarannya
            </p>
          </div>
          <Link
            href="/dashboard/reports"
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
          >
            Lihat Laporan
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {recentTrx.length === 0 ? (
          <EmptyState
            compact
            icon={<PackageOpen className="w-5 h-5" />}
            title="Belum ada transaksi"
            description="Transaksi Sales Order terbaru akan ditampilkan di sini."
          />
        ) : (
          <>
            {/* Kartu Mobile (< md) */}
            <div className="md:hidden divide-y divide-slate-200">
              {recentTrx.map((trx, idx) => (
                <div key={trx.so_id ?? idx} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CustomerAvatar
                        companyName={trx.company_name || '-'}
                        logoPath={
                          trx.customer_id
                            ? (customerLogos[trx.customer_id] ?? null)
                            : null
                        }
                        size="list"
                      />
                      <div className="min-w-0">
                        {trx.so_id ? (
                          <Link
                            href={`/dashboard/sales-orders/${trx.so_id}`}
                            className="font-mono text-xs font-semibold text-blue-700 hover:underline block"
                          >
                            {trx.so_number}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs font-semibold text-slate-700 block">
                            {trx.so_number || '-'}
                          </span>
                        )}
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {trx.company_name || '-'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                      {fmtRp(trx.total_order_value || 0)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 tabular-nums">
                      {trx.so_date ? fmtDateID(trx.so_date) : '-'}
                      {trx.po_number ? ` · PO: ${trx.po_number}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge tone={deliveryTone(trx.delivery_status)} dot>
                        {deliveryLabel(trx.delivery_status)}
                      </StatusBadge>
                      <StatusBadge tone={paymentTone(trx.payment_status)} dot>
                        {paymentLabel(trx.payment_status)}
                      </StatusBadge>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Tabel Desktop (>= md) */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Aktivitas transaksi terkini"
              className="hidden md:block overflow-x-auto custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            >
              <table className="erp-table min-w-[680px]">
              <thead>
                <tr>
                  <th>No. SO</th>
                  <th>Pelanggan</th>
                  <th>Tanggal SO</th>
                  <th className="text-center">Pengiriman</th>
                  <th className="text-center">Pembayaran</th>
                  <th className="text-right">Nilai Pesanan</th>
                </tr>
              </thead>
              <tbody>
                {recentTrx.map((trx, idx) => (
                  <tr key={trx.so_id ?? idx}>
                    <td className="font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                      {trx.so_id ? (
                        <Link
                          href={`/dashboard/sales-orders/${trx.so_id}`}
                          className="hover:underline"
                        >
                          {trx.so_number}
                        </Link>
                      ) : (
                        trx.so_number || '-'
                      )}
                    </td>
                    <td>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CustomerAvatar
                          companyName={trx.company_name || '-'}
                          logoPath={
                            trx.customer_id
                              ? (customerLogos[trx.customer_id] ?? null)
                              : null
                          }
                          size="list"
                        />
                        <div className="min-w-0">
                          {trx.customer_id ? (
                            <Link
                              href={`/dashboard/customers/${trx.customer_id}`}
                              className="text-sm font-semibold text-slate-800 hover:text-blue-600 truncate max-w-[230px] block"
                              title={trx.company_name || ''}
                            >
                              {trx.company_name || '-'}
                            </Link>
                          ) : (
                            <p
                              className="text-sm font-semibold text-slate-800 truncate max-w-[230px]"
                              title={trx.company_name || ''}
                            >
                              {trx.company_name || '-'}
                            </p>
                          )}
                          {trx.po_number && (
                            <p className="text-[11px] text-slate-600">
                              PO: {trx.po_number}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {trx.so_date ? fmtDateID(trx.so_date) : '-'}
                    </td>
                    <td className="text-center whitespace-nowrap">
                      <StatusBadge tone={deliveryTone(trx.delivery_status)} dot>
                        {deliveryLabel(trx.delivery_status)}
                      </StatusBadge>
                    </td>
                    <td className="text-center whitespace-nowrap">
                      <StatusBadge tone={paymentTone(trx.payment_status)} dot>
                        {paymentLabel(trx.payment_status)}
                      </StatusBadge>
                    </td>
                    <td className="text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {fmtRp(trx.total_order_value || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
