'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, Eye, Pencil, Plus, Power } from 'lucide-react';
import type { Tables } from '@/lib/database.types';
import { useToast } from '@/components/ui/Alert';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/status-badges';
import { toggleVendorActiveAction } from './actions';
import { getErrorMessage } from '@/lib/errors';
import { usePersistentFilters } from '@/lib/use-persistent-filters';

type VendorClientProps = {
  initialVendors: Tables<'vendors'>[];
  totalCount: number;
  activeCount: number;
  pageIndex: number;
  pageSize: number;
  userRole?: string | null;
};

const VENDOR_FILTER_DEFAULTS = {
  q: '',
  status: 'all',
  page: '1',
  pageSize: '25',
};

export default function VendorClient({
  initialVendors,
  totalCount,
  activeCount,
  pageIndex,
  pageSize,
  userRole = null,
}: VendorClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const router = useRouter();
  const toast = useToast();
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:vendors', VENDOR_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const handleToggleActive = useCallback(
    async (vendor: Tables<'vendors'>) => {
      const nextActive = !vendor.is_active;
      const label = nextActive ? 'mengaktifkan' : 'menonaktifkan';
      if (
        !confirm(
          `Yakin ingin ${label} vendor "${vendor.name}"?${
            !nextActive
              ? '\nVendor nonaktif tidak akan muncul di pilihan form pembelian baru, namun riwayat pembelian lama tetap utuh.'
              : ''
          }`,
        )
      ) {
        return;
      }

      setTogglingId(vendor.id);
      try {
        const res = await toggleVendorActiveAction(vendor.id, nextActive);
        if (!res.success) throw new Error(res.error);
        toast.success(
          `Vendor "${vendor.name}" berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
        );
        router.refresh();
      } catch (err) {
        toast.error(getErrorMessage(err), 'Gagal');
      } finally {
        setTogglingId(null);
      }
    },
    [router, toast],
  );

  const columns = useMemo<DataTableColumnDef<Tables<'vendors'>>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Nama Vendor',
        cell: ({ row }) => {
          const v = row.original;
          return (
            <div>
              <Link
                href={`/dashboard/vendors/${v.id}`}
                className="font-semibold text-slate-900 hover:text-blue-600 transition-colors text-xs sm:text-sm"
              >
                {v.name}
              </Link>
              {v.email && (
                <div className="text-[11px] text-slate-400 mt-0.5">{v.email}</div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'contact_person',
        header: 'Kontak Person',
        cell: ({ row }) => (
          <span className="text-xs text-slate-700">
            {row.original.contact_person || '—'}
          </span>
        ),
      },
      {
        accessorKey: 'phone',
        header: 'Telepon',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600 whitespace-nowrap">
            {row.original.phone || '—'}
          </span>
        ),
      },
      {
        accessorKey: 'payment_terms',
        header: 'Term Pembayaran',
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">
            {row.original.payment_terms || '—'}
          </span>
        ),
      },
      {
        accessorKey: 'is_active',
        header: 'Status',
        meta: { align: 'center' },
        cell: ({ row }) =>
          row.original.is_active ? (
            <StatusBadge tone="success" dot>
              Aktif
            </StatusBadge>
          ) : (
            <StatusBadge tone="neutral" dot>
              Nonaktif
            </StatusBadge>
          ),
      },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const v = row.original;
          return (
            <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
              <Link
                href={`/dashboard/vendors/${v.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 px-2.5 py-1 rounded-md transition-colors"
              >
                <Eye className="w-3 h-3" />
                Detail
              </Link>
              {canMutate && (
                <>
                  <Link
                    href={`/dashboard/vendors/${v.id}/edit`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </Link>
                  <button
                    type="button"
                    disabled={togglingId === v.id}
                    onClick={() => handleToggleActive(v)}
                    title={v.is_active ? 'Nonaktifkan Vendor' : 'Aktifkan Vendor'}
                    className={`p-1.5 rounded-md transition-colors disabled:opacity-50 ${
                      v.is_active
                        ? 'text-amber-600 hover:bg-amber-50'
                        : 'text-emerald-600 hover:bg-emerald-50'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [canMutate, handleToggleActive, togglingId],
  );

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Master Vendor' },
        ]}
        title="Master Vendor"
        subtitle={`Daftar pemasok barang (${activeCount} aktif · ${totalCount} cocok dengan filter).`}
        actions={
          canMutate && (
            <Link href="/dashboard/vendors/tambah" className="btn-primary text-xs">
              <Plus className="w-4 h-4" />
              Tambah Vendor
            </Link>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari nama vendor, kontak, telepon, atau term pembayaran..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      >
        <select
          aria-label="Filter status vendor"
          value={filters.status}
          onChange={(e) => setFilter('status', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif Saja</option>
          <option value="inactive">Nonaktif Saja</option>
        </select>
      </FilterBar>

      <DataTable
        data={initialVendors}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        rowClassName={(v) => (!v.is_active ? 'bg-slate-50/70 opacity-75' : '')}
        minWidthClass="min-w-[820px]"
        emptyIcon={<Building2 className="w-5 h-5" />}
        emptyTitle="Vendor tidak ditemukan"
        emptyDescription="Belum ada data vendor yang cocok dengan filter aktif."
      />
    </div>
  );
}
