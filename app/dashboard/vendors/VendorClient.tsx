'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Tables } from '@/lib/database.types';
import { useToast } from '@/components/ui/Alert';
import { toggleVendorActiveAction } from './actions';
import { getErrorMessage } from '@/lib/errors';

type VendorClientProps = {
  initialVendors: Tables<'vendors'>[];
  userRole?: string | null;
};

export default function VendorClient({
  initialVendors,
  userRole = null,
}: VendorClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filteredVendors = initialVendors.filter((v) => {
    if (statusFilter === 'active' && !v.is_active) return false;
    if (statusFilter === 'inactive' && v.is_active) return false;

    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      v.name.toLowerCase().includes(q) ||
      (v.contact_person ?? '').toLowerCase().includes(q) ||
      (v.phone ?? '').toLowerCase().includes(q) ||
      (v.email ?? '').toLowerCase().includes(q) ||
      (v.payment_terms ?? '').toLowerCase().includes(q)
    );
  });

  const activeCount = initialVendors.filter((v) => v.is_active).length;

  const handleToggleActive = async (vendor: Tables<'vendors'>) => {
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
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Master Vendor
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Daftar pemasok barang ({activeCount} aktif dari {initialVendors.length}{' '}
            vendor terdaftar).
          </p>
        </div>

        {canMutate && (
          <Link
            href="/dashboard/vendors/tambah"
            title="Tambah Vendor"
            aria-label="Tambah Vendor"
            className="btn-primary btn-icon-mobile shrink-0 whitespace-nowrap"
          >
            <svg
              className="w-5 h-5 shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.5}
                d="M12 4v16m8-8H4"
              />
            </svg>
            <span className="hidden lg:inline">Tambah Vendor</span>
          </Link>
        )}
      </div>

      {/* PENCARIAN & FILTER */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="relative flex-1">
          <svg
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
          <input
            type="text"
            placeholder="Cari nama vendor, kontak, telepon, atau term pembayaran..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-modern pl-10"
          />
        </div>

        <select
          aria-label="Filter status vendor"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
          }
          className="input-modern sm:w-44"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif Saja</option>
          <option value="inactive">Nonaktif Saja</option>
        </select>
      </div>

      {/* DAFTAR VENDOR */}
      {filteredVendors.length === 0 ? (
        <div className="card-modern p-10 text-center space-y-2">
          <p className="text-slate-600 font-bold">
            {initialVendors.length === 0
              ? 'Belum ada data vendor.'
              : 'Vendor tidak ditemukan.'}
          </p>
          {canMutate && initialVendors.length === 0 && (
            <p className="text-xs text-slate-400">
              Klik tombol &ldquo;Tambah Vendor&rdquo; untuk mendaftarkan pemasok
              pertama.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* DESKTOP TABEL */}
          <div className="hidden md:block card-modern overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-4 label-modern">Nama Vendor</th>
                  <th className="p-4 label-modern">Kontak Person</th>
                  <th className="p-4 label-modern">Telepon</th>
                  <th className="p-4 label-modern">Term Pembayaran</th>
                  <th className="p-4 label-modern text-center">Status</th>
                  <th className="p-4 label-modern text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVendors.map((v) => (
                  <tr
                    key={v.id}
                    className={`hover:bg-slate-50 transition-colors ${
                      !v.is_active ? 'bg-slate-50/60 text-slate-400' : ''
                    }`}
                  >
                    <td className="p-4">
                      <Link
                        href={`/dashboard/vendors/${v.id}`}
                        className="font-bold text-slate-800 hover:text-blue-600 transition-colors"
                      >
                        {v.name}
                      </Link>
                      {v.email && (
                        <div className="text-xs text-slate-400 mt-0.5">
                          {v.email}
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-slate-700">
                      {v.contact_person || '-'}
                    </td>
                    <td className="p-4 font-mono text-xs text-slate-700">
                      {v.phone || '-'}
                    </td>
                    <td className="p-4 text-slate-600">
                      {v.payment_terms || '-'}
                    </td>
                    <td className="p-4 text-center">
                      {v.is_active ? (
                        <span className="badge-success">Aktif</span>
                      ) : (
                        <span className="badge-neutral">Nonaktif</span>
                      )}
                    </td>
                    <td className="p-4 text-center whitespace-nowrap space-x-3">
                      <Link
                        href={`/dashboard/vendors/${v.id}`}
                        className="text-slate-600 hover:text-slate-900 font-bold text-xs uppercase tracking-wide"
                      >
                        Detail
                      </Link>
                      {canMutate && (
                        <>
                          <Link
                            href={`/dashboard/vendors/${v.id}/edit`}
                            className="text-blue-600 hover:text-blue-800 font-bold text-xs uppercase tracking-wide"
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            disabled={togglingId === v.id}
                            onClick={() => handleToggleActive(v)}
                            className={`font-bold text-xs uppercase tracking-wide disabled:opacity-50 ${
                              v.is_active
                                ? 'text-amber-600 hover:text-amber-800'
                                : 'text-emerald-600 hover:text-emerald-800'
                            }`}
                          >
                            {v.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* MOBILE KARTU */}
          <div className="md:hidden space-y-3">
            {filteredVendors.map((v) => (
              <div key={v.id} className="card-modern p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/dashboard/vendors/${v.id}`}
                      className="font-bold text-slate-800 hover:text-blue-600 leading-tight block break-words"
                    >
                      {v.name}
                    </Link>
                    <p className="text-xs text-slate-500 mt-1">
                      PIC: {v.contact_person || '-'}
                    </p>
                  </div>
                  {v.is_active ? (
                    <span className="badge-success shrink-0">Aktif</span>
                  ) : (
                    <span className="badge-neutral shrink-0">Nonaktif</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
                  <div>
                    <span className="text-slate-400 block">Telepon</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {v.phone || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Term</span>
                    <span className="font-semibold text-slate-700">
                      {v.payment_terms || '-'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-1 border-t border-slate-100">
                  <Link
                    href={`/dashboard/vendors/${v.id}`}
                    className="text-xs font-bold text-slate-600 uppercase"
                  >
                    Detail
                  </Link>
                  {canMutate && (
                    <>
                      <Link
                        href={`/dashboard/vendors/${v.id}/edit`}
                        className="text-xs font-bold text-blue-600 uppercase"
                      >
                        Edit
                      </Link>
                      <button
                        type="button"
                        disabled={togglingId === v.id}
                        onClick={() => handleToggleActive(v)}
                        className={`text-xs font-bold uppercase disabled:opacity-50 ${
                          v.is_active ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      >
                        {v.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
