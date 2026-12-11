'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { fmtDateID, fmtRp, fmtRpCompact } from '@/lib/format';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import type { MonitoringData, MonitoringOrderRow } from './queries';

type MonitoringTab = 'pesanan' | 'margin' | 'qo-basi' | 'piutang';
type OrderAlertFilter =
  | 'attention'
  | 'all'
  | 'overdue'
  | 'old_no_do'
  | 'done_no_inv'
  | 'not_purchased';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ags',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function fmtMonthKey(key: string): string {
  const [y, m] = key.split('-');
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12) return `${MONTH_LABELS[idx]} ${y}`;
  return key;
}

function resolveInitialTab(tab?: string): MonitoringTab {
  if (tab === 'margin' && IS_PURCHASING_ENABLED) return tab;
  if (tab === 'qo-basi' || tab === 'piutang') return tab;
  return 'pesanan';
}

function resolveInitialAlert(alert?: string): OrderAlertFilter {
  if (
    alert === 'all' ||
    alert === 'overdue' ||
    alert === 'old_no_do' ||
    alert === 'done_no_inv' ||
    (alert === 'not_purchased' && IS_PURCHASING_ENABLED)
  ) {
    return alert;
  }
  return 'attention';
}

function PurchaseBadge({ status }: { status: MonitoringOrderRow['purchase_status'] }) {
  if (status === 'sudah') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
        Sudah
      </span>
    );
  }
  if (status === 'sebagian') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20">
        Sebagian
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20">
      Belum
    </span>
  );
}

function DeliveryBadge({ status }: { status: MonitoringOrderRow['delivery_status'] }) {
  if (status === 'selesai') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
        Selesai
      </span>
    );
  }
  if (status === 'dalam') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20">
        Sebagian
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/15">
      Belum
    </span>
  );
}

function InvoiceBadge({ status }: { status: MonitoringOrderRow['invoice_status'] }) {
  if (status === 'terbit') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
        Terbit
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-500/15">
      Belum
    </span>
  );
}

function PaymentBadge({ status }: { status: MonitoringOrderRow['payment_status'] }) {
  switch (status) {
    case 'lunas':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
          Lunas
        </span>
      );
    case 'overdue':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/25">
          Overdue
        </span>
      );
    case 'partial':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20">
          Partial
        </span>
      );
    case 'belum':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20">
          Belum
        </span>
      );
    default:
      return <span className="text-xs text-slate-400">—</span>;
  }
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
  // Ambang SO lama belum DO — default 14 hari karena barang sering indent vendor China
  const [noDoThresholdDays, setNoDoThresholdDays] = useState<number>(14);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderCustomerFilter, setOrderCustomerFilter] = useState('');
  const [expandedSoIds, setExpandedSoIds] = useState<Set<string>>(new Set());

  // Tab Margin state
  const [marginMonthFilter, setMarginMonthFilter] = useState<string>('all');
  const [marginStatusFilter, setMarginStatusFilter] = useState<
    'all' | 'complete' | 'incomplete'
  >('all');

  // Tab Piutang state
  const [upcomingWindow, setUpcomingWindow] = useState<7 | 14>(7);

  const toggleExpandSo = (soId: string) => {
    setExpandedSoIds((prev) => {
      const next = new Set(prev);
      if (next.has(soId)) next.delete(soId);
      else next.add(soId);
      return next;
    });
  };

  // Hitung ulang jumlah SO lama belum DO mengikuti pilihan ambang hari
  const oldNoDoCountDynamic = useMemo(
    () =>
      data.orders.filter(
        (o) =>
          o.delivery_status === 'belum' && o.days_since_so > noDoThresholdDays,
      ).length,
    [data.orders, noDoThresholdDays],
  );

  const customerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of data.orders) {
      map.set(o.customer_id, o.customer_name);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [data.orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return data.orders.filter((o) => {
      if (orderCustomerFilter && o.customer_id !== orderCustomerFilter) {
        return false;
      }
      if (
        q &&
        !o.so_number.toLowerCase().includes(q) &&
        !o.customer_name.toLowerCase().includes(q) &&
        !o.po_number.toLowerCase().includes(q)
      ) {
        return false;
      }

      const isOldNoDo =
        o.delivery_status === 'belum' && o.days_since_so > noDoThresholdDays;
      const needsAttention =
        o.is_overdue || isOldNoDo || o.is_done_no_invoice || o.is_not_purchased;

      if (orderAlertFilter === 'attention') return needsAttention;
      if (orderAlertFilter === 'overdue') return o.is_overdue;
      if (orderAlertFilter === 'old_no_do') return isOldNoDo;
      if (orderAlertFilter === 'done_no_inv') return o.is_done_no_invoice;
      if (orderAlertFilter === 'not_purchased') return o.is_not_purchased;
      return true;
    });
  }, [
    data.orders,
    orderSearch,
    orderCustomerFilter,
    orderAlertFilter,
    noDoThresholdDays,
  ]);

  const filteredMargins = useMemo(() => {
    return data.margins.filter((m) => {
      if (marginMonthFilter !== 'all' && m.month_key !== marginMonthFilter) {
        return false;
      }
      if (marginStatusFilter === 'complete') {
        return m.has_invoice && m.has_purchase;
      }
      if (marginStatusFilter === 'incomplete') {
        return !m.has_purchase || !m.has_invoice;
      }
      return true;
    });
  }, [data.margins, marginMonthFilter, marginStatusFilter]);

  const upcomingFiltered = useMemo(
    () =>
      data.upcomingInvoices14d.filter(
        (inv) => inv.days_until_due <= upcomingWindow,
      ),
    [data.upcomingInvoices14d, upcomingWindow],
  );

  const targetProgressPct =
    data.kpi.targetBulanIni > 0
      ? Math.min(
          100,
          Math.round((data.kpi.omsetBulanIni / data.kpi.targetBulanIni) * 100),
        )
      : null;

  const jumpToOrderAlert = (filter: OrderAlertFilter) => {
    setActiveTab('pesanan');
    setOrderAlertFilter(filter);
  };

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto pb-12 animate-in fade-in duration-500">
      {/* HEADER */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Monitoring Eksekutif
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {IS_PURCHASING_ENABLED
              ? 'Pantau jalur pesanan (SO), sisa kirim, margin per pesanan, quotation basi, dan umur piutang.'
              : 'Pantau jalur pesanan (SO), sisa kirim, quotation basi, dan umur piutang.'}
          </p>
        </div>
        <div className="text-xs font-semibold text-slate-400 tabular-nums shrink-0">
          Per tanggal: <strong className="text-slate-700">{fmtDateID(data.todayISO)}</strong>
        </div>
      </div>

      {/* STRIP KPI BULAN INI */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          IS_PURCHASING_ENABLED ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
        } gap-4`}
      >
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Omzet Bulan Ini
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {fmtRpCompact(data.kpi.omsetBulanIni)}
          </div>
          {targetProgressPct !== null ? (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-slate-500 tabular-nums">
                <span>Target: {fmtRpCompact(data.kpi.targetBulanIni)}</span>
                <span className="text-blue-700 font-bold">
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
            <p className="text-[11px] text-slate-400">
              Target bulan ini belum diset
            </p>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Uang Masuk (Cash-In)
          </div>
          <div className="text-2xl font-black text-emerald-700 tabular-nums">
            {fmtRpCompact(data.kpi.cashInBulanIni)}
          </div>
          <p className="text-[11px] text-slate-400">
            Total pembayaran diterima bulan ini
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Piutang Berjalan
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {fmtRpCompact(data.kpi.totalPiutang)}
          </div>
          <p className="text-[11px] font-semibold text-rose-600 tabular-nums">
            Overdue: {fmtRpCompact(data.kpi.totalOverdue)} (
            {data.alerts.overdueInvoiceCount} inv)
          </p>
        </div>

        {IS_PURCHASING_ENABLED && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Estimasi Margin Bulan Ini
            </div>
            {data.kpi.marginBulanIni !== null ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-slate-900 tabular-nums">
                    {fmtRpCompact(data.kpi.marginBulanIni)}
                  </span>
                  {data.kpi.marginPctBulanIni !== null && (
                    <span className="text-xs font-black px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 tabular-nums">
                      {data.kpi.marginPctBulanIni.toFixed(1)}%
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Dari {data.kpi.marginCompleteCountMonth} SO lengkap
                  {data.kpi.marginIncompleteCountMonth > 0
                    ? ` · ${data.kpi.marginIncompleteCountMonth} SO belum ada data beli`
                    : ''}
                </p>
              </>
            ) : (
              <>
                <div className="text-lg font-bold text-slate-400">
                  Data beli belum lengkap
                </div>
                <p className="text-[11px] text-slate-400">
                  Belum ada SO bulan ini yang terhubung ke pembelian
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* KARTU PENGECUALIAN (CLICKABLE) */}
      <div
        className={`grid grid-cols-2 ${
          IS_PURCHASING_ENABLED
            ? 'sm:grid-cols-3 lg:grid-cols-5'
            : 'lg:grid-cols-4'
        } gap-3`}
      >
        <button
          type="button"
          onClick={() => jumpToOrderAlert('overdue')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            activeTab === 'pesanan' && orderAlertFilter === 'overdue'
              ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/20'
              : 'bg-white border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase text-rose-600">
            Invoice Overdue
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {data.alerts.overdueInvoiceCount}
          </div>
          <div className="text-[11px] text-slate-500 truncate tabular-nums">
            {fmtRpCompact(data.alerts.overdueInvoiceTotal)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOrderAlert('old_no_do')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            activeTab === 'pesanan' && orderAlertFilter === 'old_no_do'
              ? 'bg-orange-50 border-orange-400 ring-2 ring-orange-500/20'
              : 'bg-white border-slate-200 hover:border-orange-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase text-orange-600">
            SO Belum DO &gt;{noDoThresholdDays}h
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {oldNoDoCountDynamic}
          </div>
          <div className="text-[11px] text-slate-500">
            Ambang indent bisa diatur
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOrderAlert('done_no_inv')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            activeTab === 'pesanan' && orderAlertFilter === 'done_no_inv'
              ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-500/20'
              : 'bg-white border-slate-200 hover:border-purple-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase text-purple-700">
            DO Selesai Belum INV
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {data.alerts.doneNoInvoiceCount}
          </div>
          <div className="text-[11px] text-slate-500">
            Barang terkirim, belum ditagih
          </div>
        </button>

        {IS_PURCHASING_ENABLED && (
          <button
            type="button"
            onClick={() => jumpToOrderAlert('not_purchased')}
            className={`text-left p-4 rounded-2xl border transition-all ${
              activeTab === 'pesanan' && orderAlertFilter === 'not_purchased'
                ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20'
                : 'bg-white border-slate-200 hover:border-amber-300'
            }`}
          >
            <div className="text-[11px] font-bold uppercase text-amber-700">
              SO Belum Dibeli
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
              {data.alerts.notPurchasedSoCount}
            </div>
            <div className="text-[11px] text-slate-500">
              Belum ada pembelian vendor
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('qo-basi')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            IS_PURCHASING_ENABLED ? 'col-span-2 sm:col-span-1' : ''
          } ${
            activeTab === 'qo-basi'
              ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="text-[11px] font-bold uppercase text-amber-800">
            Quotation Basi
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {data.alerts.staleQuotationCount}
          </div>
          <div className="text-[11px] text-slate-500 truncate tabular-nums">
            {fmtRpCompact(data.alerts.staleQuotationTotal)} menggantung
          </div>
        </button>
      </div>

      {/* NAVIGASI 4 TAB */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200 w-full sm:w-fit">
        {(
          [
            { id: 'pesanan', label: 'Monitoring Pesanan', count: data.orders.length },
            ...(IS_PURCHASING_ENABLED
              ? [
                  {
                    id: 'margin' as const,
                    label: 'Margin Pesanan',
                    count: data.margins.length,
                  },
                ]
              : []),
            {
              id: 'qo-basi',
              label: 'Quotation Basi',
              count: data.staleQuotations.length,
            },
            {
              id: 'piutang',
              label: 'Piutang & Aging',
              count: data.agingByCustomer.length,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all inline-flex items-center gap-2 ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{tab.label}</span>
            <span className="text-[11px] font-black text-slate-400 tabular-nums">
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* ================= TAB 1: MONITORING PESANAN + SISA KIRIM ================= */}
      {activeTab === 'pesanan' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setOrderAlertFilter('attention')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    orderAlertFilter === 'attention'
                      ? 'bg-white text-rose-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Perlu Perhatian
                </button>
                <button
                  type="button"
                  onClick={() => setOrderAlertFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    orderAlertFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua SO
                </button>
              </div>

              {orderAlertFilter !== 'attention' &&
                orderAlertFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setOrderAlertFilter('attention')}
                    className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1.5 rounded-lg"
                  >
                    Filter aktif:{' '}
                    {orderAlertFilter === 'overdue'
                      ? 'Invoice Overdue'
                      : orderAlertFilter === 'old_no_do'
                        ? `Belum DO >${noDoThresholdDays}h`
                        : orderAlertFilter === 'done_no_inv'
                          ? 'DO Selesai Belum INV'
                          : 'Belum Dibeli'}{' '}
                    ×
                  </button>
                )}

              <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <span>Ambang belum DO:</span>
                <select
                  aria-label="Ambang hari SO belum DO"
                  value={noDoThresholdDays}
                  onChange={(e) => setNoDoThresholdDays(Number(e.target.value))}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700"
                >
                  <option value={7}>&gt; 7 hari</option>
                  <option value={14}>&gt; 14 hari</option>
                  <option value={30}>&gt; 30 hari</option>
                  <option value={45}>&gt; 45 hari</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                aria-label="Filter customer"
                value={orderCustomerFilter}
                onChange={(e) => setOrderCustomerFilter(e.target.value)}
                className="input-modern py-2 text-xs sm:w-52"
              >
                <option value="">Semua Customer</option>
                {customerOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Cari No. SO / Customer / PO..."
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                className="input-modern py-2 text-xs sm:w-56"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {filteredOrders.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Tidak ada Sales Order pada filter ini.
              </div>
            ) : (
              <div className="overflow-auto custom-scrollbar max-h-[65vh]">
                <table className="w-full text-left text-sm border-collapse min-w-[920px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3 w-10 text-center" />
                      <th className="p-3 label-modern">Pesanan (SO) &amp; Customer</th>
                      {IS_PURCHASING_ENABLED && (
                        <th className="p-3 label-modern text-center">Pembelian</th>
                      )}
                      <th className="p-3 label-modern text-center">Pengiriman</th>
                      <th className="p-3 label-modern text-center">Invoice</th>
                      <th className="p-3 label-modern text-center">Pembayaran</th>
                      <th className="p-3 label-modern">Umur / Status Tahap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.map((row) => {
                      const isExpanded = expandedSoIds.has(row.so_id);
                      const isOldNoDo =
                        row.delivery_status === 'belum' &&
                        row.days_since_so > noDoThresholdDays;

                      return (
                        <React.Fragment key={row.so_id}>
                          <tr className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => toggleExpandSo(row.so_id)}
                                title="Lihat Sisa Kirim (Backorder) per Item"
                                aria-expanded={isExpanded}
                                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                              >
                                <svg
                                  className={`w-4 h-4 transition-transform ${
                                    isExpanded ? 'rotate-90' : ''
                                  }`}
                                  fill="none"
                                  stroke="currentColor"
                                  viewBox="0 0 24 24"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M9 5l7 7-7 7"
                                  />
                                </svg>
                              </button>
                            </td>
                            <td className="p-3">
                              <Link
                                href={`/dashboard/sales-orders/${row.so_id}`}
                                className="font-mono text-xs font-bold text-blue-700 hover:underline"
                              >
                                {row.so_number}
                              </Link>
                              <div className="font-bold text-slate-800 text-xs sm:text-sm">
                                {row.customer_name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {fmtDateID(row.so_date)} · PO: {row.po_number} ·{' '}
                                {row.items.length} item
                              </div>
                            </td>
                            {IS_PURCHASING_ENABLED && (
                              <td className="p-3 text-center whitespace-nowrap">
                                <PurchaseBadge status={row.purchase_status} />
                              </td>
                            )}
                            <td className="p-3 text-center whitespace-nowrap">
                              <DeliveryBadge status={row.delivery_status} />
                            </td>
                            <td className="p-3 text-center whitespace-nowrap">
                              <InvoiceBadge status={row.invoice_status} />
                            </td>
                            <td className="p-3 text-center whitespace-nowrap">
                              <PaymentBadge status={row.payment_status} />
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              <span
                                className={`text-xs font-semibold ${
                                  row.is_overdue
                                    ? 'text-rose-700 font-bold'
                                    : row.is_done_no_invoice
                                      ? 'text-purple-700 font-bold'
                                      : isOldNoDo
                                        ? 'text-orange-700 font-bold'
                                        : 'text-slate-600'
                                }`}
                              >
                                {row.stage_label}
                              </span>
                            </td>
                          </tr>

                          {/* EXPANDED: SISA KIRIM PER ITEM (BACKORDER) */}
                          {isExpanded && (
                            <tr className="bg-slate-50/90">
                              <td colSpan={IS_PURCHASING_ENABLED ? 7 : 6} className="px-6 py-4">
                                <div className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
                                  Rincian Sisa Kirim (Backorder) — {row.so_number}
                                </div>
                                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                                  <table className="w-full text-left text-xs border-collapse min-w-[600px]">
                                    <thead className="bg-slate-50 border-b border-slate-200">
                                      <tr>
                                        <th className="p-2.5 font-bold text-slate-500 uppercase">
                                          Part Code
                                        </th>
                                        <th className="p-2.5 font-bold text-slate-500 uppercase">
                                          Nama Barang
                                        </th>
                                        <th className="p-2.5 font-bold text-slate-500 uppercase text-right">
                                          Qty SO
                                        </th>
                                        {IS_PURCHASING_ENABLED && (
                                          <th className="p-2.5 font-bold text-slate-500 uppercase text-right">
                                            Dibeli Vendor
                                          </th>
                                        )}
                                        <th className="p-2.5 font-bold text-slate-500 uppercase text-right">
                                          Terkirim (DO)
                                        </th>
                                        <th className="p-2.5 font-bold text-slate-500 uppercase text-right">
                                          Sisa Kirim
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {row.items.map((it) => (
                                        <tr key={it.so_item_id}>
                                          <td className="p-2.5 font-mono font-bold text-slate-800">
                                            {it.part_code}
                                          </td>
                                          <td className="p-2.5 text-slate-700">
                                            {it.part_name}
                                          </td>
                                          <td className="p-2.5 text-right font-semibold tabular-nums">
                                            {it.qty_so} {it.unit}
                                          </td>
                                          {IS_PURCHASING_ENABLED && (
                                            <td className="p-2.5 text-right tabular-nums text-slate-600">
                                              {it.qty_bought} {it.unit}
                                            </td>
                                          )}
                                          <td className="p-2.5 text-right tabular-nums text-emerald-700 font-semibold">
                                            {it.qty_delivered} {it.unit}
                                          </td>
                                          <td className="p-2.5 text-right tabular-nums font-black">
                                            {it.qty_remaining > 0 ? (
                                              <span className="text-amber-700">
                                                {it.qty_remaining} {it.unit}
                                              </span>
                                            ) : (
                                              <span className="text-emerald-600">
                                                0 (Selesai)
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: MARGIN PER PESANAN ================= */}
      {IS_PURCHASING_ENABLED && activeTab === 'margin' && (
        <div className="space-y-6">
          {/* AGREGAT PER BULAN & PER CUSTOMER */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Per Bulan */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-800">
                  Agregat Margin per Bulan
                </h2>
                <p className="text-[11px] text-slate-500">
                  Hanya menjumlahkan SO yang memiliki invoice &amp; data pembelian
                  lengkap.
                </p>
              </div>
              <div className="overflow-auto max-h-64 custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3 font-bold text-slate-500 uppercase">
                        Bulan
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-right">
                        Jual
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-right">
                        Beli
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-right">
                        Margin
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-center">
                        SO
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {data.marginByMonth.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="p-6 text-center text-slate-400"
                        >
                          Belum ada data invoice.
                        </td>
                      </tr>
                    ) : (
                      data.marginByMonth.map((m) => (
                        <tr key={m.month_key} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-800">
                            {fmtMonthKey(m.month_key)}
                          </td>
                          <td className="p-3 text-right text-slate-700">
                            {m.complete_count > 0 ? fmtRpCompact(m.sell_total) : '—'}
                          </td>
                          <td className="p-3 text-right text-slate-600">
                            {m.complete_count > 0 ? fmtRpCompact(m.buy_total) : '—'}
                          </td>
                          <td className="p-3 text-right font-black">
                            {m.complete_count > 0 ? (
                              <span
                                className={
                                  m.margin_total < 0
                                    ? 'text-rose-600'
                                    : 'text-emerald-700'
                                }
                              >
                                {fmtRpCompact(m.margin_total)}
                                {m.margin_pct !== null
                                  ? ` (${m.margin_pct.toFixed(1)}%)`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal">
                                Belum lengkap
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center text-slate-500">
                            {m.complete_count}
                            {m.incomplete_count > 0
                              ? ` (+${m.incomplete_count} blm)`
                              : ''}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Per Customer */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="text-sm font-black text-slate-800">
                  Agregat Margin per Customer
                </h2>
                <p className="text-[11px] text-slate-500">
                  SO tanpa data pembelian tidak dimasukkan ke kalkulasi margin.
                </p>
              </div>
              <div className="overflow-auto max-h-64 custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3 font-bold text-slate-500 uppercase">
                        Customer
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-right">
                        Jual
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-right">
                        Margin
                      </th>
                      <th className="p-3 font-bold text-slate-500 uppercase text-center">
                        SO
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {data.marginByCustomer.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="p-6 text-center text-slate-400"
                        >
                          Belum ada data margin.
                        </td>
                      </tr>
                    ) : (
                      data.marginByCustomer.map((c) => (
                        <tr key={c.customer_id} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-800 max-w-[180px] truncate">
                            {c.customer_name}
                          </td>
                          <td className="p-3 text-right text-slate-700">
                            {c.complete_count > 0 ? fmtRpCompact(c.sell_total) : '—'}
                          </td>
                          <td className="p-3 text-right font-black">
                            {c.complete_count > 0 ? (
                              <span
                                className={
                                  c.margin_total < 0
                                    ? 'text-rose-600'
                                    : 'text-emerald-700'
                                }
                              >
                                {fmtRpCompact(c.margin_total)}
                                {c.margin_pct !== null
                                  ? ` (${c.margin_pct.toFixed(1)}%)`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal">
                                Belum lengkap
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center text-slate-500">
                            {c.complete_count}
                            {c.incomplete_count > 0
                              ? ` (+${c.incomplete_count} blm)`
                              : ''}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* DETAIL MARGIN PER SO */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-800">
                  Margin per Pesanan (SO)
                </h2>
                <p className="text-xs text-slate-500">
                  Nilai jual = total invoice non-Cancelled; Nilai beli = total
                  pembelian terhubung `so_id`.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter bulan margin"
                  value={marginMonthFilter}
                  onChange={(e) => setMarginMonthFilter(e.target.value)}
                  className="input-modern py-1.5 text-xs w-40"
                >
                  <option value="all">Semua Bulan</option>
                  {data.marginByMonth.map((m) => (
                    <option key={m.month_key} value={m.month_key}>
                      {fmtMonthKey(m.month_key)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter kelengkapan margin"
                  value={marginStatusFilter}
                  onChange={(e) =>
                    setMarginStatusFilter(
                      e.target.value as 'all' | 'complete' | 'incomplete',
                    )
                  }
                  className="input-modern py-1.5 text-xs w-48"
                >
                  <option value="all">Semua Pesanan</option>
                  <option value="complete">Data Lengkap Saja</option>
                  <option value="incomplete">Data Beli Belum Lengkap</option>
                </select>
              </div>
            </div>

            <div className="overflow-auto custom-scrollbar max-h-[55vh]">
              <table className="w-full text-left text-sm border-collapse min-w-[820px]">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-3.5 label-modern">No. SO &amp; Customer</th>
                    <th className="p-3.5 label-modern">Bulan</th>
                    <th className="p-3.5 label-modern text-right">
                      Nilai Jual (INV)
                    </th>
                    <th className="p-3.5 label-modern text-right">
                      Nilai Beli (Vendor)
                    </th>
                    <th className="p-3.5 label-modern text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {filteredMargins.map((m) => (
                    <tr key={m.so_id} className="hover:bg-slate-50/70">
                      <td className="p-3.5">
                        <Link
                          href={`/dashboard/sales-orders/${m.so_id}`}
                          className="font-mono text-xs font-bold text-blue-700 hover:underline"
                        >
                          {m.so_number}
                        </Link>
                        <div className="text-xs font-bold text-slate-800">
                          {m.customer_name}
                        </div>
                      </td>
                      <td className="p-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {fmtMonthKey(m.month_key)}
                      </td>
                      <td className="p-3.5 text-right font-semibold text-slate-800 whitespace-nowrap">
                        {m.has_invoice ? (
                          fmtRp(m.sell_value)
                        ) : (
                          <span className="text-xs text-slate-400 font-normal">
                            Belum ada invoice
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right font-semibold text-slate-700 whitespace-nowrap">
                        {m.has_purchase ? (
                          fmtRp(m.buy_value)
                        ) : (
                          <span className="text-xs text-amber-700 font-semibold">
                            —
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        {!m.has_purchase ? (
                          <span className="inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Data beli belum lengkap
                          </span>
                        ) : !m.has_invoice ? (
                          <span className="inline-flex px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-500">
                            Menunggu invoice
                          </span>
                        ) : (
                          <span
                            className={`font-black ${
                              (m.margin_amount ?? 0) < 0
                                ? 'text-rose-600'
                                : (m.margin_pct ?? 0) < 10
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {fmtRp(m.margin_amount ?? 0)}
                            {m.margin_pct !== null
                              ? ` (${m.margin_pct.toFixed(1)}%)`
                              : ''}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: QUOTATION BASI ================= */}
      {activeTab === 'qo-basi' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-800">
                Quotation Basi ({data.staleQuotations.length})
              </h2>
              <p className="text-xs text-slate-500">
                Quotation berstatus Sent yang melewati <code>valid_until</code>{' '}
                (atau &gt;14 hari bila tanpa <code>valid_until</code>) dan belum
                Approved.
              </p>
            </div>
            <div className="text-right">
              <span className="text-[11px] font-bold uppercase text-slate-400 block">
                Total Nilai Menggantung
              </span>
              <span className="text-lg font-black text-amber-800 tabular-nums">
                {fmtRp(data.alerts.staleQuotationTotal)}
              </span>
            </div>
          </div>

          {data.staleQuotations.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Tidak ada Quotation basi saat ini.
            </div>
          ) : (
            <div className="overflow-auto custom-scrollbar max-h-[65vh]">
              <table className="w-full text-left text-sm border-collapse min-w-[780px]">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-4 label-modern">No. Quotation</th>
                    <th className="p-4 label-modern">Customer</th>
                    <th className="p-4 label-modern text-right">
                      Nilai Menggantung
                    </th>
                    <th className="p-4 label-modern text-center">
                      Lewat Masa Berlaku
                    </th>
                    <th className="p-4 label-modern">
                      Dibuat Oleh (Follow-up)
                    </th>
                    <th className="p-4 label-modern text-center">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.staleQuotations.map((q) => (
                    <tr key={q.id} className="hover:bg-amber-50/40">
                      <td className="p-4 font-mono text-xs font-bold text-blue-700 whitespace-nowrap">
                        <Link
                          href={`/dashboard/quotations/${q.id}`}
                          className="hover:underline"
                        >
                          {q.quotation_number}
                        </Link>
                      </td>
                      <td className="p-4 font-bold text-slate-800">
                        {q.customer_name}
                      </td>
                      <td className="p-4 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                        {fmtRp(q.grand_total)}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-md text-xs font-black bg-amber-100 text-amber-900 border border-amber-300 tabular-nums">
                          +{q.days_overdue} hari
                        </span>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {q.basis === 'valid_until' && q.valid_until
                            ? `Valid s/d ${fmtDateID(q.valid_until)}`
                            : 'Tanpa valid_until (>14h)'}
                        </div>
                      </td>
                      <td className="p-4 font-semibold text-slate-700">
                        {q.created_by}
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <Link
                          href={`/dashboard/quotations/${q.id}`}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors"
                        >
                          Buka QO
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 4: PIUTANG & AGING ================= */}
      {activeTab === 'piutang' && (
        <div className="space-y-6">
          {/* AGING PIUTANG PER CUSTOMER */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100">
              <h2 className="text-base font-black text-slate-800">
                Ringkasan Piutang per Umur (Aging) per Customer
              </h2>
              <p className="text-xs text-slate-500">
                Hanya menghitung invoice aktif yang masih memiliki sisa tagihan.
              </p>
            </div>

            {data.agingByCustomer.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Tidak ada piutang berjalan. Semua tagihan lunas!
              </div>
            ) : (
              <div className="overflow-auto custom-scrollbar max-h-[52vh]">
                <table className="w-full text-left text-sm border-collapse min-w-[820px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 label-modern">Customer</th>
                      <th className="p-3.5 label-modern text-right">
                        Belum Jatuh Tempo
                      </th>
                      <th className="p-3.5 label-modern text-right text-amber-700">
                        Telat 1–30 Hari
                      </th>
                      <th className="p-3.5 label-modern text-right text-orange-700">
                        Telat 31–60 Hari
                      </th>
                      <th className="p-3.5 label-modern text-right text-rose-700">
                        Telat &gt;60 Hari
                      </th>
                      <th className="p-3.5 label-modern text-right">
                        Total Piutang
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {data.agingByCustomer.map((c) => (
                      <tr key={c.customer_id} className="hover:bg-slate-50/70">
                        <td className="p-3.5 font-bold text-slate-800">
                          {c.customer_name}
                        </td>
                        <td className="p-3.5 text-right text-slate-600">
                          {c.not_due > 0 ? fmtRp(c.not_due) : '—'}
                        </td>
                        <td className="p-3.5 text-right font-semibold text-amber-700">
                          {c.d1_30 > 0 ? fmtRp(c.d1_30) : '—'}
                        </td>
                        <td className="p-3.5 text-right font-semibold text-orange-700">
                          {c.d31_60 > 0 ? fmtRp(c.d31_60) : '—'}
                        </td>
                        <td className="p-3.5 text-right font-black text-rose-700">
                          {c.d60_plus > 0 ? fmtRp(c.d60_plus) : '—'}
                        </td>
                        <td className="p-3.5 text-right font-black text-slate-900">
                          {fmtRp(c.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-black tabular-nums">
                    <tr>
                      <td className="p-3.5 uppercase text-xs text-slate-600">
                        Total Keseluruhan
                      </td>
                      <td className="p-3.5 text-right text-slate-800">
                        {fmtRp(data.agingTotals.not_due)}
                      </td>
                      <td className="p-3.5 text-right text-amber-800">
                        {fmtRp(data.agingTotals.d1_30)}
                      </td>
                      <td className="p-3.5 text-right text-orange-800">
                        {fmtRp(data.agingTotals.d31_60)}
                      </td>
                      <td className="p-3.5 text-right text-rose-800">
                        {fmtRp(data.agingTotals.d60_plus)}
                      </td>
                      <td className="p-3.5 text-right text-slate-900">
                        {fmtRp(data.agingTotals.total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* INVOICE JATUH TEMPO 7 / 14 HARI KE DEPAN */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-800">
                  Invoice Akan Jatuh Tempo ({upcomingFiltered.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Tagihan yang jatuh tempo dalam {upcomingWindow} hari ke depan
                  untuk persiapan penagihan.
                </p>
              </div>
              <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setUpcomingWindow(7)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    upcomingWindow === 7
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  7 Hari ke Depan
                </button>
                <button
                  type="button"
                  onClick={() => setUpcomingWindow(14)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    upcomingWindow === 14
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  14 Hari ke Depan
                </button>
              </div>
            </div>

            {upcomingFiltered.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Tidak ada invoice jatuh tempo dalam {upcomingWindow} hari ke
                depan.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse min-w-[680px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 label-modern">No. Invoice</th>
                      <th className="p-3.5 label-modern">Customer</th>
                      <th className="p-3.5 label-modern">Tanggal Jatuh Tempo</th>
                      <th className="p-3.5 label-modern text-center">Sisa Hari</th>
                      <th className="p-3.5 label-modern text-right">
                        Sisa Tagihan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {upcomingFiltered.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="p-3.5 font-mono text-xs font-bold text-blue-700 whitespace-nowrap">
                          <Link
                            href={`/dashboard/invoices/${inv.id}`}
                            className="hover:underline"
                          >
                            {inv.invoice_number}
                          </Link>
                        </td>
                        <td className="p-3.5 font-bold text-slate-800">
                          {inv.customer_name}
                        </td>
                        <td className="p-3.5 text-slate-700 whitespace-nowrap">
                          {fmtDateID(inv.due_date)}
                        </td>
                        <td className="p-3.5 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                              inv.days_until_due <= 3
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {inv.days_until_due === 0
                              ? 'Hari ini'
                              : `${inv.days_until_due} hari lagi`}
                          </span>
                        </td>
                        <td className="p-3.5 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                          {fmtRp(inv.balance_due)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
