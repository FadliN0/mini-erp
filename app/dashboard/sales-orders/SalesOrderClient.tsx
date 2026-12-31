'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { Eye, ShoppingBag, Trash2 } from 'lucide-react';
import { deleteSalesOrderAction } from './actions';
import { useToast } from '@/components/ui/Alert';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/status-badges';
import { getErrorMessage } from '@/lib/errors';
import type { Tables } from '@/lib/database.types';
import { fmtDateID, fmtRp } from '@/lib/format';
import { isSoNotBilled } from '@/lib/sales-order-billing';
import { usePersistentFilters } from '@/lib/use-persistent-filters';

type SalesOrderListRow = Tables<'sales_orders'> & {
  customers: Pick<Tables<'customers'>, 'company_name'> | null;
  customer_addresses: Pick<
    Tables<'customer_addresses'>,
    'site_code' | 'site_name' | 'complete_address'
  > | null;
  delivery_orders: Pick<Tables<'delivery_orders'>, 'id'>[];
  invoices: Pick<Tables<'invoices'>, 'id' | 'status' | 'canceled_at'>[];
  purchases?: Pick<Tables<'purchases'>, 'id'>[];
  hasInvoice: boolean;
  hasPurchase: boolean;
};

const SO_FILTER_DEFAULTS = {
  q: '',
  kirim: '',
  tagih: '',
  beli: '',
  customer: '',
  page: '1',
  pageSize: '25',
};

function SoDeliveryBadge({
  status,
  doCount,
}: {
  status: string | null;
  doCount: number;
}) {
  const s = (status || '').toLowerCase();
  if (s === 'cancelled' || s === 'canceled') {
    return <StatusBadge tone="danger" dot>Batal</StatusBadge>;
  }
  if (s === 'completed') {
    return <StatusBadge tone="success" dot>Terkirim</StatusBadge>;
  }
  if (doCount > 0 || s === 'partial') {
    return <StatusBadge tone="info" dot>Dalam Kirim</StatusBadge>;
  }
  return <StatusBadge tone="neutral" dot>Belum Kirim</StatusBadge>;
}

function SoPurchaseBadge({
  status,
  hasPurchase,
}: {
  status: string | null;
  hasPurchase: boolean;
}) {
  const s = (status || '').toLowerCase();
  if (s === 'cancelled' || s === 'canceled') {
    return <span className="text-xs text-slate-600">-</span>;
  }
  if (hasPurchase) {
    return <StatusBadge tone="success" dot>Sudah Beli</StatusBadge>;
  }
  if (s === 'completed') {
    return <StatusBadge tone="neutral" dot>Tanpa Catatan</StatusBadge>;
  }
  return <StatusBadge tone="warning" dot>Belum Beli</StatusBadge>;
}

function SoBillingBadge({
  status,
  hasInvoice,
  isDeliveryOnly,
  grandTotal,
}: {
  status: string | null;
  hasInvoice: boolean;
  isDeliveryOnly?: boolean | null;
  grandTotal?: number | null;
}) {
  const s = (status || '').toLowerCase();
  if (s === 'cancelled' || s === 'canceled') {
    return <span className="text-xs text-slate-600">-</span>;
  }
  if (isSoNotBilled({ is_delivery_only: isDeliveryOnly, grand_total: grandTotal, status }, hasInvoice)) {
    return <StatusBadge tone="neutral" dot>Tidak Ditagih</StatusBadge>;
  }
  if (hasInvoice) {
    return <StatusBadge tone="success" dot>Sudah Ditagih</StatusBadge>;
  }
  return <StatusBadge tone="warning" dot>Belum Ditagih</StatusBadge>;
}

export default function SalesOrderClient({
  salesOrders,
  totalCount,
  pageIndex,
  pageSize,
  customerOptions,
  userRole = null,
}: {
  salesOrders: SalesOrderListRow[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  customerOptions: { id: string; name: string }[];
  userRole?: string | null;
}) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:sales-orders', SO_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const [isPending, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const toast = useToast();

  const handleDelete = useCallback(
    (id: string, soNumber: string) => {
      const isConfirm = window.confirm(
        `PERINGATAN: Yakin ingin menghapus dokumen Sales Order ${soNumber} secara permanen?\nSemua rincian barang di dalamnya akan ikut terhapus.`,
      );
      if (!isConfirm) return;

      setDeletingId(id);
      startTransition(async () => {
        try {
          const res = await deleteSalesOrderAction(id);
          if (res && !res.success) {
            toast.error(res.error, 'Tidak Dapat Dihapus');
            return;
          }
          toast.success(`Sales Order ${soNumber} berhasil dihapus.`, 'Sukses');
        } catch (err) {
          toast.error(`Gagal menghapus: ${getErrorMessage(err)}`, 'Error');
        } finally {
          setDeletingId(null);
        }
      });
    },
    [toast],
  );

  const columns = useMemo<DataTableColumnDef<SalesOrderListRow>[]>(
    () => [
      {
        accessorKey: 'so_number',
        header: 'No. Sales Order',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <Link
              href={`/dashboard/sales-orders/${row.original.id}`}
              className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap block"
            >
              {row.original.so_number}
            </Link>
            {(row.original.is_delivery_only || row.original.short_closed_at) && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {row.original.is_delivery_only && (
                  <span className="inline-block text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.2 rounded">
                    Delivery-Only
                  </span>
                )}
                {row.original.short_closed_at && (
                  <span
                    title={
                      row.original.short_close_reason ||
                      `Short-Closed (${Number(row.original.short_closed_qty ?? 0)} ditutup)`
                    }
                    className="inline-block text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded"
                  >
                    Short-Closed
                  </span>
                )}
              </div>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'po_number',
        header: 'No. PO (Klien)',
        cell: ({ row }) => (
          <span className="inline-block bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-mono font-semibold text-slate-700 whitespace-nowrap">
            {row.original.po_number || '-'}
          </span>
        ),
      },
      {
        accessorKey: 'created_at',
        header: 'Tanggal Masuk',
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="text-xs text-slate-600 whitespace-nowrap">
            {row.original.created_at ? fmtDateID(row.original.created_at) : '-'}
          </span>
        ),
      },
      {
        id: 'customer',
        header: 'Pelanggan (B2B)',
        accessorFn: (row) => row.customers?.company_name ?? '',
        cell: ({ row }) => (
          <span className="font-semibold text-slate-800 text-xs sm:text-sm">
            {row.original.customers?.company_name || (
              <span className="text-rose-500 italic font-normal">
                Klien Terhapus
              </span>
            )}
          </span>
        ),
      },
      {
        id: 'site',
        header: 'Site',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const addr = row.original.customer_addresses;
          const code = addr?.site_code?.trim();
          if (!code) {
            return <span className="text-xs text-slate-600">-</span>;
          }
          return (
            <span
              title={addr?.site_name?.trim() || addr?.complete_address || code}
              className="inline-block font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded whitespace-nowrap"
            >
              {code}
            </span>
          );
        },
      },
      {
        accessorKey: 'grand_total',
        header: 'Nilai Pesanan',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.grand_total || 0)}
          </span>
        ),
      },
      {
        id: 'pembelian',
        header: 'Pembelian',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <SoPurchaseBadge
            status={row.original.status}
            hasPurchase={row.original.hasPurchase}
          />
        ),
      },
      {
        id: 'pengiriman',
        header: 'Pengiriman',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <SoDeliveryBadge
            status={row.original.status}
            doCount={(row.original.delivery_orders || []).length}
          />
        ),
      },
      {
        id: 'penagihan',
        header: 'Penagihan',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <SoBillingBadge
            status={row.original.status}
            hasInvoice={row.original.hasInvoice}
            isDeliveryOnly={row.original.is_delivery_only}
            grandTotal={row.original.grand_total}
          />
        ),
      },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const so = row.original;
          return (
            <div className="inline-flex items-center justify-center gap-1.5">
              <Link
                href={`/dashboard/sales-orders/${so.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                {canMutate ? 'Proses' : 'Buka'}
              </Link>
              {canMutate && (
                <button
                  type="button"
                  onClick={() => handleDelete(so.id, so.so_number)}
                  disabled={isPending && deletingId === so.id}
                  className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-md transition-colors disabled:opacity-50"
                  title="Hapus Dokumen"
                  aria-label={`Hapus Sales Order ${so.so_number}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [canMutate, deletingId, handleDelete, isPending],
  );

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Sales Order (SO)' },
        ]}
        title="Sales Order (SO)"
        subtitle="Pantau pesanan resmi yang masuk beserta status pengiriman dan penagihannya."
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari No. SO, No. PO Klien, atau Perusahaan..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      >
        <select
          aria-label="Filter Status Pembelian"
          value={filters.beli}
          onChange={(e) => setFilter('beli', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="">Pembelian: Semua</option>
          <option value="belum">Belum Dibeli ke Vendor</option>
          <option value="sudah">Sudah Ada Pembelian</option>
        </select>

        <select
          aria-label="Filter Status Pengiriman"
          value={filters.kirim}
          onChange={(e) => setFilter('kirim', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="">Pengiriman: Semua</option>
          <option value="belum">Belum Dikirim</option>
          <option value="proses">Dalam Pengiriman</option>
          <option value="selesai">Selesai Dikirim</option>
        </select>

        <select
          aria-label="Filter Status Penagihan"
          value={filters.tagih}
          onChange={(e) => setFilter('tagih', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="">Penagihan: Semua</option>
          <option value="belum">Belum Ditagih</option>
          <option value="sudah">Sudah Ditagih</option>
          <option value="tidak_ditagih">Tidak Ditagih</option>
        </select>

        <select
          aria-label="Filter Nama Perusahaan"
          value={filters.customer}
          onChange={(e) => setFilter('customer', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 max-w-[220px]"
        >
          <option value="">Semua Perusahaan</option>
          {customerOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </FilterBar>

      <DataTable
        data={salesOrders}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        minWidthClass="min-w-[1060px]"
        emptyIcon={<ShoppingBag className="w-5 h-5" />}
        emptyTitle="Tidak ada Sales Order"
        emptyDescription="Belum ada pesanan yang cocok dengan filter aktif."
      />
    </div>
  );
}
