'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Eye, Plus, ShoppingCart } from 'lucide-react';
import { fmtDateID, fmtRp } from '@/lib/format';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { usePersistentFilters } from '@/lib/use-persistent-filters';

export type PurchaseListRow = {
  id: string;
  vendor_id: string;
  vendor_name: string;
  so_id: string | null;
  so_number: string | null;
  customer_name: string | null;
  purchase_date: string;
  vendor_invoice_no: string | null;
  subtotal: number;
  ppn_rate: number;
  ppn_amount: number;
  grand_total: number;
  recorded_by: string | null;
};

type PurchaseClientProps = {
  initialPurchases: PurchaseListRow[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  vendors: { id: string; name: string }[];
  userRole?: string | null;
};

const PURCHASE_FILTER_DEFAULTS = {
  q: '',
  vendor: 'all',
  page: '1',
  pageSize: '25',
};

export default function PurchaseClient({
  initialPurchases,
  totalCount,
  pageIndex,
  pageSize,
  vendors,
  userRole = null,
}: PurchaseClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:purchases', PURCHASE_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const pageTotal = initialPurchases.reduce((sum, p) => sum + p.grand_total, 0);

  const columns = useMemo<DataTableColumnDef<PurchaseListRow>[]>(
    () => [
      {
        accessorKey: 'purchase_date',
        header: 'Tanggal',
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
            {fmtDateID(row.original.purchase_date)}
          </span>
        ),
      },
      {
        accessorKey: 'vendor_name',
        header: 'Vendor',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/vendors/${row.original.vendor_id}`}
            className="font-semibold text-slate-900 hover:text-blue-600 transition-colors text-xs sm:text-sm"
          >
            {row.original.vendor_name}
          </Link>
        ),
      },
      {
        accessorKey: 'vendor_invoice_no',
        header: 'No. Invoice Vendor',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-700">
            {row.original.vendor_invoice_no || '—'}
          </span>
        ),
      },
      {
        id: 'so_info',
        header: 'No. SO & Customer',
        accessorFn: (r) => r.so_number ?? '',
        cell: ({ row }) => {
          const p = row.original;
          if (!p.so_id || !p.so_number) {
            return <span className="text-xs text-slate-400">-</span>;
          }
          return (
            <Link
              href={`/dashboard/sales-orders/${p.so_id}`}
              className="group inline-block"
            >
              <div className="font-mono text-xs font-semibold text-blue-700 group-hover:underline">
                {p.so_number}
              </div>
              {p.customer_name && (
                <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                  {p.customer_name}
                </div>
              )}
            </Link>
          );
        },
      },
      {
        accessorKey: 'ppn_amount',
        header: 'PPN',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const p = row.original;
          if (p.ppn_amount <= 0) {
            return <span className="text-xs text-slate-400">—</span>;
          }
          return (
            <div className="whitespace-nowrap">
              <div className="text-xs font-semibold text-amber-700">
                {fmtRp(p.ppn_amount)}
              </div>
              <div className="text-[10px] text-slate-400">
                PPN {p.ppn_rate}%
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'grand_total',
        header: 'Total',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.grand_total)}
          </span>
        ),
      },
      {
        accessorKey: 'recorded_by',
        header: 'Dicatat Oleh',
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">
            {row.original.recorded_by || '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <Link
            href={`/dashboard/purchases/${row.original.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Detail
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Pembelian' },
        ]}
        title="Transaksi Pembelian"
        subtitle={`Register pembelian barang dari vendor (${totalCount} transaksi · Total halaman ini ${fmtRp(pageTotal)}).`}
        actions={
          canMutate && (
            <Link
              href="/dashboard/purchases/tambah"
              className="btn-primary text-xs"
            >
              <Plus className="w-4 h-4" />
              Catat Pembelian
            </Link>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari vendor, no. invoice vendor, No. SO, customer, atau pencatat..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      >
        <select
          aria-label="Filter vendor"
          value={filters.vendor}
          onChange={(e) => setFilter('vendor', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 max-w-[220px]"
        >
          <option value="all">Semua Vendor</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </FilterBar>

      <DataTable
        data={initialPurchases}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        minWidthClass="min-w-[900px]"
        emptyIcon={<ShoppingCart className="w-5 h-5" />}
        emptyTitle="Transaksi pembelian tidak ditemukan"
        emptyDescription="Belum ada transaksi pembelian yang cocok dengan filter aktif."
      />
    </div>
  );
}
