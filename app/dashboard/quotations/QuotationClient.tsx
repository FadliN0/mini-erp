'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Ban, Eye, FileText, Plus } from 'lucide-react';
import { cancelQuotationAction } from './[id]/actions';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { getErrorMessage } from '@/lib/errors';
import type { Tables } from '@/lib/database.types';
import { fmtDateID, fmtRp } from '@/lib/format';
import {
  QuotationLostBadge,
  QuotationStaleBadge,
  QuotationStatusBadge,
} from '@/components/ui/status-badges';
import { usePersistentFilters } from '@/lib/use-persistent-filters';
import {
  getQuotationLostInfo,
  getQuotationStaleInfo,
} from '@/lib/quotation-status';

type QuotationListRow = Tables<'quotations'> & {
  customers: Pick<Tables<'customers'>, 'company_name'> | null;
  customer_addresses: Pick<
    Tables<'customer_addresses'>,
    'site_code' | 'site_name' | 'complete_address'
  > | null;
};

type QuotationClientProps = {
  initialQuotations: QuotationListRow[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  customerOptions: { id: string; name: string }[];
  expiredCount: number;
  lostCount: number;
  userRole?: string | null;
};

const QO_FILTER_DEFAULTS = {
  q: '',
  customer: '',
  status: 'aktif',
  page: '1',
  pageSize: '25',
};

export default function QuotationClient({
  initialQuotations,
  totalCount,
  pageIndex,
  pageSize,
  customerOptions,
  expiredCount,
  lostCount,
  userRole = null,
}: QuotationClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const canCancel =
    userRole === 'admin' || userRole === 'atasan' || userRole === 'superadmin';
  const router = useRouter();
  const toast = useToast();

  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:quotations', QO_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const [cancelTarget, setCancelTarget] = useState<{
    id: string;
    quotation_number: string;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setIsCancelling(true);
    try {
      const res = await cancelQuotationAction(cancelTarget.id, cancelReason);
      if (!res.success) throw new Error(res.error);
      toast.success(
        `Quotation ${cancelTarget.quotation_number} berhasil ditandai Batal.`,
        'Sukses',
      );
      setCancelTarget(null);
      setCancelReason('');
      router.refresh();
    } catch (err) {
      toast.error(
        `Gagal membatalkan Quotation: ${getErrorMessage(err)}`,
        'Error',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const columns = useMemo<DataTableColumnDef<QuotationListRow>[]>(
    () => [
      {
        accessorKey: 'quotation_number',
        header: 'No. Dokumen',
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
        accessorKey: 'created_at',
        header: 'Tanggal & Validitas',
        cell: ({ row }) => {
          const q = row.original;
          return (
            <div className="whitespace-nowrap tabular-nums">
              <div className="text-xs font-semibold text-slate-800">
                {q.created_at ? fmtDateID(q.created_at) : '-'}
              </div>
              <div className="text-[11px] text-slate-600">
                Valid: {q.valid_until ? fmtDateID(q.valid_until) : '-'}
              </div>
            </div>
          );
        },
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
        header: 'Grand Total',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.grand_total || 0)}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        meta: { align: 'center' },
        cell: ({ row }) => {
          const q = row.original;
          const lost = getQuotationLostInfo(q);
          const stale = getQuotationStaleInfo(q);
          return (
            <div className="inline-flex flex-wrap items-center justify-center gap-1">
              <QuotationStatusBadge status={q.status} />
              {lost.isLost && <QuotationLostBadge ageDays={lost.ageDays} />}
              {!lost.isLost && stale.isStale && (
                <QuotationStaleBadge daysOverdue={stale.daysOverdue} />
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const q = row.original;
          return (
            <div className="inline-flex items-center justify-center gap-1.5">
              <Link
                href={`/dashboard/quotations/${q.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                Buka
              </Link>
              {canCancel && (q.status === 'Draft' || q.status === 'Sent') && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelTarget({
                      id: q.id,
                      quotation_number: q.quotation_number,
                    });
                    setCancelReason('');
                  }}
                  className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-md transition-colors"
                  title="Batalkan Quotation"
                  aria-label={`Batalkan Quotation ${q.quotation_number}`}
                >
                  <Ban className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [canCancel],
  );

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Quotation (QO)' },
        ]}
        title="Dokumen Quotation"
        subtitle="Kelola dan cetak surat penawaran harga suku cadang alat berat."
        actions={
          canMutate && (
            <Link href="/dashboard/quotations/create" className="btn-primary text-xs">
              <Plus className="w-4 h-4" />
              Buat Penawaran Baru
            </Link>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari Nomor Dokumen atau Nama Pelanggan..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      >
        <select
          aria-label="Filter Status Quotation"
          value={filters.status === 'basi' ? 'expired' : filters.status}
          onChange={(e) => setFilter('status', e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="aktif">Aktif (Non-Batal)</option>
          <option value="expired">
            Expired{expiredCount > 0 ? ` (${expiredCount})` : ''}
          </option>
          <option value="lost">
            Lost (&gt;30h){lostCount > 0 ? ` (${lostCount})` : ''}
          </option>
          <option value="Draft">Draft</option>
          <option value="Sent">Dikirim (Sent)</option>
          <option value="Approved">Disetujui (Approved)</option>
          <option value="Processed">Diproses (Processed)</option>
          <option value="Cancelled">Batal</option>
          <option value="all">Semua Status</option>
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
        data={initialQuotations}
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
        emptyIcon={<FileText className="w-5 h-5" />}
        emptyTitle="Tidak ada dokumen Quotation"
        emptyDescription="Belum ada penawaran yang cocok dengan filter aktif."
      />

      {/* MODAL KONFIRMASI BATALKAN QUOTATION */}
      <Modal
        isOpen={!!cancelTarget}
        onClose={() => {
          if (!isCancelling) setCancelTarget(null);
        }}
        title="Batalkan Quotation"
        footer={
          <>
            <button
              type="button"
              disabled={isCancelling}
              onClick={() => setCancelTarget(null)}
              className="btn-secondary"
            >
              Kembali
            </button>
            <button
              type="submit"
              form="listCancelQuotationForm"
              disabled={isCancelling}
              className="btn-danger"
            >
              {isCancelling ? 'Memproses...' : 'Ya, Batalkan QO'}
            </button>
          </>
        }
      >
        <form
          id="listCancelQuotationForm"
          onSubmit={handleConfirmCancel}
          className="space-y-4"
        >
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-900">
            Quotation <strong>{cancelTarget?.quotation_number}</strong> akan
            ditandai <strong>Batal</strong> dan disembunyikan dari daftar aktif
            (tidak bisa diedit, dicetak, atau dibuatkan SO). Anda tetap dapat
            mengaktifkannya kembali dari filter status <strong>Batal</strong>.
          </div>
          <div>
            <label htmlFor="list-qo-cancel-reason" className="label-modern">
              Alasan Pembatalan (Opsional)
            </label>
            <textarea
              id="list-qo-cancel-reason"
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Mis. Klien tidak jadi order, harga kalah tender, atau sudah diganti penawaran baru..."
              className="input-modern mt-1"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
