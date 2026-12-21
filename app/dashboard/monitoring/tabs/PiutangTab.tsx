'use client';

import React, { memo, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { fmtDateID, fmtRp } from '@/lib/format';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import { StatusBadge } from '@/components/ui/status-badges';
import type {
  AgingCustomerRow,
  MonitoringData,
  UpcomingInvoiceRow,
} from '../queries';

const AgingStackedBar = dynamic(
  () => import('@/components/DashboardCharts').then((m) => m.AgingStackedBar),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="h-4 w-48 rounded skeleton-block" />
        <div className="h-12 w-full rounded-lg skeleton-block" />
      </div>
    ),
  },
);

interface PiutangTabProps {
  agingTotals: MonitoringData['agingTotals'];
  agingByCustomer: AgingCustomerRow[];
  upcomingInvoices14d: UpcomingInvoiceRow[];
}

export const PiutangTab = memo(function PiutangTab({
  agingTotals,
  agingByCustomer,
  upcomingInvoices14d,
}: PiutangTabProps) {
  const [customerSearch, setCustomerSearch] = useState('');
  const [upcomingWindow, setUpcomingWindow] = useState<7 | 14>(7);

  const filteredAging = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return agingByCustomer;
    return agingByCustomer.filter((row) =>
      row.customer_name.toLowerCase().includes(q),
    );
  }, [agingByCustomer, customerSearch]);

  const upcomingFiltered = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return upcomingInvoices14d.filter((inv) => {
      if (inv.days_until_due > upcomingWindow) return false;
      if (
        q &&
        !inv.customer_name.toLowerCase().includes(q) &&
        !inv.invoice_number.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [upcomingInvoices14d, upcomingWindow, customerSearch]);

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
              className="font-semibold text-slate-900 hover:text-blue-700 hover:underline truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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
          <span className="text-slate-700 whitespace-nowrap">
            {row.original.not_due > 0 ? fmtRp(row.original.not_due) : '-'}
          </span>
        ),
      },
      {
        accessorKey: 'd1_30',
        header: 'Telat 1-30 Hari',
        meta: {
          align: 'right',
          numeric: true,
          headerClassName: 'text-amber-800',
        },
        cell: ({ row }) => (
          <span className="font-semibold text-amber-800 whitespace-nowrap">
            {row.original.d1_30 > 0 ? fmtRp(row.original.d1_30) : '-'}
          </span>
        ),
      },
      {
        accessorKey: 'd31_60',
        header: 'Telat 31-60 Hari',
        meta: {
          align: 'right',
          numeric: true,
          headerClassName: 'text-rose-700',
        },
        cell: ({ row }) => (
          <span className="font-semibold text-rose-700 whitespace-nowrap">
            {row.original.d31_60 > 0 ? fmtRp(row.original.d31_60) : '-'}
          </span>
        ),
      },
      {
        accessorKey: 'd60_plus',
        header: 'Telat >60 Hari',
        meta: {
          align: 'right',
          numeric: true,
          headerClassName: 'text-rose-800',
        },
        cell: ({ row }) => (
          <span className="font-bold text-rose-800 whitespace-nowrap">
            {row.original.d60_plus > 0 ? fmtRp(row.original.d60_plus) : '-'}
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

  const upcomingColumns = useMemo<DataTableColumnDef<UpcomingInvoiceRow>[]>(
    () => [
      {
        accessorKey: 'invoice_number',
        header: 'No. Invoice',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/invoices/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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
              className="font-semibold text-slate-900 hover:text-blue-700 hover:underline truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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

  return (
    <div className="space-y-5">
      <AgingStackedBar aging={agingTotals} />

      <FilterBar
        searchValue={customerSearch}
        onSearchChange={setCustomerSearch}
        searchPlaceholder="Cari customer atau No. Invoice..."
        hasActiveFilters={customerSearch.trim() !== ''}
        onReset={() => setCustomerSearch('')}
      />

      {/* AGING PIUTANG PER CUSTOMER */}
      <div className="space-y-2.5">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Rincian Aging Piutang per Customer
          </h2>
          <p className="text-xs text-slate-600">
            Hanya menghitung invoice aktif yang masih memiliki sisa tagihan.
          </p>
        </div>

        <DataTable
          data={filteredAging}
          columns={agingColumns}
          getRowId={(r) => r.customer_id}
          minWidthClass="min-w-[800px]"
          maxHeightClass="max-h-[52vh]"
          stickyHeader
          pageSize={25}
          emptyIcon={
            <CheckCircle2
              className="w-5 h-5 text-emerald-600"
              aria-hidden="true"
            />
          }
          emptyTitle={
            customerSearch.trim()
              ? 'Customer tidak ditemukan pada daftar piutang'
              : 'Tidak ada piutang berjalan'
          }
          emptyDescription={
            customerSearch.trim()
              ? 'Coba kata kunci pencarian lain atau reset filter.'
              : 'Seluruh tagihan pelanggan sudah lunas.'
          }
          footer={
            filteredAging.length > 0 && !customerSearch.trim() ? (
              <tr className="tabular-nums">
                <td className="text-xs font-bold text-slate-700">
                  Total Keseluruhan
                </td>
                <td className="text-right text-slate-800">
                  {fmtRp(agingTotals.not_due)}
                </td>
                <td className="text-right text-amber-800">
                  {fmtRp(agingTotals.d1_30)}
                </td>
                <td className="text-right text-rose-700">
                  {fmtRp(agingTotals.d31_60)}
                </td>
                <td className="text-right text-rose-800">
                  {fmtRp(agingTotals.d60_plus)}
                </td>
                <td className="text-right text-slate-900">
                  {fmtRp(agingTotals.total)}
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
            <p className="text-xs text-slate-600">
              Tagihan yang jatuh tempo dalam {upcomingWindow} hari ke depan untuk persiapan penagihan.
            </p>
          </div>
          <div
            role="group"
            aria-label="Rentang jatuh tempo"
            className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200"
          >
            <button
              type="button"
              aria-pressed={upcomingWindow === 7}
              onClick={() => setUpcomingWindow(7)}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                upcomingWindow === 7
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              7 Hari ke Depan
            </button>
            <button
              type="button"
              aria-pressed={upcomingWindow === 14}
              onClick={() => setUpcomingWindow(14)}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
          emptyIcon={
            <CheckCircle2
              className="w-5 h-5 text-emerald-600"
              aria-hidden="true"
            />
          }
          emptyTitle={`Tidak ada invoice jatuh tempo dalam ${upcomingWindow} hari`}
          emptyDescription="Belum ada jadwal jatuh tempo penagihan pada rentang ini."
        />
      </div>
    </div>
  );
});
