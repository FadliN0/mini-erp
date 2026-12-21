'use client';

import React, { memo, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import { fmtDateID, fmtRp } from '@/lib/format';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import { StatusBadge } from '@/components/ui/status-badges';
import type { LostQuotationRow, StaleQuotationRow } from '../queries';

export const StaleQuotationsTab = memo(function StaleQuotationsTab({
  quotations,
  totalValue,
}: {
  quotations: StaleQuotationRow[];
  totalValue: number;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter(
      (item) =>
        item.quotation_number.toLowerCase().includes(q) ||
        item.customer_name.toLowerCase().includes(q) ||
        item.created_by.toLowerCase().includes(q),
    );
  }, [quotations, search]);

  const columns = useMemo<DataTableColumnDef<StaleQuotationRow>[]>(
    () => [
      {
        accessorKey: 'quotation_number',
        header: 'No. Quotation',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/quotations/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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
              className="font-semibold text-slate-900 hover:text-blue-700 hover:underline truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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
              <div className="text-[11px] text-slate-600 mt-0.5">
                {q.basis === 'valid_until' && q.valid_until
                  ? `Berlaku s/d ${fmtDateID(q.valid_until)}`
                  : 'Tanpa tanggal berlaku (>14 hari)'}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'created_by',
        header: 'Dibuat Oleh (Follow-up)',
        cell: ({ row }) => (
          <span className="font-medium text-slate-800">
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
            aria-label={`Buka quotation ${row.original.quotation_number}`}
            className="inline-flex items-center justify-center gap-1 min-h-[36px] text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span>Buka QO</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Quotation Expired ({quotations.length})
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Penawaran berstatus Sent yang melewati tanggal berlaku (atau lebih dari 14 hari bila tanpa tanggal berlaku), belum disetujui, dan belum masuk tahap Lost.
          </p>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-xs font-semibold text-slate-600 block">
            Total Nilai Menggantung
          </span>
          <span className="text-base font-bold text-amber-800">
            {fmtRp(totalValue)}
          </span>
        </div>
      </div>

      {quotations.length > 0 ? (
        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari No. QO / Customer / Sales..."
          hasActiveFilters={search.trim() !== ''}
          onReset={() => setSearch('')}
        />
      ) : null}

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        minWidthClass="min-w-[760px]"
        maxHeightClass="max-h-[65vh]"
        stickyHeader
        pageSize={25}
        emptyIcon={
          <CheckCircle2
            className="w-5 h-5 text-emerald-600"
            aria-hidden="true"
          />
        }
        emptyTitle={
          search.trim()
            ? 'Tidak ada Quotation Expired yang cocok'
            : 'Tidak ada Quotation Expired saat ini'
        }
        emptyDescription={
          search.trim()
            ? 'Coba kata kunci pencarian lain atau reset filter.'
            : 'Semua penawaran yang dikirim masih dalam masa berlaku.'
        }
      />
    </div>
  );
});

export const LostQuotationsTab = memo(function LostQuotationsTab({
  quotations,
  totalValue,
}: {
  quotations: LostQuotationRow[];
  totalValue: number;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return quotations;
    return quotations.filter(
      (item) =>
        item.quotation_number.toLowerCase().includes(q) ||
        item.customer_name.toLowerCase().includes(q) ||
        item.created_by.toLowerCase().includes(q),
    );
  }, [quotations, search]);

  const columns = useMemo<DataTableColumnDef<LostQuotationRow>[]>(
    () => [
      {
        accessorKey: 'quotation_number',
        header: 'No. Quotation',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/quotations/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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
              className="font-semibold text-slate-900 hover:text-blue-700 hover:underline truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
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
              <div className="text-[11px] text-slate-600 mt-0.5">
                Basis: {q.basis_date ? fmtDateID(q.basis_date) : '-'}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'created_by',
        header: 'Dibuat Oleh (Follow-up)',
        cell: ({ row }) => (
          <span className="font-medium text-slate-800">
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
            aria-label={`Buka quotation ${row.original.quotation_number}`}
            className="inline-flex items-center justify-center gap-1 min-h-[36px] text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span>Buka QO</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Quotation Lost ({quotations.length})
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Penawaran berstatus Sent yang berumur lebih dari 30 hari sejak tanggal terbit (atau sejak dibuka kembali) tanpa Sales Order.
          </p>
        </div>
        <div className="text-right tabular-nums">
          <span className="text-xs font-semibold text-slate-600 block">
            Total Nilai Lost
          </span>
          <span className="text-base font-bold text-rose-700">
            {fmtRp(totalValue)}
          </span>
        </div>
      </div>

      {quotations.length > 0 ? (
        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari No. QO / Customer / Sales..."
          hasActiveFilters={search.trim() !== ''}
          onReset={() => setSearch('')}
        />
      ) : null}

      <DataTable
        data={filtered}
        columns={columns}
        getRowId={(r) => r.id}
        minWidthClass="min-w-[760px]"
        maxHeightClass="max-h-[65vh]"
        stickyHeader
        pageSize={25}
        emptyIcon={
          <CheckCircle2
            className="w-5 h-5 text-emerald-600"
            aria-hidden="true"
          />
        }
        emptyTitle={
          search.trim()
            ? 'Tidak ada Quotation Lost yang cocok'
            : 'Tidak ada Quotation Lost saat ini'
        }
        emptyDescription={
          search.trim()
            ? 'Coba kata kunci pencarian lain atau reset filter.'
            : 'Belum ada penawaran terkirim yang melewati ambang 30 hari.'
        }
      />
    </div>
  );
});
