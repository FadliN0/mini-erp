'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileClock,
  FileWarning,
  Percent,
  ShoppingCart,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { fmtDateID, fmtRp, fmtRpCompact } from '@/lib/format';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import { StatusBadge } from '@/components/ui/status-badges';
import { AgingStackedBar } from '@/components/DashboardCharts';
import {
  MarginByMonthChart,
  OrderStatusDonutChart,
} from '@/components/MonitoringCharts';
import type {
  AgingCustomerRow,
  LostQuotationRow,
  MonitoringData,
  MonitoringMarginRow,
  MonitoringOrderRow,
  StaleQuotationRow,
  UpcomingInvoiceRow,
} from './queries';

type MonitoringTab = 'pesanan' | 'margin' | 'qo-expired' | 'qo-lost' | 'piutang';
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

function PurchaseBadge({
  status,
}: {
  status: MonitoringOrderRow['purchase_status'];
}) {
  if (status === 'sudah') {
    return <StatusBadge tone="success">Sudah</StatusBadge>;
  }
  if (status === 'sebagian') {
    return <StatusBadge tone="info">Sebagian</StatusBadge>;
  }
  return <StatusBadge tone="warning">Belum</StatusBadge>;
}

function DeliveryBadge({
  status,
}: {
  status: MonitoringOrderRow['delivery_status'];
}) {
  if (status === 'selesai') {
    return <StatusBadge tone="success">Selesai</StatusBadge>;
  }
  if (status === 'dalam') {
    return <StatusBadge tone="info">Sebagian</StatusBadge>;
  }
  return <StatusBadge tone="neutral">Belum</StatusBadge>;
}

function InvoiceBadge({
  status,
}: {
  status: MonitoringOrderRow['invoice_status'];
}) {
  if (status === 'terbit') {
    return <StatusBadge tone="success">Terbit</StatusBadge>;
  }
  if (status === 'tidak_ditagih') {
    return <StatusBadge tone="neutral">Tidak Ditagih</StatusBadge>;
  }
  return <StatusBadge tone="neutral">Belum</StatusBadge>;
}

function PaymentBadge({
  status,
}: {
  status: MonitoringOrderRow['payment_status'];
}) {
  switch (status) {
    case 'lunas':
      return <StatusBadge tone="success">Lunas</StatusBadge>;
    case 'overdue':
      return <StatusBadge tone="danger">Overdue</StatusBadge>;
    case 'partial':
      return <StatusBadge tone="info">Partial</StatusBadge>;
    case 'belum':
      return <StatusBadge tone="warning">Belum</StatusBadge>;
    case 'tidak_ditagih':
      return <StatusBadge tone="neutral">Tidak Ditagih</StatusBadge>;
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

  const toggleExpandSo = useCallback((soId: string) => {
    setExpandedSoIds((prev) => {
      const next = new Set(prev);
      if (next.has(soId)) next.delete(soId);
      else next.add(soId);
      return next;
    });
  }, []);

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

  // === KOLOM DATATABLE: MONITORING PESANAN ===
  const orderColumns = useMemo<DataTableColumnDef<MonitoringOrderRow>[]>(
    () => [
      {
        id: 'expand',
        header: '',
        enableSorting: false,
        meta: { align: 'center', headerClassName: 'w-10', cellClassName: 'w-10' },
        cell: ({ row }) => {
          const isExpanded = expandedSoIds.has(row.original.so_id);
          return (
            <button
              type="button"
              onClick={() => toggleExpandSo(row.original.so_id)}
              title="Lihat Sisa Kirim (Backorder) per Item"
              aria-expanded={isExpanded}
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <ChevronRight
                className={`w-4 h-4 transition-transform ${
                  isExpanded ? 'rotate-90 text-blue-600' : ''
                }`}
              />
            </button>
          );
        },
      },
      {
        accessorKey: 'so_number',
        header: 'Pesanan (SO) & Customer',
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <CustomerAvatar
                companyName={o.customer_name}
                logoPath={o.customer_logo_path}
                size="list"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link
                    href={`/dashboard/sales-orders/${o.so_id}`}
                    className="font-mono text-xs font-semibold text-blue-700 hover:underline"
                  >
                    {o.so_number}
                  </Link>
                  {o.is_delivery_only && (
                    <span className="inline-block text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.2 rounded">
                      Delivery-Only
                    </span>
                  )}
                </div>
                <div className="font-semibold text-slate-800 text-xs sm:text-sm truncate">
                  {o.customer_name}
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {fmtDateID(o.so_date)} · PO: {o.po_number} · {o.items.length}{' '}
                  item
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'purchase_status',
        header: 'Pembelian',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <PurchaseBadge status={row.original.purchase_status} />
        ),
      },
      {
        accessorKey: 'delivery_status',
        header: 'Pengiriman',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <DeliveryBadge status={row.original.delivery_status} />
        ),
      },
      {
        accessorKey: 'invoice_status',
        header: 'Invoice',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <InvoiceBadge status={row.original.invoice_status} />
        ),
      },
      {
        accessorKey: 'payment_status',
        header: 'Pembayaran',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <PaymentBadge status={row.original.payment_status} />
        ),
      },
      {
        accessorKey: 'stage_age_days',
        header: 'Umur / Status Tahap',
        cell: ({ row }) => {
          const o = row.original;
          const isOldNoDo =
            o.delivery_status === 'belum' && o.days_since_so > noDoThresholdDays;
          return (
            <span
              className={`text-xs font-semibold whitespace-nowrap ${
                o.is_overdue
                  ? 'text-rose-700'
                  : o.is_done_no_invoice
                    ? 'text-blue-700'
                    : isOldNoDo
                      ? 'text-amber-800'
                      : 'text-slate-600'
              }`}
            >
              {o.stage_label}
            </span>
          );
        },
      },
    ],
    [expandedSoIds, noDoThresholdDays, toggleExpandSo],
  );

  // === KOLOM DATATABLE: MARGIN PER PESANAN ===
  const marginColumns = useMemo<DataTableColumnDef<MonitoringMarginRow>[]>(
    () => [
      {
        accessorKey: 'so_number',
        header: 'No. SO & Customer',
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <CustomerAvatar
                companyName={m.customer_name}
                logoPath={m.customer_logo_path}
                size="list"
              />
              <div className="min-w-0">
                <Link
                  href={`/dashboard/sales-orders/${m.so_id}`}
                  className="font-mono text-xs font-semibold text-blue-700 hover:underline"
                >
                  {m.so_number}
                </Link>
                <div className="text-xs font-semibold text-slate-800 truncate">
                  {m.customer_name}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'month_key',
        header: 'Bulan',
        cell: ({ row }) => (
          <span className="text-xs text-slate-500 whitespace-nowrap">
            {fmtMonthKey(row.original.month_key)}
          </span>
        ),
      },
      {
        accessorKey: 'sell_value',
        header: 'Nilai Jual (INV)',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const m = row.original;
          return m.has_invoice ? (
            <span className="font-semibold text-slate-800 whitespace-nowrap">
              {fmtRp(m.sell_value)}
            </span>
          ) : (
            <span className="text-xs text-slate-400">Belum ada invoice</span>
          );
        },
      },
      {
        accessorKey: 'buy_value',
        header: 'Nilai Beli (Vendor)',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const m = row.original;
          return m.has_purchase ? (
            <span className="font-semibold text-slate-700 whitespace-nowrap">
              {fmtRp(m.buy_value)}
            </span>
          ) : (
            <span className="text-xs text-amber-700 font-semibold">—</span>
          );
        },
      },
      {
        accessorKey: 'margin_amount',
        header: 'Margin',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const m = row.original;
          if (!m.has_purchase) {
            return <StatusBadge tone="warning">Data beli belum lengkap</StatusBadge>;
          }
          if (!m.has_invoice) {
            return <StatusBadge tone="neutral">Menunggu invoice</StatusBadge>;
          }
          return (
            <span
              className={`font-bold whitespace-nowrap ${
                (m.margin_amount ?? 0) < 0
                  ? 'text-rose-600'
                  : (m.margin_pct ?? 0) < 10
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {fmtRp(m.margin_amount ?? 0)}
              {m.margin_pct !== null ? ` (${m.margin_pct.toFixed(1)}%)` : ''}
            </span>
          );
        },
      },
    ],
    [],
  );

  // === KOLOM DATATABLE: QUOTATION EXPIRED ===
  const staleQoColumns = useMemo<DataTableColumnDef<StaleQuotationRow>[]>(
    () => [
      {
        accessorKey: 'quotation_number',
        header: 'No. Quotation',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/quotations/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
          >
            {row.original.quotation_number}
          </Link>
        ),
      },
      {
        accessorKey: 'customer_name',
        header: 'Customer',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <CustomerAvatar
              companyName={row.original.customer_name}
              logoPath={row.original.customer_logo_path}
              size="list"
            />
            <Link
              href={`/dashboard/customers/${row.original.customer_id}`}
              className="font-semibold text-slate-800 hover:text-blue-600 truncate"
            >
              {row.original.customer_name}
            </Link>
          </div>
        ),
      },
      {
        accessorKey: 'grand_total',
        header: 'Nilai Menggantung',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.grand_total)}
          </span>
        ),
      },
      {
        accessorKey: 'days_overdue',
        header: 'Lewat Masa Berlaku',
        meta: { align: 'center', numeric: true },
        cell: ({ row }) => {
          const q = row.original;
          return (
            <div className="whitespace-nowrap">
              <StatusBadge tone="warning" className="font-bold">
                +{q.days_overdue} hari
              </StatusBadge>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {q.basis === 'valid_until' && q.valid_until
                  ? `Valid s/d ${fmtDateID(q.valid_until)}`
                  : 'Tanpa valid_until (>14h)'}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'created_by',
        header: 'Dibuat Oleh (Follow-up)',
        cell: ({ row }) => (
          <span className="font-medium text-slate-700">
            {row.original.created_by}
          </span>
        ),
      },
      {
        id: 'action',
        header: 'Detail',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <Link
            href={`/dashboard/quotations/${row.original.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
          >
            Buka QO
            <ExternalLink className="w-3 h-3" />
          </Link>
        ),
      },
    ],
    [],
  );

  // === KOLOM DATATABLE: QUOTATION LOST (>30 HARI) ===
  const lostQoColumns = useMemo<DataTableColumnDef<LostQuotationRow>[]>(
    () => [
      {
        accessorKey: 'quotation_number',
        header: 'No. Quotation',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/quotations/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
          >
            {row.original.quotation_number}
          </Link>
        ),
      },
      {
        accessorKey: 'customer_name',
        header: 'Customer',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <CustomerAvatar
              companyName={row.original.customer_name}
              logoPath={row.original.customer_logo_path}
              size="list"
            />
            <Link
              href={`/dashboard/customers/${row.original.customer_id}`}
              className="font-semibold text-slate-800 hover:text-blue-600 truncate"
            >
              {row.original.customer_name}
            </Link>
          </div>
        ),
      },
      {
        accessorKey: 'grand_total',
        header: 'Nilai Penawaran',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.grand_total)}
          </span>
        ),
      },
      {
        accessorKey: 'age_days',
        header: 'Umur Penawaran',
        meta: { align: 'center', numeric: true },
        cell: ({ row }) => {
          const q = row.original;
          return (
            <div className="whitespace-nowrap">
              <StatusBadge tone="danger" className="font-bold">
                Lost ({q.age_days} hari)
              </StatusBadge>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Basis: {q.basis_date ? fmtDateID(q.basis_date) : '—'}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'created_by',
        header: 'Dibuat Oleh (Follow-up)',
        cell: ({ row }) => (
          <span className="font-medium text-slate-700">
            {row.original.created_by}
          </span>
        ),
      },
      {
        id: 'action',
        header: 'Detail',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <Link
            href={`/dashboard/quotations/${row.original.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
          >
            Buka QO
            <ExternalLink className="w-3 h-3" />
          </Link>
        ),
      },
    ],
    [],
  );

  // === KOLOM DATATABLE: AGING PIUTANG PER CUSTOMER ===
  const agingColumns = useMemo<DataTableColumnDef<AgingCustomerRow>[]>(
    () => [
      {
        accessorKey: 'customer_name',
        header: 'Customer',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <CustomerAvatar
              companyName={row.original.customer_name}
              logoPath={row.original.customer_logo_path}
              size="list"
            />
            <Link
              href={`/dashboard/customers/${row.original.customer_id}`}
              className="font-semibold text-slate-800 hover:text-blue-600 truncate"
            >
              {row.original.customer_name}
            </Link>
          </div>
        ),
      },
      {
        accessorKey: 'not_due',
        header: 'Belum Jatuh Tempo',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="text-slate-600 whitespace-nowrap">
            {row.original.not_due > 0 ? fmtRp(row.original.not_due) : '—'}
          </span>
        ),
      },
      {
        accessorKey: 'd1_30',
        header: 'Telat 1–30 Hari',
        meta: { align: 'right', numeric: true, headerClassName: 'text-amber-700' },
        cell: ({ row }) => (
          <span className="font-semibold text-amber-700 whitespace-nowrap">
            {row.original.d1_30 > 0 ? fmtRp(row.original.d1_30) : '—'}
          </span>
        ),
      },
      {
        accessorKey: 'd31_60',
        header: 'Telat 31–60 Hari',
        meta: { align: 'right', numeric: true, headerClassName: 'text-rose-600' },
        cell: ({ row }) => (
          <span className="font-semibold text-rose-600 whitespace-nowrap">
            {row.original.d31_60 > 0 ? fmtRp(row.original.d31_60) : '—'}
          </span>
        ),
      },
      {
        accessorKey: 'd60_plus',
        header: 'Telat >60 Hari',
        meta: { align: 'right', numeric: true, headerClassName: 'text-rose-700' },
        cell: ({ row }) => (
          <span className="font-bold text-rose-700 whitespace-nowrap">
            {row.original.d60_plus > 0 ? fmtRp(row.original.d60_plus) : '—'}
          </span>
        ),
      },
      {
        accessorKey: 'total',
        header: 'Total Piutang',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.total)}
          </span>
        ),
      },
    ],
    [],
  );

  // === KOLOM DATATABLE: INVOICE AKAN JATUH TEMPO ===
  const upcomingColumns = useMemo<DataTableColumnDef<UpcomingInvoiceRow>[]>(
    () => [
      {
        accessorKey: 'invoice_number',
        header: 'No. Invoice',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/invoices/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
          >
            {row.original.invoice_number}
          </Link>
        ),
      },
      {
        accessorKey: 'customer_name',
        header: 'Customer',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 min-w-0">
            <CustomerAvatar
              companyName={row.original.customer_name}
              logoPath={row.original.customer_logo_path}
              size="list"
            />
            <Link
              href={`/dashboard/customers/${row.original.customer_id}`}
              className="font-semibold text-slate-800 hover:text-blue-600 truncate"
            >
              {row.original.customer_name}
            </Link>
          </div>
        ),
      },
      {
        accessorKey: 'due_date',
        header: 'Tanggal Jatuh Tempo',
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="text-slate-700 whitespace-nowrap">
            {fmtDateID(row.original.due_date)}
          </span>
        ),
      },
      {
        accessorKey: 'days_until_due',
        header: 'Sisa Hari',
        meta: { align: 'center', numeric: true },
        cell: ({ row }) => {
          const days = row.original.days_until_due;
          return (
            <StatusBadge tone={days <= 3 ? 'danger' : 'warning'}>
              {days === 0 ? 'Hari ini' : `${days} hari lagi`}
            </StatusBadge>
          );
        },
      },
      {
        accessorKey: 'balance_due',
        header: 'Sisa Tagihan',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.balance_due)}
          </span>
        ),
      },
    ],
    [],
  );

  const hasOrderFilters =
    orderSearch.trim() !== '' ||
    orderCustomerFilter !== '' ||
    orderAlertFilter !== 'attention';

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-12">
      {/* ─── HEADER ─── */}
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
            <strong className="text-slate-700">{fmtDateID(data.todayISO)}</strong>
          </span>
        }
      />

      {/* ─── PERINGATAN EKSPLISIT BILA DATA TERPOTONG BATAS MUAT ─── */}
      {data.truncationWarnings && data.truncationWarnings.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5 shadow-sm"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">
              Sebagian data Monitoring terpotong batas muat — angka ringkasan
              mungkin belum mencakup seluruh riwayat lama:
            </p>
            <ul className="list-disc list-inside space-y-0.5 text-amber-800">
              {data.truncationWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* ─── STRIP 4 KPI BULAN INI (FLAT PUTIH + BORDER) ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Omset Bulan Ini
            </span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {fmtRpCompact(data.kpi.omsetBulanIni)}
          </div>
          {targetProgressPct !== null ? (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-medium text-slate-500 tabular-nums">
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
            <p className="text-[11px] text-slate-400">
              Target bulan ini belum diset
            </p>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Uang Masuk (Cash-In)
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-700 tabular-nums">
            {fmtRpCompact(data.kpi.cashInBulanIni)}
          </div>
          <p className="text-[11px] text-slate-400">
            Total pembayaran diterima bulan ini
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Piutang Berjalan
            </span>
            <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
            {fmtRpCompact(data.kpi.totalPiutang)}
          </div>
          <p className="text-[11px] font-semibold text-rose-600 tabular-nums">
            Overdue: {fmtRpCompact(data.kpi.totalOverdue)} (
            {data.alerts.overdueInvoiceCount} inv)
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Estimasi Margin Bulan Ini
            </span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          {data.kpi.marginBulanIni !== null ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                  {fmtRpCompact(data.kpi.marginBulanIni)}
                </span>
                {data.kpi.marginPctBulanIni !== null && (
                  <StatusBadge tone="success" className="tabular-nums">
                    {data.kpi.marginPctBulanIni.toFixed(1)}%
                  </StatusBadge>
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
              <div className="text-base font-semibold text-slate-400 pt-1">
                Data beli belum lengkap
              </div>
              <p className="text-[11px] text-slate-400">
                Belum ada SO bulan ini yang terhubung ke pembelian
              </p>
            </>
          )}
        </div>
      </div>

      {/* ─── 6 KARTU PENGECUALIAN (CLICKABLE) ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => jumpToOrderAlert('overdue')}
          className={`text-left p-3.5 rounded-xl border shadow-sm transition-colors ${
            activeTab === 'pesanan' && orderAlertFilter === 'overdue'
              ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-500/15'
              : 'bg-white border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase text-rose-700">
            <span>Invoice Overdue</span>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {data.alerts.overdueInvoiceCount}
          </div>
          <div className="text-[11px] text-slate-500 truncate tabular-nums">
            {fmtRpCompact(data.alerts.overdueInvoiceTotal)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOrderAlert('old_no_do')}
          className={`text-left p-3.5 rounded-xl border shadow-sm transition-colors ${
            activeTab === 'pesanan' && orderAlertFilter === 'old_no_do'
              ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-500/15'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase text-amber-800">
            <span>SO Belum DO &gt;{noDoThresholdDays}h</span>
            <Clock className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {oldNoDoCountDynamic}
          </div>
          <div className="text-[11px] text-slate-500">
            Ambang indent bisa diatur
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOrderAlert('done_no_inv')}
          className={`text-left p-3.5 rounded-xl border shadow-sm transition-colors ${
            activeTab === 'pesanan' && orderAlertFilter === 'done_no_inv'
              ? 'bg-blue-50/70 border-blue-400 ring-2 ring-blue-500/15'
              : 'bg-white border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase text-blue-700">
            <span>DO Selesai Blm INV</span>
            <FileWarning className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {data.alerts.doneNoInvoiceCount}
          </div>
          <div className="text-[11px] text-slate-500">
            Barang terkirim, belum ditagih
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOrderAlert('not_purchased')}
          className={`text-left p-3.5 rounded-xl border shadow-sm transition-colors ${
            activeTab === 'pesanan' && orderAlertFilter === 'not_purchased'
              ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-500/15'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase text-amber-800">
            <span>SO Belum Dibeli</span>
            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {data.alerts.notPurchasedSoCount}
          </div>
          <div className="text-[11px] text-slate-500">
            Belum ada pembelian vendor
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('qo-expired')}
          className={`text-left p-3.5 rounded-xl border shadow-sm transition-colors ${
            activeTab === 'qo-expired'
              ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-500/15'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase text-amber-800">
            <span>Quotation Expired</span>
            <FileClock className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {data.alerts.staleQuotationCount}
          </div>
          <div className="text-[11px] text-slate-500 truncate tabular-nums">
            {fmtRpCompact(data.alerts.staleQuotationTotal)} menggantung
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('qo-lost')}
          className={`text-left p-3.5 rounded-xl border shadow-sm transition-colors ${
            activeTab === 'qo-lost'
              ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-500/15'
              : 'bg-white border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase text-rose-700">
            <span>Quotation Lost</span>
            <FileWarning className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {data.alerts.lostQuotationCount}
          </div>
          <div className="text-[11px] text-slate-500 truncate tabular-nums">
            {fmtRpCompact(data.alerts.lostQuotationTotal)} (&gt;30 hr)
          </div>
        </button>
      </div>

      {/* ─── NAVIGASI 5 TAB (UNDERLINE ERP TABS) ─── */}
      <div
        role="tablist"
        className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto custom-scrollbar"
      >
        {(
          [
            {
              id: 'pesanan',
              label: 'Monitoring Pesanan',
              count: data.orders.length,
            },
            {
              id: 'margin',
              label: 'Margin Pesanan',
              count: data.margins.length,
            },
            {
              id: 'qo-expired',
              label: 'Quotation Expired',
              count: data.staleQuotations.length,
            },
            {
              id: 'qo-lost',
              label: 'Quotation Lost',
              count: data.lostQuotations.length,
            },
            {
              id: 'piutang',
              label: 'Piutang & Aging',
              count: data.agingByCustomer.length,
            },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-2 ${
                isActive
                  ? 'text-blue-600'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {tab.count}
              </span>
              {isActive && (
                <span
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 rounded-t-full"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: MONITORING PESANAN + SISA KIRIM ================= */}
      {activeTab === 'pesanan' && (
        <div className="space-y-4">
          {/* Ringkasan Donut Distribusi Status SO */}
          <OrderStatusDonutChart orders={data.orders} />

          {/* FilterBar */}
          <FilterBar
            searchValue={orderSearch}
            onSearchChange={setOrderSearch}
            searchPlaceholder="Cari No. SO / Customer / PO..."
            hasActiveFilters={hasOrderFilters}
            onReset={() => {
              setOrderSearch('');
              setOrderCustomerFilter('');
              setOrderAlertFilter('attention');
            }}
            rightSlot={
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <span>Ambang belum DO:</span>
                  <select
                    aria-label="Ambang hari SO belum DO"
                    value={noDoThresholdDays}
                    onChange={(e) =>
                      setNoDoThresholdDays(Number(e.target.value))
                    }
                    className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
                  >
                    <option value={7}>&gt; 7 hari</option>
                    <option value={14}>&gt; 14 hari</option>
                    <option value={30}>&gt; 30 hari</option>
                    <option value={45}>&gt; 45 hari</option>
                  </select>
                </div>
              </div>
            }
          >
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setOrderAlertFilter('attention')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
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
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                  orderAlertFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua SO
              </button>
            </div>

            {orderAlertFilter !== 'attention' && orderAlertFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setOrderAlertFilter('attention')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg hover:bg-blue-100 transition-colors"
              >
                <span>
                  {orderAlertFilter === 'overdue'
                    ? 'Invoice Overdue'
                    : orderAlertFilter === 'old_no_do'
                      ? `Belum DO >${noDoThresholdDays}h`
                      : orderAlertFilter === 'done_no_inv'
                        ? 'DO Selesai Blm INV'
                        : 'Belum Dibeli'}
                </span>
                <X className="w-3 h-3" />
              </button>
            )}

            <select
              aria-label="Filter customer"
              value={orderCustomerFilter}
              onChange={(e) => setOrderCustomerFilter(e.target.value)}
              className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 max-w-[200px]"
            >
              <option value="">Semua Customer</option>
              {customerOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FilterBar>

          {/* Tabel Jalur Pesanan (DataTable + Expandable Backorder) */}
          <DataTable
            data={filteredOrders}
            columns={orderColumns}
            getRowId={(r) => r.so_id}
            minWidthClass="min-w-[900px]"
            maxHeightClass="max-h-[65vh]"
            stickyHeader
            pageSize={25}
            isRowExpanded={(row) => expandedSoIds.has(row.so_id)}
            renderExpandedRow={(row) => (
              <div className="px-6 py-4 bg-slate-50/90">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Rincian Sisa Kirim (Backorder) — {row.so_number}
                </div>
                <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
                  <table className="erp-table text-xs min-w-[600px]">
                    <thead>
                      <tr>
                        <th>Part Code</th>
                        <th>Nama Barang</th>
                        <th className="text-right">Qty SO</th>
                        <th className="text-right">Dibeli Vendor</th>
                        <th className="text-right">Terkirim (DO)</th>
                        <th className="text-right">Sisa Kirim</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {row.items.map((it) => (
                        <tr key={it.so_item_id}>
                          <td className="font-mono font-semibold text-slate-800">
                            {it.part_code}
                          </td>
                          <td className="text-slate-700">{it.part_name}</td>
                          <td className="text-right font-semibold">
                            {it.qty_so} {it.unit}
                          </td>
                          <td className="text-right text-slate-600">
                            {it.qty_bought} {it.unit}
                          </td>
                          <td className="text-right text-emerald-700 font-semibold">
                            {it.qty_delivered} {it.unit}
                          </td>
                          <td className="text-right font-bold">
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
              </div>
            )}
            emptyTitle="Tidak ada Sales Order pada filter ini"
            emptyDescription="Coba ubah filter indikator atau tampilkan Semua SO."
          />
        </div>
      )}

      {/* ================= TAB 2: MARGIN PER PESANAN ================= */}
      {activeTab === 'margin' && (
        <div className="space-y-5">
          {/* Chart ComposedChart: Omset + Beli + % Margin per Bulan */}
          <MarginByMonthChart marginByMonth={data.marginByMonth} />

          {/* AGREGAT PER BULAN & PER CUSTOMER */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Per Bulan */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="erp-card-header">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Agregat Margin per Bulan
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Hanya menjumlahkan SO dengan invoice &amp; data pembelian
                    lengkap.
                  </p>
                </div>
              </div>
              <div className="overflow-auto max-h-64 custom-scrollbar">
                <table className="erp-table text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th>Bulan</th>
                      <th className="text-right">Jual</th>
                      <th className="text-right">Beli</th>
                      <th className="text-right">Margin</th>
                      <th className="text-center">SO</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {data.marginByMonth.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 text-center text-slate-400"
                        >
                          Belum ada data invoice.
                        </td>
                      </tr>
                    ) : (
                      data.marginByMonth.map((m) => (
                        <tr key={m.month_key}>
                          <td className="font-semibold text-slate-800 whitespace-nowrap">
                            {fmtMonthKey(m.month_key)}
                          </td>
                          <td className="text-right text-slate-700 whitespace-nowrap">
                            {m.complete_count > 0
                              ? fmtRpCompact(m.sell_total)
                              : '—'}
                          </td>
                          <td className="text-right text-slate-600 whitespace-nowrap">
                            {m.complete_count > 0
                              ? fmtRpCompact(m.buy_total)
                              : '—'}
                          </td>
                          <td className="text-right font-bold whitespace-nowrap">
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
                          <td className="text-center text-slate-500 whitespace-nowrap">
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
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="erp-card-header">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Agregat Margin per Customer
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    SO tanpa data pembelian tidak dimasukkan ke kalkulasi
                    margin.
                  </p>
                </div>
              </div>
              <div className="overflow-auto max-h-64 custom-scrollbar">
                <table className="erp-table text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th>Customer</th>
                      <th className="text-right">Jual</th>
                      <th className="text-right">Margin</th>
                      <th className="text-center">SO</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {data.marginByCustomer.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-8 text-center text-slate-400"
                        >
                          Belum ada data margin.
                        </td>
                      </tr>
                    ) : (
                      data.marginByCustomer.map((c) => (
                        <tr key={c.customer_id}>
                          <td className="font-semibold text-slate-800 max-w-[220px]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CustomerAvatar
                                companyName={c.customer_name}
                                logoPath={c.customer_logo_path}
                                size="list"
                              />
                              <Link
                                href={`/dashboard/customers/${c.customer_id}`}
                                className="hover:text-blue-600 truncate"
                              >
                                {c.customer_name}
                              </Link>
                            </div>
                          </td>
                          <td className="text-right text-slate-700 whitespace-nowrap">
                            {c.complete_count > 0
                              ? fmtRpCompact(c.sell_total)
                              : '—'}
                          </td>
                          <td className="text-right font-bold whitespace-nowrap">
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
                          <td className="text-center text-slate-500 whitespace-nowrap">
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
          <div className="space-y-3">
            <FilterBar
              hasActiveFilters={
                marginMonthFilter !== 'all' || marginStatusFilter !== 'all'
              }
              onReset={() => {
                setMarginMonthFilter('all');
                setMarginStatusFilter('all');
              }}
              rightSlot={
                <span className="text-xs text-slate-500">
                  Jual = invoice non-Cancelled · Beli = pembelian terhubung SO
                </span>
              }
            >
              <select
                aria-label="Filter bulan margin"
                value={marginMonthFilter}
                onChange={(e) => setMarginMonthFilter(e.target.value)}
                className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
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
                className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="all">Semua Pesanan</option>
                <option value="complete">Data Lengkap Saja</option>
                <option value="incomplete">Data Beli Belum Lengkap</option>
              </select>
            </FilterBar>

            <DataTable
              data={filteredMargins}
              columns={marginColumns}
              getRowId={(r) => r.so_id}
              minWidthClass="min-w-[780px]"
              maxHeightClass="max-h-[55vh]"
              stickyHeader
              pageSize={25}
              emptyTitle="Tidak ada data margin pada filter ini"
              emptyDescription="Ubah filter bulan atau status kelengkapan untuk melihat pesanan lain."
            />
          </div>
        </div>
      )}

      {/* ================= TAB 3: QUOTATION EXPIRED (TABEL + BADGE, TANPA CHART) ================= */}
      {activeTab === 'qo-expired' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Quotation Expired ({data.staleQuotations.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Quotation berstatus Sent yang melewati <code>valid_until</code>{' '}
                (atau &gt;14 hari bila tanpa <code>valid_until</code>), belum
                Approved, dan belum masuk tahap Lost (&gt;30 hari).
              </p>
            </div>
            <div className="text-right tabular-nums">
              <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                Total Nilai Menggantung
              </span>
              <span className="text-base font-bold text-amber-800">
                {fmtRp(data.alerts.staleQuotationTotal)}
              </span>
            </div>
          </div>

          <DataTable
            data={data.staleQuotations}
            columns={staleQoColumns}
            getRowId={(r) => r.id}
            minWidthClass="min-w-[760px]"
            maxHeightClass="max-h-[65vh]"
            stickyHeader
            pageSize={25}
            emptyIcon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            emptyTitle="Tidak ada Quotation Expired saat ini"
            emptyDescription="Semua penawaran yang dikirim masih dalam masa berlaku."
          />
        </div>
      )}

      {/* ================= TAB 4: QUOTATION LOST (>30 HARI) ================= */}
      {activeTab === 'qo-lost' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Quotation Lost ({data.lostQuotations.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Quotation berstatus Sent yang berumur &gt;30 hari sejak tanggal
                terbit (atau sejak terakhir dibuka kembali) tanpa Sales Order.
              </p>
            </div>
            <div className="text-right tabular-nums">
              <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                Total Nilai Lost
              </span>
              <span className="text-base font-bold text-rose-700">
                {fmtRp(data.alerts.lostQuotationTotal)}
              </span>
            </div>
          </div>

          <DataTable
            data={data.lostQuotations}
            columns={lostQoColumns}
            getRowId={(r) => r.id}
            minWidthClass="min-w-[760px]"
            maxHeightClass="max-h-[65vh]"
            stickyHeader
            pageSize={25}
            emptyIcon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            emptyTitle="Tidak ada Quotation Lost saat ini"
            emptyDescription="Belum ada penawaran terkirim yang melewati ambang 30 hari."
          />
        </div>
      )}

      {/* ================= TAB 4: PIUTANG & AGING ================= */}
      {activeTab === 'piutang' && (
        <div className="space-y-5">
          {/* Visual Ringkas Aging Piutang: 1 Stacked Bar Horizontal */}
          <AgingStackedBar aging={data.agingTotals} />

          {/* AGING PIUTANG PER CUSTOMER */}
          <div className="space-y-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Rincian Aging Piutang per Customer
              </h2>
              <p className="text-xs text-slate-500">
                Hanya menghitung invoice aktif yang masih memiliki sisa tagihan.
              </p>
            </div>

            <DataTable
              data={data.agingByCustomer}
              columns={agingColumns}
              getRowId={(r) => r.customer_id}
              minWidthClass="min-w-[800px]"
              maxHeightClass="max-h-[52vh]"
              stickyHeader
              pageSize={25}
              emptyIcon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              emptyTitle="Tidak ada piutang berjalan"
              emptyDescription="Seluruh tagihan pelanggan sudah lunas."
              footer={
                data.agingByCustomer.length > 0 ? (
                  <tr className="tabular-nums">
                    <td className="uppercase text-xs text-slate-600">
                      Total Keseluruhan
                    </td>
                    <td className="text-right text-slate-800">
                      {fmtRp(data.agingTotals.not_due)}
                    </td>
                    <td className="text-right text-amber-800">
                      {fmtRp(data.agingTotals.d1_30)}
                    </td>
                    <td className="text-right text-rose-600">
                      {fmtRp(data.agingTotals.d31_60)}
                    </td>
                    <td className="text-right text-rose-800">
                      {fmtRp(data.agingTotals.d60_plus)}
                    </td>
                    <td className="text-right text-slate-900">
                      {fmtRp(data.agingTotals.total)}
                    </td>
                  </tr>
                ) : undefined
              }
            />
          </div>

          {/* INVOICE JATUH TEMPO 7 / 14 HARI KE DEPAN */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Invoice Akan Jatuh Tempo ({upcomingFiltered.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Tagihan yang jatuh tempo dalam {upcomingWindow} hari ke depan
                  untuk persiapan penagihan.
                </p>
              </div>
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setUpcomingWindow(7)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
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
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    upcomingWindow === 14
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  14 Hari ke Depan
                </button>
              </div>
            </div>

            <DataTable
              data={upcomingFiltered}
              columns={upcomingColumns}
              getRowId={(r) => r.id}
              minWidthClass="min-w-[680px]"
              enablePagination={upcomingFiltered.length > 10}
              pageSize={10}
              emptyIcon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              emptyTitle={`Tidak ada invoice jatuh tempo dalam ${upcomingWindow} hari`}
              emptyDescription="Belum ada jadwal jatuh tempo penagihan pada rentang ini."
            />
          </div>
        </div>
      )}
    </div>
  );
}
