'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  BookOpen,
  Calendar,
  Download,
  Package,
  Printer,
  Receipt,
  Search,
  ShoppingCart,
  Wallet,
  AlertTriangle,
} from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import EmptyState from '@/components/ui/EmptyState';
import { InvoiceStatusBadge, StatusBadge } from '@/components/ui/status-badges';
import { AgingStackedBar } from '@/components/DashboardCharts';
import { useToast } from '@/components/ui/Alert';
import { fmtDateID, fmtRp } from '@/lib/format';
import type { Tables } from '@/lib/database.types';
import type { AsOfReceivablesResult } from '@/lib/reporting';
import {
  fetchCustomerLedgerAction,
  fetchPurchasingMarginReportAction,
  fetchReceiptsReportAction,
  fetchSalesReportAction,
  fetchReceivablesAsOfReportAction,
  fetchTransactionsReportAction,
  type CustomerLedgerResult,
  type PurchasingMarginReportResult,
  type ReceiptsReportResult,
  type SalesReportResult,
  type TransactionReportRow,
} from './actions';
import {
  ReceiptsMonthlyAreaChart,
  ReceivablesByCustomerBarChart,
  SalesMonthlyBarChart,
} from './components/ReportCharts';
import ProductsTab from './components/ProductsTab';

type ReportCatalogId =
  | 'sales'
  | 'receipts'
  | 'receivables'
  | 'purchasing-margin'
  | 'item-movement'
  | 'customer-ledger'
  | 'transactions';

const CATALOG_ITEMS: Array<{
  id: ReportCatalogId;
  title: string;
  dateBasis: string;
  icon: typeof BarChart3;
}> = [
  {
    id: 'sales',
    title: 'Penjualan',
    dateBasis: 'Basis: Tgl Terbit Invoice',
    icon: Receipt,
  },
  {
    id: 'receipts',
    title: 'Penerimaan',
    dateBasis: 'Basis: Tgl Bayar',
    icon: Wallet,
  },
  {
    id: 'receivables',
    title: 'Piutang & Aging',
    dateBasis: 'Basis: Tanggal Potong (As-Of)',
    icon: AlertTriangle,
  },
  {
    id: 'purchasing-margin',
    title: 'Pembelian & Margin',
    dateBasis: 'Basis: Tgl Beli & Tgl Invoice',
    icon: ShoppingCart,
  },
  {
    id: 'item-movement',
    title: 'Pergerakan Barang',
    dateBasis: 'Basis: Rentang Tgl SO',
    icon: Package,
  },
  {
    id: 'customer-ledger',
    title: 'Kartu Piutang',
    dateBasis: 'Basis: Tgl Invoice & Tgl Bayar',
    icon: BookOpen,
  },
  {
    id: 'transactions',
    title: 'Rekap SO–DO–INV',
    dateBasis: 'Basis: Tgl SO (Ekspor Lengkap)',
    icon: BarChart3,
  },
];

function downloadCsv(
  headers: string[],
  rows: (string | number)[][],
  filename: string,
) {
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type ReportSiteOption = {
  id: string;
  customer_id: string;
  code: string;
  name: string;
  is_active: boolean;
};

export default function ReportsClient({
  initialCustomers,
  initialVendors,
  initialSites = [],
  todayISO,
  userRole = null,
}: {
  initialCustomers: Pick<
    Tables<'customers'>,
    'id' | 'company_name' | 'logo_path'
  >[];
  initialVendors: Pick<Tables<'vendors'>, 'id' | 'name'>[];
  initialSites?: ReportSiteOption[];
  todayISO: string;
  userRole?: string | null;
}) {
  const toast = useToast();
  const monthStart = `${todayISO.slice(0, 7)}-01`;
  const canViewMargin = userRole === 'atasan' || userRole === 'superadmin';
  const visibleCatalogItems = useMemo(
    () =>
      canViewMargin
        ? CATALOG_ITEMS
        : CATALOG_ITEMS.filter((item) => item.id !== 'purchasing-margin'),
    [canViewMargin],
  );

  const [activeReport, setActiveReport] = useState<ReportCatalogId>('sales');
  const [loading, setLoading] = useState(false);

  // Filter bersama
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(todayISO);
  const [asOfDate, setAsOfDate] = useState(todayISO);
  const [customerId, setCustomerId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [vendorId, setVendorId] = useState('');

  const customerNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of initialCustomers) {
      map.set(c.id, c.company_name);
    }
    return map;
  }, [initialCustomers]);

  const visibleSites = useMemo(() => {
    if (!customerId) return initialSites;
    return initialSites.filter((s) => s.customer_id === customerId);
  }, [customerId, initialSites]);

  const handleSelectCustomer = (nextCustomerId: string) => {
    setCustomerId(nextCustomerId);
    if (
      siteId &&
      !initialSites.some(
        (s) =>
          s.id === siteId &&
          (!nextCustomerId || s.customer_id === nextCustomerId),
      )
    ) {
      setSiteId('');
    }
  };

  // Hasil tiap laporan
  const [salesData, setSalesData] = useState<SalesReportResult | null>(null);
  const [receiptsData, setReceiptsData] =
    useState<ReceiptsReportResult | null>(null);
  const [receivablesData, setReceivablesData] =
    useState<AsOfReceivablesResult | null>(null);
  const [purMarginData, setPurMarginData] =
    useState<PurchasingMarginReportResult | null>(null);
  const [ledgerData, setLedgerData] = useState<CustomerLedgerResult | null>(
    null,
  );
  const [trxSubType, setTrxSubType] = useState<
    'all_sales' | 'unpaid' | 'partial_do'
  >('all_sales');
  const [trxData, setTrxData] = useState<TransactionReportRow[] | null>(null);

  const runSalesReport = async () => {
    setLoading(true);
    try {
      const res = await fetchSalesReportAction({
        startDate,
        endDate,
        customerId: customerId || undefined,
      });
      if (!res.success) throw new Error(res.error);
      setSalesData(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  };

  const runReceiptsReport = async () => {
    setLoading(true);
    try {
      const res = await fetchReceiptsReportAction({
        startDate,
        endDate,
        customerId: customerId || undefined,
      });
      if (!res.success) throw new Error(res.error);
      setReceiptsData(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  };

  const runReceivablesReport = async () => {
    setLoading(true);
    try {
      const res = await fetchReceivablesAsOfReportAction({
        asOfDate,
        customerId: customerId || undefined,
        siteId: siteId || undefined,
      });
      if (!res.success) throw new Error(res.error);
      setReceivablesData(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  };

  const runPurchasingMarginReport = async () => {
    setLoading(true);
    try {
      const res = await fetchPurchasingMarginReportAction({
        startDate,
        endDate,
        customerId: customerId || undefined,
        vendorId: vendorId || undefined,
      });
      if (!res.success) throw new Error(res.error);
      setPurMarginData(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  };

  const runCustomerLedger = async () => {
    if (!customerId) {
      toast.warning('Silakan pilih pelanggan terlebih dahulu.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetchCustomerLedgerAction({
        customerId,
        siteId: siteId || undefined,
        startDate,
        endDate,
      });
      if (!res.success) throw new Error(res.error);
      setLedgerData(res.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat kartu piutang.');
    } finally {
      setLoading(false);
    }
  };

  const runTransactionsReport = async () => {
    setLoading(true);
    try {
      const res = await fetchTransactionsReportAction({
        startDate,
        endDate,
        customerId: customerId || undefined,
        siteId: siteId || undefined,
      });
      if (!res.success) throw new Error(res.error);
      let rows = res.data || [];
      if (trxSubType === 'unpaid') {
        rows = rows.filter((item) => {
          const s = item.payment_status?.toLowerCase();
          return s !== 'paid' && !s?.includes('cancel');
        });
      } else if (trxSubType === 'partial_do') {
        rows = rows.filter(
          (item) =>
            item.delivery_status !== 'Delivered' &&
            item.delivery_status !== 'Completed',
        );
      }
      setTrxData(rows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menarik rekap transaksi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <div className="print:hidden space-y-5">
        <PageHeader
          breadcrumbs={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Pusat Laporan' },
          ]}
          title="Pusat Laporan"
          subtitle="Katalog laporan penjualan, penerimaan kas, piutang per tanggal potong, pembelian & margin, pergerakan barang, dan kartu piutang pelanggan."
        />

        {/* Pemilih Laporan Ringkas untuk Mobile (< md) */}
        <div className="md:hidden">
          <label
            htmlFor="mobile-report-select"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Pilih Jenis Laporan
          </label>
          <select
            id="mobile-report-select"
            value={activeReport}
            onChange={(e) => setActiveReport(e.target.value as ReportCatalogId)}
            className="input-modern min-h-[44px] font-semibold text-slate-900"
          >
            {visibleCatalogItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} ({item.dateBasis})
              </option>
            ))}
          </select>
        </div>

        {/* Katalog Laporan Bernama (Tablet & Desktop >= md) */}
        <div
          className={`hidden md:grid md:grid-cols-3 lg:grid-cols-4 ${
            canViewMargin ? 'xl:grid-cols-7' : 'xl:grid-cols-6'
          } gap-2.5`}
        >
          {visibleCatalogItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeReport === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveReport(item.id)}
                className={`text-left p-3 rounded-xl border transition-all flex flex-col gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-50/70 border-blue-500 ring-1 ring-blue-500/20 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <span
                    className={`text-xs font-bold truncate ${
                      isActive ? 'text-blue-900' : 'text-slate-800'
                    }`}
                  >
                    {item.title}
                  </span>
                </div>
                <span className="text-[11px] text-slate-600 leading-tight">
                  {item.dateBasis}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── 1. PENJUALAN (TGL INVOICE) ─── */}
      {activeReport === 'sales' && (
        <div className="space-y-4">
          <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-blue-900">
            <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>Basis Tanggal:</strong> Tanggal Terbit Invoice (
              <code className="font-mono">invoices.created_at</code>), hanya
              invoice aktif (non-Cancelled) - definisi seragam dengan Omset di
              Dashboard, Monitoring &amp; KPI.
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label htmlFor="sales-customer" className="label-modern">Pelanggan</label>
              <select
                id="sales-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Pelanggan --</option>
                {initialCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sales-start-date" className="label-modern">Dari Tgl Invoice</label>
              <input
                id="sales-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div>
              <label htmlFor="sales-end-date" className="label-modern">Sampai Tgl Invoice</label>
              <input
                id="sales-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <button
              type="button"
              onClick={runSalesReport}
              disabled={loading}
              className="btn-primary text-xs h-[42px]"
            >
              <Search className="w-3.5 h-3.5" />
              {loading ? 'Menarik...' : 'Tampilkan Penjualan'}
            </button>
          </div>

          {salesData && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Omset Penjualan
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {fmtRp(salesData.totalOmset)}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Jumlah Invoice Aktif
                  </p>
                  <p className="text-xl font-bold text-blue-700 mt-1 tabular-nums">
                    {salesData.invoiceCount} Dokumen
                  </p>
                </div>
              </div>

              <SalesMonthlyBarChart data={salesData.monthlyChart} />

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Rincian Invoice ({salesData.rows.length})
                  </span>
                  {salesData.rows.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          [
                            'Tgl Invoice',
                            'No. Invoice',
                            'No. SO',
                            'Pelanggan',
                            'Kategori',
                            'Jatuh Tempo',
                            'Nilai Invoice',
                            'Terbayar',
                            'Status',
                          ],
                          salesData.rows.map((r) => [
                            r.invoice_date,
                            r.invoice_number,
                            r.so_number,
                            `"${r.customer_name}"`,
                            r.payment_category || '-',
                            r.due_date,
                            r.grand_total,
                            r.amount_paid,
                            r.status,
                          ]),
                          `Laporan_Penjualan_${startDate}_${endDate}.csv`,
                        )
                      }
                      className="btn-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV
                    </button>
                  )}
                </div>

                {salesData.rows.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<Receipt className="w-5 h-5" />}
                      title="Tidak ada penjualan"
                      description="Tidak ada invoice aktif dalam rentang tanggal yang dipilih."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel laporan" className="overflow-auto max-h-[60vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[820px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Tgl Invoice</th>
                          <th>No. Invoice</th>
                          <th>Pelanggan</th>
                          <th>No. SO</th>
                          <th>Jatuh Tempo</th>
                          <th className="text-right">Nilai Invoice</th>
                          <th className="text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesData.rows.map((r) => (
                          <tr key={r.id}>
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(r.invoice_date)}
                            </td>
                            <td className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                              <Link
                                href={`/dashboard/invoices/${r.id}`}
                                className="hover:underline"
                              >
                                {r.invoice_number}
                              </Link>
                            </td>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CustomerAvatar
                                  companyName={r.customer_name}
                                  logoPath={r.customer_logo_path}
                                  size="list"
                                />
                                <Link
                                  href={`/dashboard/customers/${r.customer_id}`}
                                  className="font-semibold text-slate-800 hover:text-blue-600 truncate max-w-[220px]"
                                >
                                  {r.customer_name}
                                </Link>
                              </div>
                            </td>
                            <td className="font-mono text-slate-600 whitespace-nowrap">
                              <Link
                                href={`/dashboard/sales-orders/${r.so_id}`}
                                className="hover:underline"
                              >
                                {r.so_number}
                              </Link>
                            </td>
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(r.due_date)}
                            </td>
                            <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(r.grand_total)}
                            </td>
                            <td className="text-center">
                              <InvoiceStatusBadge status={r.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── 2. PENERIMAAN / CASH-IN (TGL BAYAR) ─── */}
      {activeReport === 'receipts' && (
        <div className="space-y-4">
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-emerald-900">
            <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Basis Tanggal:</strong> Tanggal Pembayaran Diterima (
              <code className="font-mono">payments.payment_date</code>) - sesuai
              angka Uang Masuk di Dashboard &amp; Monitoring.
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label htmlFor="receipts-customer" className="label-modern">Pelanggan</label>
              <select
                id="receipts-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Pelanggan --</option>
                {initialCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="receipts-start-date" className="label-modern">Dari Tgl Bayar</label>
              <input
                id="receipts-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div>
              <label htmlFor="receipts-end-date" className="label-modern">Sampai Tgl Bayar</label>
              <input
                id="receipts-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <button
              type="button"
              onClick={runReceiptsReport}
              disabled={loading}
              className="btn-primary text-xs h-[42px]"
            >
              <Search className="w-3.5 h-3.5" />
              {loading ? 'Menarik...' : 'Tampilkan Penerimaan'}
            </button>
          </div>

          {receiptsData && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Uang Masuk
                  </p>
                  <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {fmtRp(receiptsData.totalCashIn)}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Jumlah Transaksi Bayar
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {receiptsData.paymentCount} Pembayaran
                  </p>
                </div>
              </div>

              <ReceiptsMonthlyAreaChart data={receiptsData.monthlyChart} />

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Rincian Pembayaran ({receiptsData.rows.length})
                  </span>
                  {receiptsData.rows.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          [
                            'Tgl Bayar',
                            'No. Invoice',
                            'Pelanggan',
                            'Metode',
                            'Referensi',
                            'Nominal Bayar',
                          ],
                          receiptsData.rows.map((r) => [
                            r.payment_date,
                            r.invoice_number,
                            `"${r.customer_name}"`,
                            r.payment_method,
                            `"${r.reference_number || '-'}"`,
                            r.amount_paid,
                          ]),
                          `Laporan_Penerimaan_${startDate}_${endDate}.csv`,
                        )
                      }
                      className="btn-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV
                    </button>
                  )}
                </div>

                {receiptsData.rows.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<Wallet className="w-5 h-5" />}
                      title="Tidak ada penerimaan"
                      description="Belum ada pembayaran tercatat dalam rentang tanggal tersebut."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel laporan" className="overflow-auto max-h-[60vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[780px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Tgl Bayar</th>
                          <th>No. Invoice</th>
                          <th>Pelanggan</th>
                          <th>Metode</th>
                          <th>No. Referensi</th>
                          <th className="text-right">Nominal Masuk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {receiptsData.rows.map((r) => (
                          <tr key={r.id}>
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(r.payment_date)}
                            </td>
                            <td className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                              <Link
                                href={`/dashboard/invoices/${r.invoice_id}`}
                                className="hover:underline"
                              >
                                {r.invoice_number}
                              </Link>
                            </td>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CustomerAvatar
                                  companyName={r.customer_name}
                                  logoPath={r.customer_logo_path}
                                  size="list"
                                />
                                <Link
                                  href={`/dashboard/customers/${r.customer_id}`}
                                  className="font-semibold text-slate-800 hover:text-blue-600 truncate max-w-[220px]"
                                >
                                  {r.customer_name}
                                </Link>
                              </div>
                            </td>
                            <td className="text-slate-700">{r.payment_method}</td>
                            <td className="font-mono text-slate-500">
                              {r.reference_number || '-'}
                            </td>
                            <td className="text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                              {fmtRp(r.amount_paid)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── 3. PIUTANG & AGING (AS-OF / TANGGAL POTONG) ─── */}
      {activeReport === 'receivables' && (
        <div className="space-y-4">
          <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-amber-900">
            <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Basis Tanggal Potong (As-Of):</strong> Menghitung ulang
              saldo piutang &amp; umur jatuh tempo dari invoice terbit &le;
              tanggal potong dikurangi pembayaran diterima &le; tanggal potong
              (reproduksibel untuk tanggal lampau).
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label htmlFor="receivables-as-of" className="label-modern">Tanggal Potong (As-Of)</label>
              <input
                id="receivables-as-of"
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div>
              <label htmlFor="receivables-customer" className="label-modern">Pelanggan</label>
              <select
                id="receivables-customer"
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Pelanggan --</option>
                {initialCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="receivables-site" className="label-modern">Site Customer</label>
              <select
                id="receivables-site"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Site --</option>
                {visibleSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} - {s.name}
                    {!customerId && customerNameById.get(s.customer_id)
                      ? ` (${customerNameById.get(s.customer_id)})`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={runReceivablesReport}
              disabled={loading}
              className="btn-primary text-xs h-[42px]"
            >
              <Search className="w-3.5 h-3.5" />
              {loading ? 'Menghitung...' : 'Hitung Piutang Per Tanggal'}
            </button>
          </div>

          {receivablesData && (
            <>
              <AgingStackedBar aging={receivablesData.totals} />

              <ReceivablesByCustomerBarChart data={receivablesData.byCustomer} />

              {/* Ringkasan Aging per Site + Export CSV Aging Site */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Ringkasan Aging Piutang per Site per{' '}
                    {fmtDateID(receivablesData.asOfDate)} (
                    {receivablesData.bySite.length})
                  </span>
                  {receivablesData.bySite.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          [
                            'Tanggal Potong',
                            'Kode Site',
                            'Nama Site',
                            'Pelanggan',
                            'Belum Jatuh Tempo',
                            'Telat 1-30 Hari',
                            'Telat 31-60 Hari',
                            'Telat >60 Hari',
                            'Total Piutang',
                            'Jumlah Inv Overdue',
                          ],
                          receivablesData.bySite.map((s) => [
                            receivablesData.asOfDate,
                            s.site_code,
                            `"${s.site_name}"`,
                            `"${s.customer_name}"`,
                            s.not_due,
                            s.d1_30,
                            s.d31_60,
                            s.d60_plus,
                            s.total,
                            s.overdue_invoice_count,
                          ]),
                          `Aging_Per_Site_AsOf_${receivablesData.asOfDate}.csv`,
                        )
                      }
                      className="btn-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV Aging Site
                    </button>
                  )}
                </div>

                {receivablesData.bySite.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<AlertTriangle className="w-5 h-5" />}
                      title="Tidak ada piutang per site"
                      description="Tidak ditemukan saldo piutang pada tanggal potong tersebut."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel aging per site" className="overflow-auto max-h-[45vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[820px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Kode Site</th>
                          <th>Nama Site</th>
                          <th>Pelanggan</th>
                          <th className="text-right">Belum JT</th>
                          <th className="text-right text-amber-700">1–30 Hari</th>
                          <th className="text-right text-rose-600">31–60 Hari</th>
                          <th className="text-right text-rose-700">&gt;60 Hari</th>
                          <th className="text-right">Total Piutang</th>
                          <th className="text-center">Inv Overdue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {receivablesData.bySite.map((s) => (
                          <tr key={s.site_key}>
                            <td className="whitespace-nowrap">
                              {s.site_id ? (
                                <span className="inline-block font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">
                                  {s.site_code}
                                </span>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="font-medium text-slate-700">
                              {s.site_name}
                            </td>
                            <td className="font-semibold text-slate-800">
                              {s.customer_name}
                            </td>
                            <td className="text-right text-slate-600 tabular-nums whitespace-nowrap">
                              {s.not_due > 0 ? fmtRp(s.not_due) : '-'}
                            </td>
                            <td className="text-right font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                              {s.d1_30 > 0 ? fmtRp(s.d1_30) : '-'}
                            </td>
                            <td className="text-right font-semibold text-rose-600 tabular-nums whitespace-nowrap">
                              {s.d31_60 > 0 ? fmtRp(s.d31_60) : '-'}
                            </td>
                            <td className="text-right font-bold text-rose-700 tabular-nums whitespace-nowrap">
                              {s.d60_plus > 0 ? fmtRp(s.d60_plus) : '-'}
                            </td>
                            <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(s.total)}
                            </td>
                            <td className="text-center tabular-nums">
                              {s.overdue_invoice_count > 0 ? (
                                <StatusBadge tone="danger">
                                  {s.overdue_invoice_count} inv
                                </StatusBadge>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Ringkasan Aging per Customer + Export CSV Aging */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Ringkasan Aging Piutang per Customer per{' '}
                    {fmtDateID(receivablesData.asOfDate)} (
                    {receivablesData.byCustomer.length})
                  </span>
                  {receivablesData.byCustomer.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          [
                            'Tanggal Potong',
                            'Pelanggan',
                            'Belum Jatuh Tempo',
                            'Telat 1-30 Hari',
                            'Telat 31-60 Hari',
                            'Telat >60 Hari',
                            'Total Piutang',
                            'Jumlah Inv Overdue',
                          ],
                          [
                            ...receivablesData.byCustomer.map((c) => [
                              receivablesData.asOfDate,
                              `"${c.customer_name}"`,
                              c.not_due,
                              c.d1_30,
                              c.d31_60,
                              c.d60_plus,
                              c.total,
                              c.overdue_invoice_count,
                            ]),
                            [
                              receivablesData.asOfDate,
                              '"TOTAL KESELURUHAN"',
                              receivablesData.totals.not_due,
                              receivablesData.totals.d1_30,
                              receivablesData.totals.d31_60,
                              receivablesData.totals.d60_plus,
                              receivablesData.totals.total,
                              receivablesData.overdueInvoiceCount,
                            ],
                          ],
                          `Aging_Per_Customer_AsOf_${receivablesData.asOfDate}.csv`,
                        )
                      }
                      className="btn-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV Aging Customer
                    </button>
                  )}
                </div>

                {receivablesData.byCustomer.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<AlertTriangle className="w-5 h-5" />}
                      title="Tidak ada piutang per customer"
                      description="Tidak ditemukan saldo piutang pada tanggal potong tersebut."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel laporan ringkas" className="overflow-auto max-h-[50vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[820px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Pelanggan</th>
                          <th className="text-right">Belum JT</th>
                          <th className="text-right text-amber-700">1–30 Hari</th>
                          <th className="text-right text-rose-600">31–60 Hari</th>
                          <th className="text-right text-rose-700">&gt;60 Hari</th>
                          <th className="text-right">Total Piutang</th>
                          <th className="text-center">Inv Overdue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {receivablesData.byCustomer.map((c) => (
                          <tr key={c.customer_id}>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CustomerAvatar
                                  companyName={c.customer_name}
                                  logoPath={c.customer_logo_path}
                                  size="list"
                                />
                                <Link
                                  href={`/dashboard/customers/${c.customer_id}`}
                                  className="font-semibold text-slate-800 hover:text-blue-600 truncate max-w-[220px]"
                                >
                                  {c.customer_name}
                                </Link>
                              </div>
                            </td>
                            <td className="text-right text-slate-600 tabular-nums whitespace-nowrap">
                              {c.not_due > 0 ? fmtRp(c.not_due) : '-'}
                            </td>
                            <td className="text-right font-semibold text-amber-700 tabular-nums whitespace-nowrap">
                              {c.d1_30 > 0 ? fmtRp(c.d1_30) : '-'}
                            </td>
                            <td className="text-right font-semibold text-rose-600 tabular-nums whitespace-nowrap">
                              {c.d31_60 > 0 ? fmtRp(c.d31_60) : '-'}
                            </td>
                            <td className="text-right font-bold text-rose-700 tabular-nums whitespace-nowrap">
                              {c.d60_plus > 0 ? fmtRp(c.d60_plus) : '-'}
                            </td>
                            <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(c.total)}
                            </td>
                            <td className="text-center tabular-nums">
                              {c.overdue_invoice_count > 0 ? (
                                <StatusBadge tone="danger">
                                  {c.overdue_invoice_count} inv
                                </StatusBadge>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-bold border-t border-slate-200">
                          <td className="text-slate-900">TOTAL KESELURUHAN</td>
                          <td className="text-right text-slate-800 tabular-nums whitespace-nowrap">
                            {fmtRp(receivablesData.totals.not_due)}
                          </td>
                          <td className="text-right text-amber-700 tabular-nums whitespace-nowrap">
                            {fmtRp(receivablesData.totals.d1_30)}
                          </td>
                          <td className="text-right text-rose-600 tabular-nums whitespace-nowrap">
                            {fmtRp(receivablesData.totals.d31_60)}
                          </td>
                          <td className="text-right text-rose-700 tabular-nums whitespace-nowrap">
                            {fmtRp(receivablesData.totals.d60_plus)}
                          </td>
                          <td className="text-right text-slate-900 tabular-nums whitespace-nowrap">
                            {fmtRp(receivablesData.totals.total)}
                          </td>
                          <td className="text-center text-rose-700 tabular-nums">
                            {receivablesData.overdueInvoiceCount} inv
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs sm:text-sm font-bold text-slate-800">
                      Rincian Invoice Belum Lunas per{' '}
                      {fmtDateID(receivablesData.asOfDate)} (
                      {receivablesData.invoices.length})
                    </span>
                  </div>
                  {receivablesData.invoices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const bucketLabel = (
                          b: 'not_due' | 'd1_30' | 'd31_60' | 'd60_plus',
                        ) =>
                          b === 'not_due'
                            ? 'Belum Jatuh Tempo'
                            : b === 'd1_30'
                              ? 'Telat 1-30 Hari'
                              : b === 'd31_60'
                                ? 'Telat 31-60 Hari'
                                : 'Telat >60 Hari';

                        downloadCsv(
                          [
                            'Tanggal Potong',
                            'No. Invoice',
                            'Pelanggan',
                            'Kode Site',
                            'Tgl Invoice',
                            'Jatuh Tempo',
                            'Hari Telat',
                            'Kelompok Aging',
                            'Belum Jatuh Tempo',
                            'Telat 1-30 Hari',
                            'Telat 31-60 Hari',
                            'Telat >60 Hari',
                            'Total Invoice',
                            'Dibayar s/d Tgl Potong',
                            'Saldo Piutang',
                          ],
                          receivablesData.invoices.map((r) => [
                            receivablesData.asOfDate,
                            r.invoice_number,
                            `"${r.customer_name}"`,
                            r.site_code || '-',
                            r.invoice_date,
                            r.due_date,
                            Math.max(0, r.days_past_due),
                            bucketLabel(r.bucket),
                            r.bucket === 'not_due' ? r.balance_as_of : 0,
                            r.bucket === 'd1_30' ? r.balance_as_of : 0,
                            r.bucket === 'd31_60' ? r.balance_as_of : 0,
                            r.bucket === 'd60_plus' ? r.balance_as_of : 0,
                            r.grand_total,
                            r.paid_as_of,
                            r.balance_as_of,
                          ]),
                          `Piutang_Aging_Invoice_AsOf_${receivablesData.asOfDate}.csv`,
                        );
                      }}
                      className="btn-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV Rincian
                    </button>
                  )}
                </div>

                {receivablesData.invoices.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<AlertTriangle className="w-5 h-5" />}
                      title="Tidak ada piutang terbuka"
                      description="Tidak ditemukan invoice belum lunas pada tanggal potong tersebut."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel laporan" className="overflow-auto max-h-[60vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[860px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>No. Invoice</th>
                          <th>Pelanggan</th>
                          <th>Site</th>
                          <th>Tgl Terbit</th>
                          <th>Jatuh Tempo</th>
                          <th className="text-center">Umur</th>
                          <th className="text-right">Nilai</th>
                          <th className="text-right">Bayar s/d Cut-Off</th>
                          <th className="text-right">Saldo Piutang</th>
                        </tr>
                      </thead>
                      <tbody>
                        {receivablesData.invoices.map((inv) => (
                          <tr key={inv.invoice_id}>
                            <td className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                              <Link
                                href={`/dashboard/invoices/${inv.invoice_id}`}
                                className="hover:underline"
                              >
                                {inv.invoice_number}
                              </Link>
                            </td>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CustomerAvatar
                                  companyName={inv.customer_name}
                                  logoPath={inv.customer_logo_path}
                                  size="list"
                                />
                                <Link
                                  href={`/dashboard/customers/${inv.customer_id}`}
                                  className="font-semibold text-slate-800 hover:text-blue-600 truncate max-w-[200px]"
                                >
                                  {inv.customer_name}
                                </Link>
                              </div>
                            </td>
                            <td className="whitespace-nowrap">
                              {inv.site_code ? (
                                <span
                                  title={inv.site_name ?? undefined}
                                  className="inline-block font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded"
                                >
                                  {inv.site_code}
                                </span>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(inv.invoice_date)}
                            </td>
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(inv.due_date)}
                            </td>
                            <td className="text-center whitespace-nowrap">
                              {inv.days_past_due > 0 ? (
                                <StatusBadge tone="danger">
                                  +{inv.days_past_due} hr
                                </StatusBadge>
                              ) : (
                                <StatusBadge tone="neutral">
                                  Belum JT
                                </StatusBadge>
                              )}
                            </td>
                            <td className="text-right text-slate-700 tabular-nums whitespace-nowrap">
                              {fmtRp(inv.grand_total)}
                            </td>
                            <td className="text-right text-emerald-700 tabular-nums whitespace-nowrap">
                              {fmtRp(inv.paid_as_of)}
                            </td>
                            <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(inv.balance_as_of)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── 4. PEMBELIAN & MARGIN (KHUSUS ATASAN & SUPERADMIN) ─── */}
      {canViewMargin && activeReport === 'purchasing-margin' && (
        <div className="space-y-4">
          <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-blue-900">
            <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>Basis Tanggal:</strong> Tanggal Nota Pembelian (
              <code className="font-mono">purchases.purchase_date</code>) untuk
              daftar belanja vendor, dan Tanggal SO untuk evaluasi margin per
              pesanan (hanya SO dengan invoice &amp; data beli lengkap yang
              dihitung ke total margin).
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 items-end">
            <div>
              <label htmlFor="margin-vendor" className="label-modern">Vendor</label>
              <select
                id="margin-vendor"
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Vendor --</option>
                {initialVendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="margin-customer" className="label-modern">Pelanggan</label>
              <select
                id="margin-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Pelanggan --</option>
                {initialCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="margin-start-date" className="label-modern">Dari Tanggal</label>
              <input
                id="margin-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div>
              <label htmlFor="margin-end-date" className="label-modern">Sampai Tanggal</label>
              <input
                id="margin-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <button
              type="button"
              onClick={runPurchasingMarginReport}
              disabled={loading}
              className="btn-primary text-xs h-[42px]"
            >
              <Search className="w-3.5 h-3.5" />
              {loading ? 'Menarik...' : 'Tampilkan Pembelian & Margin'}
            </button>
          </div>

          {purMarginData && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Belanja Vendor (Periode)
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {fmtRp(purMarginData.totalPurchaseSpend)}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {purMarginData.purchases.length} nota pembelian
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Margin SO Lengkap
                  </p>
                  <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {fmtRp(purMarginData.completeMarginTotal)}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                    {purMarginData.completeMarginPct !== null
                      ? `Rata-rata ${purMarginData.completeMarginPct.toFixed(1)}%`
                      : 'Belum ada SO lengkap'}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    SO Belum Lengkap Data Beli/INV
                  </p>
                  <p className="text-xl font-bold text-amber-700 mt-1 tabular-nums">
                    {purMarginData.incompleteMarginCount} SO
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Tidak dimasukkan ke total margin
                  </p>
                </div>
              </div>

              {/* Tabel Margin per SO */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Evaluasi Margin per Sales Order ({purMarginData.soMargins.length})
                  </span>
                  {purMarginData.soMargins.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          [
                            'Tanggal SO',
                            'No. SO',
                            'Pelanggan',
                            'Nilai Jual',
                            'Nilai Beli',
                            'Margin Rp',
                            'Margin %',
                            'Keterangan',
                          ],
                          purMarginData.soMargins.map((m) => [
                            m.so_date,
                            m.so_number,
                            `"${m.customer_name}"`,
                            m.sell_total,
                            m.buy_total,
                            m.margin_amount ?? '',
                            m.margin_pct !== null ? m.margin_pct.toFixed(2) : '',
                            m.has_invoice && m.has_purchase
                              ? 'Lengkap'
                              : !m.has_purchase
                                ? 'Data beli belum lengkap'
                                : 'Menunggu invoice',
                          ]),
                          `Laporan_Margin_SO_${startDate}_${endDate}.csv`,
                        )
                      }
                      className="btn-secondary text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export CSV Margin
                    </button>
                  )}
                </div>

                {purMarginData.soMargins.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<ShoppingCart className="w-5 h-5" />}
                      title="Tidak ada data SO pada periode ini"
                      description="Ubah rentang tanggal atau filter pelanggan."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel margin per pesanan" className="overflow-auto max-h-[55vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[780px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Tgl SO</th>
                          <th>No. SO</th>
                          <th>Pelanggan</th>
                          <th className="text-right">Jual (INV)</th>
                          <th className="text-right">Beli (Vendor)</th>
                          <th className="text-right">Margin</th>
                        </tr>
                      </thead>
                      <tbody>
                        {purMarginData.soMargins.map((m) => (
                          <tr key={m.so_id}>
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(m.so_date)}
                            </td>
                            <td className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                              <Link
                                href={`/dashboard/sales-orders/${m.so_id}`}
                                className="hover:underline"
                              >
                                {m.so_number}
                              </Link>
                            </td>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CustomerAvatar
                                  companyName={m.customer_name}
                                  logoPath={m.customer_logo_path}
                                  size="list"
                                />
                                <span className="font-semibold text-slate-800 truncate max-w-[200px]">
                                  {m.customer_name}
                                </span>
                              </div>
                            </td>
                            <td className="text-right tabular-nums whitespace-nowrap">
                              {m.has_invoice ? (
                                fmtRp(m.sell_total)
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="text-right tabular-nums whitespace-nowrap">
                              {m.has_purchase ? (
                                fmtRp(m.buy_total)
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              {!m.has_purchase ? (
                                <StatusBadge tone="warning">
                                  Data beli belum lengkap
                                </StatusBadge>
                              ) : !m.has_invoice ? (
                                <StatusBadge tone="neutral">
                                  Menunggu invoice
                                </StatusBadge>
                              ) : (
                                <span
                                  className={`font-bold tabular-nums ${
                                    (m.margin_amount ?? 0) < 0
                                      ? 'text-rose-600'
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
                )}
              </div>

              {/* Tabel Nota Pembelian */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800">
                    Daftar Nota Pembelian Vendor ({purMarginData.purchases.length})
                  </span>
                </div>
                {purMarginData.purchases.length === 0 ? (
                  <div className="p-8">
                    <EmptyState
                      icon={<ShoppingCart className="w-5 h-5" />}
                      title="Belum ada transaksi pembelian"
                      description="Tidak ada nota pembelian vendor pada periode/filter ini."
                    />
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Tabel laporan ringkas" className="overflow-auto max-h-[50vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                    <table className="erp-table min-w-[780px] text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Tgl Beli</th>
                          <th>Vendor</th>
                          <th>No. Nota Vendor</th>
                          <th>Ref. SO</th>
                          <th className="text-right">Subtotal</th>
                          <th className="text-right">PPN</th>
                          <th className="text-right">Grand Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {purMarginData.purchases.map((p) => (
                          <tr key={p.id}>
                            <td className="whitespace-nowrap tabular-nums">
                              <Link
                                href={`/dashboard/purchases/${p.id}`}
                                className="font-semibold text-blue-600 hover:underline"
                              >
                                {fmtDateID(p.purchase_date)}
                              </Link>
                            </td>
                            <td className="font-semibold text-slate-800">
                              <Link
                                href={`/dashboard/vendors/${p.vendor_id}`}
                                className="hover:text-blue-600"
                              >
                                {p.vendor_name}
                              </Link>
                            </td>
                            <td className="font-mono text-slate-600">
                              {p.vendor_invoice_no || '-'}
                            </td>
                            <td className="font-mono">
                              {p.so_id && p.so_number ? (
                                <Link
                                  href={`/dashboard/sales-orders/${p.so_id}`}
                                  className="text-blue-700 hover:underline"
                                >
                                  {p.so_number}
                                </Link>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="text-right tabular-nums whitespace-nowrap">
                              {fmtRp(p.subtotal)}
                            </td>
                            <td className="text-right text-slate-600 tabular-nums whitespace-nowrap">
                              {p.ppn_amount > 0 ? fmtRp(p.ppn_amount) : '-'}
                            </td>
                            <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(p.grand_total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── 5. PERGERAKAN BARANG PER PART ─── */}
      {activeReport === 'item-movement' && (
        <ProductsTab
          customersList={initialCustomers}
          sitesList={initialSites}
          defaultStartDate={monthStart}
          defaultEndDate={todayISO}
        />
      )}

      {/* ─── 6. KARTU PIUTANG PER CUSTOMER (PRINTABLE PDF + CSV) ─── */}
      {activeReport === 'customer-ledger' && (
        <div className="space-y-4">
          <div className="print:hidden space-y-4">
            <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-blue-900">
              <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                <strong>Basis Tanggal:</strong> Tanggal Terbit Invoice (Debit) &amp;
                Tanggal Pembayaran (Kredit) per pelanggan, termasuk Saldo Awal
                sebelum periode.
              </span>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 items-end">
              <div>
                <label htmlFor="ledger-customer" className="label-modern">Pilih Pelanggan *</label>
                <select
                  id="ledger-customer"
                  value={customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="input-modern mt-1 font-semibold"
                >
                  <option value="">-- Pilih Pelanggan --</option>
                  {initialCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ledger-site" className="label-modern">Site Customer</label>
                <select
                  id="ledger-site"
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                  disabled={!customerId}
                  className="input-modern mt-1 disabled:opacity-50"
                >
                  <option value="">-- Semua Site --</option>
                  {visibleSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ledger-start-date" className="label-modern">Dari Tanggal</label>
                <input
                  id="ledger-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-modern mt-1"
                />
              </div>
              <div>
                <label htmlFor="ledger-end-date" className="label-modern">Sampai Tanggal</label>
                <input
                  id="ledger-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="input-modern mt-1"
                />
              </div>
              <button
                type="button"
                onClick={runCustomerLedger}
                disabled={loading}
                className="btn-primary text-xs h-[42px]"
              >
                <Search className="w-3.5 h-3.5" />
                {loading ? 'Menarik...' : 'Tampilkan Kartu Piutang'}
              </button>
            </div>
          </div>

          {ledgerData && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden print:border-0 print:shadow-none">
              {/* Toolbar Cetak & CSV (tersembunyi saat print) */}
              <div className="print:hidden px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                <span className="text-xs font-bold text-slate-700">
                  Kartu Piutang · {ledgerData.customer.company_name}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        [
                          'Tanggal',
                          'Tipe',
                          'No. Dokumen',
                          'Kode Site',
                          'Keterangan',
                          'Debit (Tagihan)',
                          'Kredit (Bayar)',
                          'Saldo Piutang',
                        ],
                        [
                          [
                            ledgerData.startDate,
                            'SALDO AWAL',
                            '-',
                            '-',
                            `Saldo sebelum ${ledgerData.startDate}`,
                            0,
                            0,
                            ledgerData.openingBalance,
                          ],
                          ...ledgerData.entries.map((e) => [
                            e.date,
                            e.type === 'invoice' ? 'INVOICE' : 'PEMBAYARAN',
                            e.doc_number,
                            e.site_code || '-',
                            `"${e.description}"`,
                            e.debit,
                            e.credit,
                            e.balance,
                          ]),
                        ],
                        `Kartu_Piutang_${ledgerData.customer.company_name.replace(/[^A-Za-z0-9]+/g, '_')}_${ledgerData.startDate}_${ledgerData.endDate}.csv`,
                      )
                    }
                    className="btn-secondary text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-primary text-xs"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak / PDF
                  </button>
                </div>
              </div>

              {/* Area Cetak Kartu Piutang */}
              <div className="p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      CV HARMONISINDO JAYA PART
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      Kartu Piutang Pelanggan (Statement of Account)
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">
                      Pelanggan:{' '}
                      <strong className="text-slate-900">
                        {ledgerData.customer.company_name}
                      </strong>
                      {ledgerData.customer.tax_id
                        ? ` · NPWP: ${ledgerData.customer.tax_id}`
                        : ''}
                      {ledgerData.siteFilter
                        ? ` · Site: ${ledgerData.siteFilter.code} - ${ledgerData.siteFilter.name}`
                        : ''}
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 sm:text-right tabular-nums">
                    <p>
                      Periode:{' '}
                      <strong>
                        {fmtDateID(ledgerData.startDate)} –{' '}
                        {fmtDateID(ledgerData.endDate)}
                      </strong>
                    </p>
                    <p className="mt-1">
                      Saldo Akhir:{' '}
                      <strong className="text-sm text-slate-900">
                        {fmtRp(ledgerData.closingBalance)}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <span className="text-[11px] text-slate-500 block">
                      Saldo Awal
                    </span>
                    <strong className="text-sm text-slate-800 tabular-nums">
                      {fmtRp(ledgerData.openingBalance)}
                    </strong>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <span className="text-[11px] text-slate-500 block">
                      Total Tagihan (Debit)
                    </span>
                    <strong className="text-sm text-blue-700 tabular-nums">
                      {fmtRp(ledgerData.totalDebit)}
                    </strong>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <span className="text-[11px] text-slate-500 block">
                      Total Bayar (Kredit)
                    </span>
                    <strong className="text-sm text-emerald-700 tabular-nums">
                      {fmtRp(ledgerData.totalCredit)}
                    </strong>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <span className="text-[11px] text-slate-500 block">
                      Saldo Akhir
                    </span>
                    <strong className="text-sm text-slate-900 tabular-nums">
                      {fmtRp(ledgerData.closingBalance)}
                    </strong>
                  </div>
                </div>

                <div tabIndex={0} role="region" aria-label="Tabel kartu piutang" className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                  <table className="erp-table min-w-[700px] text-xs">
                    <thead>
                      <tr>
                        <th>Tanggal</th>
                        <th>No. Invoice</th>
                        <th>Site</th>
                        <th>Keterangan</th>
                        <th className="text-right">Debit (Tagihan)</th>
                        <th className="text-right">Kredit (Bayar)</th>
                        <th className="text-right">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-slate-50/80 font-semibold">
                        <td className="tabular-nums">
                          {fmtDateID(ledgerData.startDate)}
                        </td>
                        <td>-</td>
                        <td>-</td>
                        <td>Saldo Awal sebelum periode</td>
                        <td className="text-right tabular-nums">-</td>
                        <td className="text-right tabular-nums">-</td>
                        <td className="text-right tabular-nums">
                          {fmtRp(ledgerData.openingBalance)}
                        </td>
                      </tr>
                      {ledgerData.entries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-8 text-center text-slate-600"
                          >
                            Tidak ada mutasi invoice maupun pembayaran pada
                            periode ini.
                          </td>
                        </tr>
                      ) : (
                        ledgerData.entries.map((entry) => (
                          <tr key={entry.id}>
                            <td className="whitespace-nowrap tabular-nums">
                              {fmtDateID(entry.date)}
                            </td>
                            <td className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                              <Link
                                href={`/dashboard/invoices/${entry.doc_id}`}
                                className="hover:underline print:no-underline print:text-slate-900"
                              >
                                {entry.doc_number}
                              </Link>
                            </td>
                            <td className="font-mono text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                              {entry.site_code || '-'}
                            </td>
                            <td className="text-slate-700">
                              {entry.description}
                            </td>
                            <td className="text-right tabular-nums whitespace-nowrap">
                              {entry.debit > 0 ? fmtRp(entry.debit) : '-'}
                            </td>
                            <td className="text-right text-emerald-700 tabular-nums whitespace-nowrap">
                              {entry.credit > 0 ? fmtRp(entry.credit) : '-'}
                            </td>
                            <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(entry.balance)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── 7. REKAP TRANSAKSI LENGKAP (SO - DO - INV - PEMBAYARAN) ─── */}
      {activeReport === 'transactions' && (
        <div className="space-y-4">
          <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-blue-900">
            <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>Basis Tanggal:</strong> Tanggal Pembuatan Sales Order (
              <code className="font-mono">so_date</code>) - menampilkan rantai
              lengkap PO, SO, DO, Invoice, Terbayar, dan Sisa untuk ekspor CSV
              menyeluruh.
            </span>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
            <div>
              <label htmlFor="trx-condition" className="label-modern">Filter Kondisi</label>
              <select
                id="trx-condition"
                value={trxSubType}
                onChange={(e) =>
                  setTrxSubType(
                    e.target.value as 'all_sales' | 'unpaid' | 'partial_do',
                  )
                }
                className="input-modern mt-1"
              >
                <option value="all_sales">Semua Transaksi</option>
                <option value="unpaid">Piutang (Belum Lunas)</option>
                <option value="partial_do">Backorder (Belum Terkirim)</option>
              </select>
            </div>
            <div>
              <label htmlFor="trx-customer" className="label-modern">Pelanggan</label>
              <select
                id="trx-customer"
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Pelanggan --</option>
                {initialCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="trx-site" className="label-modern">Site Customer</label>
              <select
                id="trx-site"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="input-modern mt-1"
              >
                <option value="">-- Semua Site --</option>
                {visibleSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} - {s.name}
                    {!customerId && customerNameById.get(s.customer_id)
                      ? ` (${customerNameById.get(s.customer_id)})`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="trx-start-date" className="label-modern">Dari Tgl SO</label>
              <input
                id="trx-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div>
              <label htmlFor="trx-end-date" className="label-modern">Sampai Tgl SO</label>
              <input
                id="trx-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <button
              type="button"
              onClick={runTransactionsReport}
              disabled={loading}
              className="btn-primary text-xs h-[42px]"
            >
              <Search className="w-3.5 h-3.5" />
              {loading ? 'Menarik...' : 'Tampilkan Rekap'}
            </button>
          </div>

          {trxData && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-800">
                  {trxData.length} Transaksi Ditemukan
                </span>
                {trxData.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        [
                          'Tanggal SO',
                          'Klien',
                          'Kode Site',
                          'No. PO',
                          'No. SO',
                          'No. DO',
                          'Status Kirim',
                          'Invoice',
                          'Tgl Invoice',
                          'Jatuh Tempo',
                          'Status Bayar',
                          'Hari Telat',
                          'Kelompok Aging',
                          'Total',
                          'Terbayar',
                          'Sisa',
                        ],
                        trxData.map((item) => {
                          const isCancelled = item.payment_status
                            ?.toLowerCase()
                            .includes('cancel');
                          const isNotBilled =
                            item.aging_bucket === 'Tidak Ditagih';
                          const isPaid =
                            item.payment_status?.toLowerCase() === 'paid';
                          const sisaTagihan =
                            isPaid || isCancelled || isNotBilled
                              ? 0
                              : Math.max(
                                  0,
                                  (item.total_order_value || 0) -
                                    (item.total_paid_amount || 0),
                                );
                          return [
                            fmtDateID(item.so_date),
                            `"${item.company_name || ''}"`,
                            item.site_code || '-',
                            item.po_number || '-',
                            item.so_number ?? '',
                            `"${item.do_numbers || ''}"`,
                            item.delivery_status ?? '',
                            item.invoice_number ?? '',
                            item.invoice_created_at
                              ? fmtDateID(item.invoice_created_at)
                              : '-',
                            item.due_date ? fmtDateID(item.due_date) : '-',
                            item.payment_status ?? '',
                            item.days_past_due,
                            item.aging_bucket,
                            item.total_order_value ?? '',
                            item.total_paid_amount || 0,
                            sisaTagihan,
                          ];
                        }),
                        `Laporan_Transaksi_Lengkap_${startDate}_${endDate}.csv`,
                      )
                    }
                    className="btn-secondary text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV Lengkap
                  </button>
                )}
              </div>

              {trxData.length === 0 ? (
                <div className="p-8">
                  <EmptyState
                    icon={<BarChart3 className="w-5 h-5" />}
                    title="Tidak ada transaksi"
                    description="Tidak ada data SO–DO–Invoice pada rentang tanggal tersebut."
                  />
                </div>
              ) : (
                <div tabIndex={0} role="region" aria-label="Tabel rekap transaksi" className="overflow-auto max-h-[65vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                  <table className="erp-table min-w-[960px] text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th>Tanggal SO</th>
                        <th>Pelanggan</th>
                        <th>Site</th>
                        <th>SO / PO</th>
                        <th>Pengiriman (DO)</th>
                        <th>Penagihan (INV)</th>
                        <th>Aging</th>
                        <th className="text-right">Nilai</th>
                        <th className="text-right">Terbayar</th>
                        <th className="text-right">Sisa</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trxData.map((item) => {
                        const isCancelled = item.payment_status
                          ?.toLowerCase()
                          .includes('cancel');
                        const isNotBilled =
                          item.aging_bucket === 'Tidak Ditagih';
                        const isPaid =
                          item.payment_status?.toLowerCase() === 'paid';
                        const balance =
                          isPaid || isCancelled || isNotBilled
                            ? 0
                            : Math.max(
                                0,
                                (item.total_order_value || 0) -
                                  (item.total_paid_amount || 0),
                              );

                        const custMatch = initialCustomers.find(
                          (c) => c.id === item.customer_id,
                        );

                        return (
                          <tr
                            key={item.so_id}
                            className={isCancelled ? 'opacity-65 bg-slate-50/70' : ''}
                          >
                            <td className="text-slate-600 whitespace-nowrap tabular-nums">
                              {fmtDateID(item.so_date)}
                            </td>
                            <td>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CustomerAvatar
                                  companyName={item.company_name || '-'}
                                  logoPath={custMatch?.logo_path ?? null}
                                  size="list"
                                />
                                <span className="font-semibold text-slate-800 truncate max-w-[200px]">
                                  {item.company_name || '-'}
                                </span>
                              </div>
                            </td>
                            <td className="whitespace-nowrap">
                              {item.site_code ? (
                                <span
                                  title={item.site_name ?? undefined}
                                  className="inline-block font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded"
                                >
                                  {item.site_code}
                                </span>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              <Link
                                href={`/dashboard/sales-orders/${item.so_id}`}
                                className="font-mono font-semibold text-blue-700 hover:underline"
                              >
                                {item.so_number}
                              </Link>
                              <div className="text-[11px] text-slate-600">
                                PO: {item.po_number || '-'}
                              </div>
                              {item.is_delivery_only && (
                                <span className="inline-block text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.2 rounded mt-0.5">
                                  Delivery-Only
                                </span>
                              )}
                            </td>
                            <td>
                              <div className="font-medium text-slate-700">
                                {item.delivery_status || '-'}
                              </div>
                              {item.do_numbers && (
                                <div className="text-[11px] font-mono text-slate-600 truncate max-w-[160px]">
                                  {item.do_numbers}
                                </div>
                              )}
                            </td>
                            <td>
                              <div className="font-mono font-semibold text-slate-800">
                                {isNotBilled
                                  ? 'Tidak Ditagih'
                                  : item.invoice_number || 'Belum terbit'}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                {item.payment_status || '-'}
                                {item.invoice_created_at
                                  ? ` · ${fmtDateID(item.invoice_created_at)}`
                                  : ''}
                              </div>
                            </td>
                            <td className="whitespace-nowrap">
                              {isNotBilled ? (
                                <StatusBadge tone="neutral">
                                  Tidak Ditagih
                                </StatusBadge>
                              ) : item.days_past_due > 0 ? (
                                <StatusBadge tone="danger">
                                  {item.aging_bucket} (+{item.days_past_due}h)
                                </StatusBadge>
                              ) : item.aging_bucket === 'Belum Jatuh Tempo' ? (
                                <StatusBadge tone="info">
                                  {item.aging_bucket}
                                </StatusBadge>
                              ) : (
                                <span className="text-slate-500">
                                  {item.aging_bucket}
                                </span>
                              )}
                            </td>
                            <td className="text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {fmtRp(item.total_order_value || 0)}
                            </td>
                            <td className="text-right text-emerald-700 tabular-nums whitespace-nowrap">
                              {fmtRp(item.total_paid_amount || 0)}
                            </td>
                            <td className="text-right font-bold tabular-nums whitespace-nowrap">
                              {balance > 0 ? (
                                <span className="text-rose-700">
                                  {fmtRp(balance)}
                                </span>
                              ) : (
                                <span className="text-slate-600">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
