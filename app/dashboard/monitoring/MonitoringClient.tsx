'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  FileClock,
  FileWarning,
  Percent,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { fmtDateID, fmtRpCompact } from '@/lib/format';
import PageHeader from '@/components/ui/PageHeader';
import AnnualTargetBanner from '@/components/AnnualTargetBanner';
import { StatusBadge } from '@/components/ui/status-badges';
import type { MonitoringData } from './queries';
import type { MonitoringTab, OrderAlertFilter } from './tabs/shared';
import { OrdersTab } from './tabs/OrdersTab';
import { MarginTab } from './tabs/MarginTab';
import { LostQuotationsTab, StaleQuotationsTab } from './tabs/QuotationsTab';
import { PiutangTab } from './tabs/PiutangTab';

const TAB_ORDER: readonly MonitoringTab[] = [
  'pesanan',
  'margin',
  'qo-expired',
  'qo-lost',
  'piutang',
];

function resolveInitialTab(tab?: string): MonitoringTab {
  if (tab === 'qo-basi' || tab === 'qo-expired') return 'qo-expired';
  if (tab === 'qo-lost' || tab === 'margin' || tab === 'piutang') return tab;
  return 'pesanan';
}

function resolveInitialAlert(alert?: string): OrderAlertFilter {
  if (
    alert === 'all' ||
    alert === 'overdue' ||
    alert === 'old_no_do' ||
    alert === 'done_no_inv' ||
    alert === 'not_purchased'
  ) {
    return alert;
  }
  return 'attention';
}

export default function MonitoringClient({
  data,
  initialTab,
  initialAlertFilter,
}: {
  data: MonitoringData;
  initialTab?: string;
  initialAlertFilter?: string;
}) {
  const [activeTab, setActiveTab] = useState<MonitoringTab>(() =>
    resolveInitialTab(initialTab),
  );
  const [orderAlertFilter, setOrderAlertFilter] = useState<OrderAlertFilter>(
    () => resolveInitialAlert(initialAlertFilter),
  );
  // Ambang SO lama belum DO: default 14 hari karena barang sering indent vendor China
  const [noDoThresholdDays, setNoDoThresholdDays] = useState<number>(14);

  const tabButtonRefs = useRef<Record<MonitoringTab, HTMLButtonElement | null>>({
    pesanan: null,
    margin: null,
    'qo-expired': null,
    'qo-lost': null,
    piutang: null,
  });
  const workspaceRef = useRef<HTMLDivElement>(null);

  // Sinkronkan tab & filter alert ke query URL agar refresh mempertahankan posisi kerja
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('tab', activeTab);
    if (activeTab === 'pesanan' && orderAlertFilter !== 'attention') {
      url.searchParams.set('alert', orderAlertFilter);
    } else {
      url.searchParams.delete('alert');
    }
    window.history.replaceState(null, '', url.toString());
  }, [activeTab, orderAlertFilter]);

  const oldNoDoCountDynamic = useMemo(
    () =>
      data.orders.filter(
        (o) =>
          o.delivery_status === 'belum' && o.days_since_so > noDoThresholdDays,
      ).length,
    [data.orders, noDoThresholdDays],
  );

  const targetProgressPct =
    data.kpi.targetBulanIni > 0
      ? Math.min(
          100,
          Math.round((data.kpi.omsetBulanIni / data.kpi.targetBulanIni) * 100),
        )
      : null;

  const scrollToWorkspace = useCallback(() => {
    const el = workspaceRef.current;
    if (!el || typeof window === 'undefined') return;
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    el.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const jumpToOrderAlert = useCallback(
    (filter: OrderAlertFilter) => {
      setActiveTab('pesanan');
      setOrderAlertFilter(filter);
      scrollToWorkspace();
    },
    [scrollToWorkspace],
  );

  const jumpToTab = useCallback(
    (tab: MonitoringTab) => {
      setActiveTab(tab);
      scrollToWorkspace();
    },
    [scrollToWorkspace],
  );

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      let nextIndex = currentIndex;
      if (e.key === 'ArrowRight') {
        nextIndex = (currentIndex + 1) % TAB_ORDER.length;
      } else if (e.key === 'ArrowLeft') {
        nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
      } else if (e.key === 'Home') {
        nextIndex = 0;
      } else if (e.key === 'End') {
        nextIndex = TAB_ORDER.length - 1;
      } else {
        return;
      }

      e.preventDefault();
      const nextTab = TAB_ORDER[nextIndex];
      setActiveTab(nextTab);
      const btn = tabButtonRefs.current[nextTab];
      if (btn) {
        btn.focus();
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    [],
  );

  const totalActionItems =
    data.alerts.overdueInvoiceCount +
    oldNoDoCountDynamic +
    data.alerts.doneNoInvoiceCount +
    data.alerts.notPurchasedSoCount +
    data.alerts.staleQuotationCount +
    data.alerts.lostQuotationCount;

  const tabs = useMemo(
    () =>
      [
        {
          id: 'pesanan' as const,
          label: 'Monitoring Pesanan',
          count: data.orders.length,
        },
        {
          id: 'margin' as const,
          label: 'Margin Pesanan',
          count: data.margins.length,
        },
        {
          id: 'qo-expired' as const,
          label: 'Quotation Expired',
          count: data.staleQuotations.length,
        },
        {
          id: 'qo-lost' as const,
          label: 'Quotation Lost',
          count: data.lostQuotations.length,
        },
        {
          id: 'piutang' as const,
          label: 'Piutang & Aging',
          count: data.agingByCustomer.length,
        },
      ] as const,
    [
      data.orders.length,
      data.margins.length,
      data.staleQuotations.length,
      data.lostQuotations.length,
      data.agingByCustomer.length,
    ],
  );

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-12">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Monitoring Eksekutif' },
        ]}
        title="Monitoring Eksekutif"
        subtitle="Pantau jalur pesanan (SO), sisa kirim, margin per pesanan, quotation expired & lost, dan umur piutang."
        meta={
          <span>
            Per tanggal:{' '}
            <strong className="text-slate-800">{fmtDateID(data.todayISO)}</strong>
          </span>
        }
      />

      {data.truncationWarnings && data.truncationWarnings.length > 0 ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5 shadow-sm"
        >
          <AlertTriangle
            className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-bold">
              Sebagian data Monitoring terpotong batas muat: angka ringkasan
              mungkin belum mencakup seluruh riwayat lama.
            </p>
            <ul className="list-disc list-inside space-y-0.5 text-amber-900">
              {data.truncationWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {/* BANNER TARGET TAHUNAN PERUSAHAAN (DEPAN MATA) */}
      <AnnualTargetBanner
        year={data.kpi.currentYear}
        currentMonth={data.kpi.currentMonth}
        annualTarget={data.kpi.targetTahunIni}
        annualActual={data.kpi.omsetTahunIni}
        canEdit
      />

      {/* STRIP RINGKASAN KPI BULAN INI (1 WADAH TERPADU) */}
      <section
        aria-label="Ringkasan kinerja bulan ini"
        className="bg-white rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Omset Bulan Ini
            </span>
            <TrendingUp
              className="w-4 h-4 text-blue-600 shrink-0"
              aria-hidden="true"
            />
          </div>
          <div className="text-xl font-bold text-slate-900 tabular-nums">
            {fmtRpCompact(data.kpi.omsetBulanIni)}
          </div>
          {targetProgressPct !== null ? (
            <div className="space-y-1 pt-0.5">
              <div className="flex justify-between text-xs font-medium text-slate-600 tabular-nums">
                <span>Target: {fmtRpCompact(data.kpi.targetBulanIni)}</span>
                <span className="text-blue-700 font-semibold">
                  {targetProgressPct}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-blue-600"
                  style={{ width: `${targetProgressPct}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-600">
              Target bulan ini belum diset
            </p>
          )}
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Uang Masuk (Cash-In)
            </span>
            <Wallet
              className="w-4 h-4 text-emerald-600 shrink-0"
              aria-hidden="true"
            />
          </div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums">
            {fmtRpCompact(data.kpi.cashInBulanIni)}
          </div>
          <p className="text-xs text-slate-600">
            Total pembayaran diterima bulan ini
          </p>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Piutang Berjalan
            </span>
            <AlertTriangle
              className="w-4 h-4 text-rose-600 shrink-0"
              aria-hidden="true"
            />
          </div>
          <div className="text-xl font-bold text-slate-900 tabular-nums">
            {fmtRpCompact(data.kpi.totalPiutang)}
          </div>
          <p className="text-xs font-semibold text-rose-700 tabular-nums">
            Overdue: {fmtRpCompact(data.kpi.totalOverdue)} (
            {data.alerts.overdueInvoiceCount} inv)
          </p>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Estimasi Margin Bulan Ini
            </span>
            <Percent
              className="w-4 h-4 text-slate-600 shrink-0"
              aria-hidden="true"
            />
          </div>
          {data.kpi.marginBulanIni !== null ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {fmtRpCompact(data.kpi.marginBulanIni)}
                </span>
                {data.kpi.marginPctBulanIni !== null ? (
                  <StatusBadge tone="success" className="tabular-nums">
                    {data.kpi.marginPctBulanIni.toFixed(1)}%
                  </StatusBadge>
                ) : null}
              </div>
              <p className="text-xs text-slate-600">
                Dari {data.kpi.marginCompleteCountMonth} SO lengkap
                {data.kpi.marginIncompleteCountMonth > 0
                  ? ` · ${data.kpi.marginIncompleteCountMonth} belum ada data beli`
                  : ''}
              </p>
            </>
          ) : (
            <>
              <div className="text-sm font-semibold text-slate-700 pt-0.5">
                Data beli belum lengkap
              </div>
              <p className="text-xs text-slate-600">
                Belum ada SO bulan ini yang terhubung ke pembelian
              </p>
            </>
          )}
        </div>
      </section>

      {/* ANTREAN TINDAK LANJUT (ACTION STRIP RINGKAS) */}
      <section aria-label="Antrean tindak lanjut" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-slate-700">
            Antrean Tindak Lanjut ({totalActionItems} item perlu dicek)
          </h2>
          <span className="text-xs text-slate-600">
            Klik item di bawah untuk langsung memfilter daftar kerja
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            aria-pressed={
              activeTab === 'pesanan' && orderAlertFilter === 'overdue'
            }
            onClick={() => jumpToOrderAlert('overdue')}
            className={`text-left min-h-[76px] p-3 rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'pesanan' && orderAlertFilter === 'overdue'
                ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-400'
                : data.alerts.overdueInvoiceCount > 0
                  ? 'bg-white border-rose-200 hover:border-rose-300 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-rose-700">
              <span className="truncate">Invoice Overdue</span>
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900">
                {data.alerts.overdueInvoiceCount}
              </span>
              <span className="text-[11px] font-medium text-slate-600 truncate">
                {fmtRpCompact(data.alerts.overdueInvoiceTotal)}
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={
              activeTab === 'pesanan' && orderAlertFilter === 'old_no_do'
            }
            onClick={() => jumpToOrderAlert('old_no_do')}
            className={`text-left min-h-[76px] p-3 rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'pesanan' && orderAlertFilter === 'old_no_do'
                ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400'
                : oldNoDoCountDynamic > 0
                  ? 'bg-white border-amber-200 hover:border-amber-300 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-amber-800">
              <span className="truncate">Belum DO &gt;{noDoThresholdDays}h</span>
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900">
                {oldNoDoCountDynamic}
              </span>
              <span className="text-[11px] text-slate-600 truncate">
                SO indent
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={
              activeTab === 'pesanan' && orderAlertFilter === 'done_no_inv'
            }
            onClick={() => jumpToOrderAlert('done_no_inv')}
            className={`text-left min-h-[76px] p-3 rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'pesanan' && orderAlertFilter === 'done_no_inv'
                ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-400'
                : data.alerts.doneNoInvoiceCount > 0
                  ? 'bg-white border-blue-200 hover:border-blue-300 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-blue-700">
              <span className="truncate">Siap Tagih</span>
              <FileWarning className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900">
                {data.alerts.doneNoInvoiceCount}
              </span>
              <span className="text-[11px] text-slate-600 truncate">
                DO blm INV
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={
              activeTab === 'pesanan' && orderAlertFilter === 'not_purchased'
            }
            onClick={() => jumpToOrderAlert('not_purchased')}
            className={`text-left min-h-[76px] p-3 rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'pesanan' && orderAlertFilter === 'not_purchased'
                ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400'
                : data.alerts.notPurchasedSoCount > 0
                  ? 'bg-white border-amber-200 hover:border-amber-300 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-amber-800">
              <span className="truncate">Belum Dibeli</span>
              <ShoppingCart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900">
                {data.alerts.notPurchasedSoCount}
              </span>
              <span className="text-[11px] text-slate-600 truncate">
                SO tanpa PO
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={activeTab === 'qo-expired'}
            onClick={() => jumpToTab('qo-expired')}
            className={`text-left min-h-[76px] p-3 rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'qo-expired'
                ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400'
                : data.alerts.staleQuotationCount > 0
                  ? 'bg-white border-amber-200 hover:border-amber-300 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-amber-800">
              <span className="truncate">QO Expired</span>
              <FileClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900">
                {data.alerts.staleQuotationCount}
              </span>
              <span className="text-[11px] font-medium text-slate-600 truncate">
                {fmtRpCompact(data.alerts.staleQuotationTotal)}
              </span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={activeTab === 'qo-lost'}
            onClick={() => jumpToTab('qo-lost')}
            className={`text-left min-h-[76px] p-3 rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'qo-lost'
                ? 'bg-rose-50 border-rose-400 ring-1 ring-rose-400'
                : data.alerts.lostQuotationCount > 0
                  ? 'bg-white border-rose-200 hover:border-rose-300 shadow-sm'
                  : 'bg-slate-50 border-slate-200 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-rose-700">
              <span className="truncate">QO Lost (&gt;30h)</span>
              <FileWarning className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </div>
            <div className="flex items-baseline justify-between gap-1 mt-1.5 tabular-nums">
              <span className="text-xl font-bold text-slate-900">
                {data.alerts.lostQuotationCount}
              </span>
              <span className="text-[11px] font-medium text-slate-600 truncate">
                {fmtRpCompact(data.alerts.lostQuotationTotal)}
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* WORKSPACE TABS (AKSESIBEL DENGAN KEYBOARD NAVIGATION) */}
      <div ref={workspaceRef} className="scroll-mt-4 space-y-4">
        <div
          role="tablist"
          aria-label="Kategori Monitoring Eksekutif"
          className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto custom-scrollbar"
        >
          {tabs.map((tab, idx) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[tab.id] = el;
                }}
                id={`monitoring-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                  isActive
                    ? 'text-blue-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                    isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
                {isActive ? (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t-full"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          aria-labelledby={`monitoring-tab-${activeTab}`}
        >
          {activeTab === 'pesanan' ? (
            <OrdersTab
              orders={data.orders}
              orderAlertFilter={orderAlertFilter}
              onOrderAlertFilterChange={setOrderAlertFilter}
              noDoThresholdDays={noDoThresholdDays}
              onNoDoThresholdChange={setNoDoThresholdDays}
            />
          ) : activeTab === 'margin' ? (
            <MarginTab
              margins={data.margins}
              marginByMonth={data.marginByMonth}
              marginByCustomer={data.marginByCustomer}
            />
          ) : activeTab === 'qo-expired' ? (
            <StaleQuotationsTab
              quotations={data.staleQuotations}
              totalValue={data.alerts.staleQuotationTotal}
            />
          ) : activeTab === 'qo-lost' ? (
            <LostQuotationsTab
              quotations={data.lostQuotations}
              totalValue={data.alerts.lostQuotationTotal}
            />
          ) : (
            <PiutangTab
              agingTotals={data.agingTotals}
              agingByCustomer={data.agingByCustomer}
              upcomingInvoices14d={data.upcomingInvoices14d}
            />
          )}
        </div>
      </div>
    </div>
  );
}
