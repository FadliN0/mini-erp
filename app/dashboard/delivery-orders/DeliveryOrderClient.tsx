'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, Loader2, Plus, Search, Truck } from 'lucide-react';
import type { Tables } from '@/lib/database.types';
import { fmtDateID } from '@/lib/format';
import { DeliveryStatusBadge, StatusBadge } from '@/components/ui/status-badges';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import Modal from '@/components/ui/Modal';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/Alert';
import { usePersistentFilters } from '@/lib/use-persistent-filters';
import {
  fetchDeliverableSalesOrdersAction,
  type DeliverableSalesOrderOption,
} from './actions';

type DeliveryOrderListRow = Tables<'delivery_orders'> & {
  customer_addresses: Pick<
    Tables<'customer_addresses'>,
    'site_code' | 'site_name' | 'complete_address'
  > | null;
  sales_orders:
    | (Pick<Tables<'sales_orders'>, 'so_number' | 'customer_id'> & {
        customer_addresses?: Pick<
          Tables<'customer_addresses'>,
          'site_code' | 'site_name' | 'complete_address'
        > | null;
        customers: Pick<Tables<'customers'>, 'company_name'> | null;
        sales_order_items: Pick<Tables<'sales_order_items'>, 'id' | 'qty'>[];
      })
    | null;
  delivery_order_items: Pick<
    Tables<'delivery_order_items'>,
    'qty_delivered' | 'so_item_id'
  >[];
  calculatedStatus: 'Partial' | 'Completed';
};

const DO_FILTER_DEFAULTS = {
  q: '',
  customer: '',
  page: '1',
  pageSize: '25',
};

export default function DeliveryOrderListClient({
  initialOrders,
  totalCount,
  pageIndex,
  pageSize,
  customerOptions,
  userRole = null,
}: {
  initialOrders: DeliveryOrderListRow[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  customerOptions: { id: string; name: string }[];
  userRole?: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const canMutate = userRole === 'admin' || userRole === 'superadmin';

  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:delivery-orders', DO_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  // Modal Pemilih SO dengan Sisa Kirim > 0 (Pintu "Buat DO")
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [loadingSOs, setLoadingSOs] = useState(false);
  const [deliverableSOs, setDeliverableSOs] = useState<
    DeliverableSalesOrderOption[]
  >([]);
  const [pickerSearch, setPickerSearch] = useState('');

  const handleOpenPicker = async () => {
    if (!canMutate) return;
    setIsPickerOpen(true);
    setPickerSearch('');
    setLoadingSOs(true);
    const res = await fetchDeliverableSalesOrdersAction();
    setLoadingSOs(false);
    if (!res.success) {
      toast.error(`Gagal memuat daftar SO: ${res.error}`, 'Error');
      return;
    }
    setDeliverableSOs(res.data);
  };

  const filteredDeliverableSOs = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return deliverableSOs;
    return deliverableSOs.filter(
      (s) =>
        s.so_number.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        s.po_number.toLowerCase().includes(q),
    );
  }, [deliverableSOs, pickerSearch]);

  const columns = useMemo<DataTableColumnDef<DeliveryOrderListRow>[]>(
    () => [
      {
        accessorKey: 'do_number',
        header: 'No. Surat Jalan',
        cell: ({ row }) => (
          <Link
            href={`/dashboard/delivery-orders/${row.original.id}`}
            className="font-mono text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
          >
            {row.original.do_number}
          </Link>
        ),
      },
      {
        id: 'so_number',
        header: 'Ref. Sales Order',
        accessorFn: (r) => r.sales_orders?.so_number ?? '',
        cell: ({ row }) =>
          row.original.so_id ? (
            <Link
              href={`/dashboard/sales-orders/${row.original.so_id}`}
              className="inline-block bg-slate-100 hover:bg-blue-50 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-mono font-semibold text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap"
            >
              {row.original.sales_orders?.so_number || '-'}
            </Link>
          ) : (
            <span className="text-xs text-slate-400">-</span>
          ),
      },
      {
        accessorKey: 'delivery_date',
        header: 'Tanggal Kirim',
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="text-xs text-slate-700 whitespace-nowrap">
            {fmtDateID(row.original.delivery_date || row.original.created_at || '')}
          </span>
        ),
      },
      {
        id: 'customer',
        header: 'Pelanggan (Ship To)',
        accessorFn: (r) => r.sales_orders?.customers?.company_name ?? '',
        cell: ({ row }) => (
          <span className="font-semibold text-slate-800 text-xs sm:text-sm">
            {row.original.sales_orders?.customers?.company_name || (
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
          const addr = row.original.customer_addresses?.site_code?.trim()
            ? row.original.customer_addresses
            : row.original.sales_orders?.customer_addresses;
          const code = addr?.site_code?.trim();
          if (!code) {
            return <span className="text-xs text-slate-400">—</span>;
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
        accessorKey: 'calculatedStatus',
        header: 'Status Pengiriman SO',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <DeliveryStatusBadge status={row.original.calculatedStatus} />
        ),
      },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => (
          <Link
            href={`/dashboard/delivery-orders/${row.original.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Buka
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
          { label: 'Delivery Order (DO)' },
        ]}
        title="Surat Jalan (Delivery Order)"
        subtitle="Pantau status pengiriman fisik suku cadang ke lokasi pelanggan."
        actions={
          canMutate && (
            <button
              type="button"
              onClick={handleOpenPicker}
              className="btn-primary text-xs"
            >
              <Plus className="w-4 h-4" />
              Buat DO
            </button>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari berdasarkan No. DO, No. SO, atau Nama Klien..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      >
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
        data={initialOrders}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        minWidthClass="min-w-[820px]"
        emptyIcon={<Truck className="w-5 h-5" />}
        emptyTitle="Tidak ada Surat Jalan"
        emptyDescription="Belum ada Surat Jalan yang cocok dengan filter aktif."
      />

      {/* MODAL PEMILIH SALES ORDER DENGAN SISA KIRIM > 0 */}
      <Modal
        isOpen={isPickerOpen && canMutate}
        onClose={() => setIsPickerOpen(false)}
        title="Pilih Sales Order untuk Surat Jalan"
        maxWidthClass="md:max-w-2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Hanya menampilkan Sales Order aktif yang masih memiliki sisa kirim
            (backorder) lebih dari 0.
          </p>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Cari No. SO, Customer, atau No. PO..."
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              className="input-modern pl-9 py-2 text-xs"
            />
          </div>

          {loadingSOs ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Memuat daftar Sales Order siap kirim...
            </div>
          ) : filteredDeliverableSOs.length === 0 ? (
            <EmptyState
              compact
              icon={<Truck className="w-5 h-5" />}
              title="Tidak ada SO dengan sisa kirim"
              description="Semua Sales Order aktif telah terkirim penuh atau tidak cocok dengan pencarian."
            />
          ) : (
            <div className="max-h-[55vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {filteredDeliverableSOs.map((so) => (
                <button
                  key={so.so_id}
                  type="button"
                  onClick={() => {
                    setIsPickerOpen(false);
                    router.push(
                      `/dashboard/delivery-orders/create?so_id=${so.so_id}`,
                    );
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-blue-50/50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700">
                        {so.so_number}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        PO: {so.po_number || '-'}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-800 truncate mt-0.5">
                      {so.customer_name}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {so.so_date ? fmtDateID(so.so_date) : '-'} ·{' '}
                      {so.remaining_items_count} baris masih tersisa
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <StatusBadge tone="warning" className="tabular-nums">
                      Sisa {so.remaining_qty_total} / {so.ordered_qty_total}
                    </StatusBadge>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
