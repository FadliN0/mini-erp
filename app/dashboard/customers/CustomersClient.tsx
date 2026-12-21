'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, Pencil, Plus, Power, Users } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/status-badges';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import { useToast } from '@/components/ui/Alert';
import { getErrorMessage } from '@/lib/errors';
import { usePersistentFilters } from '@/lib/use-persistent-filters';
import { toggleCustomerActiveAction } from './actions';
import CustomerFormModal, {
  type CustomerEditable,
} from './CustomerFormModal';

interface Props {
  initialCustomers: CustomerEditable[];
  totalCount: number;
  activeCount: number;
  pageIndex: number;
  pageSize: number;
  userRole?: string | null;
}

const CUSTOMER_FILTER_DEFAULTS = {
  q: '',
  status: 'all',
  page: '1',
  pageSize: '25',
};

export default function CustomersClient({
  initialCustomers,
  totalCount,
  activeCount,
  pageIndex,
  pageSize,
  userRole = null,
}: Props) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const router = useRouter();
  const toast = useToast();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editingCustomer, setEditingCustomer] =
    useState<CustomerEditable | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:customers', CUSTOMER_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const openModal = useCallback(
    (mode: 'add' | 'edit', customer: CustomerEditable | null = null) => {
      if (!canMutate) return;
      setModalMode(mode);
      setEditingCustomer(customer);
      setIsModalOpen(true);
    },
    [canMutate],
  );

  const handleToggleActive = useCallback(
    async (customer: CustomerEditable) => {
      const nextActive = !customer.is_active;
      const label = nextActive ? 'mengaktifkan' : 'menonaktifkan';
      if (
        !window.confirm(
          `Yakin ingin ${label} pelanggan "${customer.company_name}"?${
            !nextActive
              ? '\nPelanggan nonaktif tidak akan muncul di pilihan form dokumen baru, namun semua dokumen lama tetap utuh.'
              : ''
          }`,
        )
      ) {
        return;
      }

      setTogglingId(customer.id);
      try {
        const res = await toggleCustomerActiveAction(customer.id, nextActive);
        if (!res.success) throw new Error(res.error);
        toast.success(
          `Pelanggan "${customer.company_name}" berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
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

  const columns = useMemo<DataTableColumnDef<CustomerEditable>[]>(
    () => [
      {
        accessorKey: 'company_name',
        header: 'Perusahaan',
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="flex items-center gap-3 min-w-0">
              <CustomerAvatar
                companyName={c.company_name}
                logoPath={c.logo_path}
                size="list"
              />
              <div className="min-w-0">
                <Link
                  href={`/dashboard/customers/${c.id}`}
                  className="font-semibold text-slate-900 hover:text-blue-600 transition-colors text-xs sm:text-sm block truncate"
                >
                  {c.company_name}
                </Link>
                <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {c.tax_id ? (
                    <span className="font-mono text-slate-500">
                      NPWP: {c.tax_id}
                    </span>
                  ) : (
                    <span>{c.email || 'Tanpa email'}</span>
                  )}
                  {c.phone ? ` · ${c.phone}` : ''}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        id: 'pic',
        header: 'PIC Utama',
        enableSorting: false,
        cell: ({ row }) => {
          const addrs = row.original.customer_addresses || [];
          const primary = addrs.find((a) => a.is_default) || addrs[0];
          if (!primary) return <span className="text-xs text-slate-600">-</span>;
          return (
            <div className="text-xs">
              <div className="font-semibold text-slate-800">
                {primary.pic_name}
              </div>
              <div className="text-[11px] text-slate-600 font-mono">
                {primary.pic_phone || '-'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'addresses',
        header: 'Alamat Terdaftar',
        enableSorting: false,
        cell: ({ row }) => {
          const addrs = row.original.customer_addresses || [];
          const primary = addrs.find((a) => a.is_default) || addrs[0];
          const siteCodes = Array.from(
            new Set(
              addrs
                .filter((a) => a.is_active !== false && a.site_code?.trim())
                .map((a) => a.site_code!.trim()),
            ),
          );
          return (
            <div className="max-w-xs space-y-1">
              <p className="text-xs text-slate-600 truncate">
                {primary?.complete_address || 'Belum ada alamat'}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-slate-600">
                  {addrs.length} alamat terdaftar
                </span>
                {siteCodes.map((code) => (
                  <span
                    key={code}
                    className="inline-block font-mono text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.2 rounded"
                  >
                    {code}
                  </span>
                ))}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'requires_invoice_on_do',
        header: 'Ref INV di DO',
        meta: { align: 'center' },
        cell: ({ row }) =>
          row.original.requires_invoice_on_do ? (
            <StatusBadge tone="info">Aktif</StatusBadge>
          ) : (
            <span className="text-xs text-slate-600">-</span>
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
          const c = row.original;
          return (
            <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
              <Link
                href={`/dashboard/customers/${c.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 px-2.5 py-1 rounded-md transition-colors"
              >
                <Eye className="w-3 h-3" />
                Detail
              </Link>
              {canMutate && (
                <>
                  <button
                    type="button"
                    onClick={() => openModal('edit', c)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={togglingId === c.id}
                    onClick={() => handleToggleActive(c)}
                    title={
                      c.is_active
                        ? 'Nonaktifkan Pelanggan'
                        : 'Aktifkan Pelanggan'
                    }
                    aria-label={
                      c.is_active
                        ? `Nonaktifkan ${c.company_name}`
                        : `Aktifkan ${c.company_name}`
                    }
                    className={`p-1.5 rounded-md transition-colors disabled:opacity-50 ${
                      c.is_active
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
    [canMutate, handleToggleActive, openModal, togglingId],
  );

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Master Pelanggan' },
        ]}
        title="Master Pelanggan"
        subtitle={`Daftar klien B2B dan multi-alamat pengiriman (${activeCount} aktif · ${totalCount} cocok dengan filter).`}
        actions={
          canMutate && (
            <button
              type="button"
              onClick={() => openModal('add')}
              className="btn-primary text-xs"
            >
              <Plus className="w-4 h-4" />
              Tambah Pelanggan
            </button>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari Nama Perusahaan, NPWP, Email, Telepon, atau PIC..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      >
        <select
          aria-label="Filter status pelanggan"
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
        data={initialCustomers}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        rowClassName={(c) => (!c.is_active ? 'bg-slate-50/70 opacity-75' : '')}
        minWidthClass="min-w-[880px]"
        emptyIcon={<Users className="w-5 h-5" />}
        emptyTitle="Tidak ada pelanggan"
        emptyDescription="Data pelanggan tidak ditemukan atau belum ada klien terdaftar."
      />

      <CustomerFormModal
        isOpen={canMutate && isModalOpen}
        mode={modalMode}
        customer={editingCustomer}
        onClose={() => setIsModalOpen(false)}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}
