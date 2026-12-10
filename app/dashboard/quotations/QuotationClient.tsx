'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { cancelQuotationAction } from './[id]/actions';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import { getErrorMessage } from '@/lib/errors';
import type { Tables } from "@/lib/database.types";
import { fmtRp } from "@/lib/format";
import { QuotationStaleBadge, QuotationStatusBadge } from "@/components/ui/status-badges";
import { usePersistentFilters } from '@/lib/use-persistent-filters';
import { getQuotationStaleInfo, isQuotationCancelled } from '@/lib/quotation-status';

type QuotationListRow = Tables<"quotations"> & {
  customers: Pick<Tables<"customers">, "company_name"> | null;
};

type QuotationClientProps = {
  initialQuotations: QuotationListRow[];
  userRole?: string | null;
};

const QO_FILTER_DEFAULTS = { q: '', customer: '', status: 'aktif' };

export default function QuotationClient({
  initialQuotations,
  userRole = null,
}: QuotationClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const canCancel =
    userRole === 'admin' || userRole === 'atasan' || userRole === 'superadmin';
  const router = useRouter();
  const quotations = initialQuotations;
  const loading = false;
  const { filters, setFilter, resetFilters, hasActiveFilters } = usePersistentFilters(
    'filters:quotations',
    QO_FILTER_DEFAULTS,
  );
  const toast = useToast();

  const [cancelTarget, setCancelTarget] = useState<{
    id: string;
    quotation_number: string;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  const customerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const q of quotations) {
      if (q.customer_id && q.customers?.company_name) {
        map.set(q.customer_id, q.customers.company_name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [quotations]);

  const handleOpenCancelModal = (id: string, qNumber: string) => {
    setCancelTarget({ id, quotation_number: qNumber });
    setCancelReason('');
  };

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

  const staleCount = useMemo(
    () => quotations.filter((q) => getQuotationStaleInfo(q).isStale).length,
    [quotations],
  );

  const searchLower = filters.q.trim().toLowerCase();
  const filteredQuotations = quotations.filter((q) => {
    const matchSearch =
      !searchLower ||
      q.quotation_number?.toLowerCase().includes(searchLower) ||
      (q.customers?.company_name &&
        q.customers.company_name.toLowerCase().includes(searchLower));

    if (!matchSearch) return false;
    if (filters.customer && q.customer_id !== filters.customer) return false;

    const cancelled = isQuotationCancelled(q.status);
    if (filters.status === 'aktif') {
      if (cancelled) return false;
    } else if (filters.status === 'basi') {
      if (!getQuotationStaleInfo(q).isStale) return false;
    } else if (filters.status === 'Cancelled') {
      if (!cancelled) return false;
    } else if (filters.status && filters.status !== 'all') {
      if (q.status !== filters.status) return false;
    }

    return true;
  });


  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10">
      {/* HEADER ELEGAN */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-2xl font-black text-slate-800">
            Dokumen Quotation
          </h1>
          <p className="text-sm text-slate-500">
            Kelola dan cetak surat penawaran harga alat berat.
          </p>
        </div>
        {canMutate && (
          <Link
            href="/dashboard/quotations/create"
            className="btn-primary w-full md:w-auto"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            Buat Penawaran Baru
          </Link>
        )}
      </div>

      {/* PENCARIAN & FILTER */}
      <div className="card-modern p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Cari Nomor Dokumen atau Nama Pelanggan..."
            className="input-modern pl-10 w-full"
            value={filters.q}
            onChange={(e) => setFilter('q', e.target.value)}
          />
          <svg
            className="w-5 h-5 absolute left-3 top-3.5 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        <div className="md:w-52 shrink-0">
          <select
            aria-label="Filter Status Quotation"
            value={filters.status}
            onChange={(e) => setFilter('status', e.target.value)}
            className="input-modern w-full font-semibold text-slate-700 bg-slate-50"
          >
            <option value="aktif">Aktif (Non-Batal)</option>
            <option value="basi">
              Basi{staleCount > 0 ? ` (${staleCount})` : ''}
            </option>
            <option value="Draft">Draft</option>
            <option value="Sent">Dikirim (Sent)</option>
            <option value="Approved">Disetujui (Approved)</option>
            <option value="Processed">Diproses (Processed)</option>
            <option value="Cancelled">Batal</option>
            <option value="all">Semua Status</option>
          </select>
        </div>
        <div className="md:w-64 shrink-0">
          <select
            aria-label="Filter Nama Perusahaan"
            value={filters.customer}
            onChange={(e) => setFilter('customer', e.target.value)}
            className="input-modern w-full font-semibold text-slate-700 bg-slate-50"
          >
            <option value="">Semua Perusahaan</option>
            {customerOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          Reset Filter
        </button>
      </div>

      {loading ? (
        <div className="p-10 flex flex-col items-center justify-center gap-4">
          <div className="w-10 h-10 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin"></div>
          <p className="text-slate-400 font-bold animate-pulse">
            Memuat data dokumen...
          </p>
        </div>
      ) : filteredQuotations.length === 0 ? (
        <div className="card-modern p-16 text-center flex flex-col items-center justify-center border-dashed border-2">
          <svg
            className="w-16 h-16 text-slate-300 mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          <h3 className="text-lg font-bold text-slate-700">
            Tidak ada dokumen
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Belum ada Quotation yang dibuat atau ditemukan.
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP (TABEL) */}
          <div className="hidden md:block card-modern overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase">
                    No. Dokumen
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase">
                    Tanggal Dibuat
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase">
                    Klien (B2B)
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase text-right">
                    Grand Total
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase text-center">
                    Status
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase text-center">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQuotations.map((q) => (
                  <tr
                    key={q.id}
                    className="hover:bg-slate-50 transition-colors group"
                  >
                    <td className="p-4">
                      <div className="font-mono text-sm font-bold text-blue-700">
                        {q.quotation_number}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-bold text-slate-800">
                        {new Date(q.created_at || new Date()).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      <div className="text-[10px] font-medium text-slate-400">
                        Valid:{' '}
                        {new Date(q.valid_until || new Date()).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm font-bold text-slate-800 uppercase">
                        {q.customers?.company_name || (
                          <span className="text-rose-400 italic">
                            Klien Terhapus
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4 text-sm text-slate-900 text-right font-black">
                      {fmtRp(q.grand_total || 0)}
                    </td>
                    <td className="p-4 text-center">
                      <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                        <QuotationStatusBadge status={q.status} />
                        {(() => {
                          const stale = getQuotationStaleInfo(q);
                          return stale.isStale ? (
                            <QuotationStaleBadge daysOverdue={stale.daysOverdue} />
                          ) : null;
                        })()}
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <div className="flex items-center justify-center gap-3">
                        <Link
                          href={`/dashboard/quotations/${q.id}`}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
                        >
                          <svg
                            className="w-3.5 h-3.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                            />
                          </svg>
                          Buka
                        </Link>
                        {canCancel && (q.status === 'Draft' || q.status === 'Sent') && (
                          <button
                            type="button"
                            onClick={() => handleOpenCancelModal(q.id, q.quotation_number)}
                            className="text-xs font-bold text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-lg transition-colors"
                            title="Batalkan Quotation"
                            aria-label={`Batalkan Quotation ${q.quotation_number}`}
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"
                              />
                            </svg>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* MOBILE (KARTU) */}
          <div className="md:hidden space-y-4">
            {filteredQuotations.map((q) => (
              <div
                key={q.id}
                className="card-modern p-5 flex flex-col gap-3 relative"
              >
                <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                  <div>
                    <div className="font-mono text-sm font-bold text-blue-700">
                      {q.quotation_number}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {new Date(q.created_at || new Date()).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <QuotationStatusBadge status={q.status} />
                    {(() => {
                      const stale = getQuotationStaleInfo(q);
                      return stale.isStale ? (
                        <QuotationStaleBadge daysOverdue={stale.daysOverdue} />
                      ) : null;
                    })()}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-black text-slate-800 uppercase mb-1">
                    {q.customers?.company_name || (
                      <span className="text-rose-400 italic">
                        Klien Terhapus
                      </span>
                    )}
                  </h3>
                  <div className="text-lg font-black text-slate-900">
                    {fmtRp(q.grand_total || 0)}
                  </div>
                </div>

                <div className="flex justify-between items-center gap-3 pt-3 border-t border-slate-100 mt-1">
                  {canCancel && (q.status === 'Draft' || q.status === 'Sent') && (
                    <button
                      type="button"
                      onClick={() => handleOpenCancelModal(q.id, q.quotation_number)}
                      title="Batalkan Quotation"
                      aria-label={`Batalkan Quotation ${q.quotation_number}`}
                      className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-lg bg-rose-50 text-rose-500 active:bg-rose-100 transition-colors"
                    >
                      <svg
                        className="w-5 h-5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"
                        />
                      </svg>
                    </button>
                  )}
                  <Link
                    href={`/dashboard/quotations/${q.id}`}
                    className="flex-1 text-center text-xs font-bold text-blue-600 bg-blue-50 px-4 py-2 rounded-lg"
                  >
                    Buka Detail &amp; PDF
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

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
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-900">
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