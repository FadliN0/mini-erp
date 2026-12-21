'use client';

import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, X } from 'lucide-react';
import { fmtDateID } from '@/lib/format';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import {
  OrderStatusDonutChart,
  getOrderStatusBucket,
  type OrderStatusBucket,
} from '@/components/MonitoringCharts';
import type { MonitoringOrderRow } from '../queries';
import {
  DeliveryBadge,
  InvoiceBadge,
  PaymentBadge,
  PurchaseBadge,
  type OrderAlertFilter,
} from './shared';

const BUCKET_LABELS: Record<OrderStatusBucket, string> = {
  overdue: 'Status: Overdue',
  waiting_do: 'Status: Belum DO',
  waiting_pay: 'Status: Menunggu Bayar',
  in_progress: 'Status: Kirim / Siap Tagih',
  lunas: 'Status: Lunas',
};

interface OrdersTabProps {
  orders: MonitoringOrderRow[];
  orderAlertFilter: OrderAlertFilter;
  onOrderAlertFilterChange: (next: OrderAlertFilter) => void;
  noDoThresholdDays: number;
  onNoDoThresholdChange: (days: number) => void;
}

export const OrdersTab = memo(function OrdersTab({
  orders,
  orderAlertFilter,
  onOrderAlertFilterChange,
  noDoThresholdDays,
  onNoDoThresholdChange,
}: OrdersTabProps) {
  const [orderSearch, setOrderSearch] = useState('');
  const [orderCustomerFilter, setOrderCustomerFilter] = useState('');
  const [statusBucket, setStatusBucket] = useState<OrderStatusBucket | null>(
    null,
  );
  const [expandedSoIds, setExpandedSoIds] = useState<Set<string>>(new Set());
  const expandedRef = useRef(expandedSoIds);
  expandedRef.current = expandedSoIds;

  const toggleExpandSo = useCallback((soId: string) => {
    setExpandedSoIds((prev) => {
      const next = new Set(prev);
      if (next.has(soId)) next.delete(soId);
      else next.add(soId);
      return next;
    });
  }, []);

  const handleSelectBucket = useCallback(
    (bucket: OrderStatusBucket) => {
      const next = statusBucket === bucket ? null : bucket;
      setStatusBucket(next);
      if (next !== null) {
        onOrderAlertFilterChange('all');
      }
    },
    [statusBucket, onOrderAlertFilterChange],
  );

  const handleAlertFilter = useCallback(
    (next: OrderAlertFilter) => {
      setStatusBucket(null);
      onOrderAlertFilterChange(next);
    },
    [onOrderAlertFilterChange],
  );

  const customerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of orders) {
      map.set(o.customer_id, o.customer_name);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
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

      if (statusBucket && getOrderStatusBucket(o) !== statusBucket) {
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
    orders,
    orderSearch,
    orderCustomerFilter,
    orderAlertFilter,
    noDoThresholdDays,
    statusBucket,
  ]);

  const orderColumns = useMemo<DataTableColumnDef<MonitoringOrderRow>[]>(
    () => [
      {
        id: 'expand',
        header: '',
        enableSorting: false,
        meta: {
          align: 'center',
          headerClassName: 'w-12',
          cellClassName: 'w-12',
        },
        cell: ({ row }) => {
          const isExpanded = expandedRef.current.has(row.original.so_id);
          return (
            <button
              type="button"
              onClick={() => toggleExpandSo(row.original.so_id)}
              aria-label={`${
                isExpanded ? 'Tutup' : 'Tampilkan'
              } rincian sisa kirim ${row.original.so_number}`}
              aria-expanded={isExpanded}
              className="min-w-[44px] min-h-[44px] -my-2 inline-flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ChevronRight
                className={`w-4 h-4 transition-transform ${
                  isExpanded ? 'rotate-90 text-blue-600' : ''
                }`}
                aria-hidden="true"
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
                    className="font-mono text-xs font-semibold text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                  >
                    {o.so_number}
                  </Link>
                  {o.is_delivery_only ? (
                    <span className="inline-block text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                      Delivery-Only
                    </span>
                  ) : null}
                </div>
                <div className="font-semibold text-slate-900 text-xs sm:text-sm truncate">
                  {o.customer_name}
                </div>
                <div className="text-[11px] text-slate-600 tabular-nums">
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
                      : 'text-slate-700'
              }`}
            >
              {o.stage_label}
            </span>
          );
        },
      },
    ],
    [noDoThresholdDays, toggleExpandSo],
  );

  const hasOrderFilters =
    orderSearch.trim() !== '' ||
    orderCustomerFilter !== '' ||
    orderAlertFilter !== 'attention' ||
    statusBucket !== null;

  return (
    <div className="space-y-4">
      <OrderStatusDonutChart
        orders={orders}
        activeBucket={statusBucket}
        onSelectBucket={handleSelectBucket}
      />

      <FilterBar
        searchValue={orderSearch}
        onSearchChange={setOrderSearch}
        searchPlaceholder="Cari No. SO / Customer / PO..."
        hasActiveFilters={hasOrderFilters}
        onReset={() => {
          setOrderSearch('');
          setOrderCustomerFilter('');
          setStatusBucket(null);
          onOrderAlertFilterChange('attention');
        }}
        rightSlot={
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 font-medium">
            <span>Ambang belum DO:</span>
            <select
              aria-label="Ambang hari SO belum DO"
              value={noDoThresholdDays}
              onChange={(e) => onNoDoThresholdChange(Number(e.target.value))}
              className="min-h-[40px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <option value={7}>&gt; 7 hari</option>
              <option value={14}>&gt; 14 hari</option>
              <option value={30}>&gt; 30 hari</option>
              <option value={45}>&gt; 45 hari</option>
            </select>
          </label>
        }
      >
        <div
          role="group"
          aria-label="Mode tampilan pesanan"
          className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200"
        >
          <button
            type="button"
            aria-pressed={orderAlertFilter === 'attention' && !statusBucket}
            onClick={() => handleAlertFilter('attention')}
            className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              orderAlertFilter === 'attention' && !statusBucket
                ? 'bg-white text-rose-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Perlu Perhatian
          </button>
          <button
            type="button"
            aria-pressed={orderAlertFilter === 'all' && !statusBucket}
            onClick={() => handleAlertFilter('all')}
            className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              orderAlertFilter === 'all' && !statusBucket
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua SO
          </button>
        </div>

        {orderAlertFilter !== 'attention' && orderAlertFilter !== 'all' ? (
          <button
            type="button"
            onClick={() => handleAlertFilter('attention')}
            aria-label="Hapus filter indikator aktif"
            className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg hover:bg-blue-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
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
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        ) : null}

        {statusBucket ? (
          <button
            type="button"
            onClick={() => setStatusBucket(null)}
            aria-label="Hapus filter status donut"
            className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-lg hover:bg-blue-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span>{BUCKET_LABELS[statusBucket]}</span>
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        ) : null}

        <select
          aria-label="Filter customer"
          value={orderCustomerFilter}
          onChange={(e) => setOrderCustomerFilter(e.target.value)}
          className="min-h-[40px] bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 max-w-[220px]"
        >
          <option value="">Semua Customer</option>
          {customerOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </FilterBar>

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
          <div className="px-4 sm:px-6 py-4 bg-slate-50/90">
            <div className="text-xs font-bold text-slate-700 mb-2">
              Rincian Sisa Kirim (Backorder): {row.so_number}
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label={`Rincian sisa kirim ${row.so_number}`}
              className="bg-white rounded-lg border border-slate-200 overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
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
                      <td className="font-mono font-semibold text-slate-900">
                        {it.part_code}
                      </td>
                      <td className="text-slate-700">{it.part_name}</td>
                      <td className="text-right font-semibold">
                        {it.qty_so} {it.unit}
                      </td>
                      <td className="text-right text-slate-700">
                        {it.qty_bought} {it.unit}
                      </td>
                      <td className="text-right text-emerald-700 font-semibold">
                        {it.qty_delivered} {it.unit}
                      </td>
                      <td className="text-right font-bold">
                        {it.qty_remaining > 0 ? (
                          <span className="text-amber-800">
                            {it.qty_remaining} {it.unit}
                          </span>
                        ) : (
                          <span className="text-emerald-700">0 (Selesai)</span>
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
  );
});
