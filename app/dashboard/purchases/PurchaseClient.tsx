'use client';

import { useState } from 'react';
import Link from 'next/link';
import { fmtDateID, fmtRp } from '@/lib/format';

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
  vendors: { id: string; name: string }[];
  userRole?: string | null;
};

export default function PurchaseClient({
  initialPurchases,
  vendors,
  userRole = null,
}: PurchaseClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('all');

  const filtered = initialPurchases.filter((p) => {
    if (vendorFilter !== 'all' && p.vendor_id !== vendorFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.vendor_name.toLowerCase().includes(q) ||
      (p.vendor_invoice_no ?? '').toLowerCase().includes(q) ||
      (p.so_number ?? '').toLowerCase().includes(q) ||
      (p.customer_name ?? '').toLowerCase().includes(q) ||
      (p.recorded_by ?? '').toLowerCase().includes(q)
    );
  });

  const filteredTotal = filtered.reduce((sum, p) => sum + p.grand_total, 0);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Transaksi Pembelian
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Register pembelian barang dari vendor ({filtered.length} transaksi ·
            Total{' '}
            <strong className="text-slate-700 tabular-nums">
              {fmtRp(filteredTotal)}
            </strong>
            ).
          </p>
        </div>

        {canMutate && (
          <Link
            href="/dashboard/purchases/tambah"
            title="Catat Pembelian"
            aria-label="Catat Pembelian"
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
            <span className="hidden lg:inline">Catat Pembelian</span>
          </Link>
        )}
      </div>

      {/* PENCARIAN & FILTER VENDOR */}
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
            placeholder="Cari vendor, no. invoice vendor, No. SO, customer, atau pencatat..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-modern pl-10"
          />
        </div>

        <select
          aria-label="Filter vendor"
          value={vendorFilter}
          onChange={(e) => setVendorFilter(e.target.value)}
          className="input-modern sm:w-64"
        >
          <option value="all">Semua Vendor</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>

      {/* DAFTAR PEMBELIAN */}
      {filtered.length === 0 ? (
        <div className="card-modern p-10 text-center space-y-2">
          <p className="text-slate-600 font-bold">
            {initialPurchases.length === 0
              ? 'Belum ada transaksi pembelian.'
              : 'Transaksi pembelian tidak ditemukan.'}
          </p>
          {canMutate && initialPurchases.length === 0 && (
            <p className="text-xs text-slate-400">
              Klik tombol &ldquo;Catat Pembelian&rdquo; atau buka halaman detail
              Sales Order untuk mencatat pembelian.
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
                  <th className="p-4 label-modern">Tanggal</th>
                  <th className="p-4 label-modern">Vendor</th>
                  <th className="p-4 label-modern">No. Invoice Vendor</th>
                  <th className="p-4 label-modern">No. SO &amp; Customer</th>
                  <th className="p-4 label-modern text-right">PPN</th>
                  <th className="p-4 label-modern text-right">Total</th>
                  <th className="p-4 label-modern">Dicatat Oleh</th>
                  <th className="p-4 label-modern text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-4 font-semibold text-slate-800 whitespace-nowrap">
                      {fmtDateID(p.purchase_date)}
                    </td>
                    <td className="p-4">
                      <Link
                        href={`/dashboard/vendors/${p.vendor_id}`}
                        className="font-bold text-slate-800 hover:text-blue-600 transition-colors"
                      >
                        {p.vendor_name}
                      </Link>
                    </td>
                    <td className="p-4 font-mono text-xs font-bold text-slate-700">
                      {p.vendor_invoice_no || '-'}
                    </td>
                    <td className="p-4">
                      {p.so_id && p.so_number ? (
                        <Link
                          href={`/dashboard/sales-orders/${p.so_id}`}
                          className="group inline-block"
                        >
                          <div className="font-mono text-xs font-bold text-blue-700 group-hover:underline">
                            {p.so_number}
                          </div>
                          {p.customer_name && (
                            <div className="text-xs text-slate-500">
                              {p.customer_name}
                            </div>
                          )}
                        </Link>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="p-4 text-right tabular-nums whitespace-nowrap">
                      {p.ppn_amount > 0 ? (
                        <div>
                          <div className="text-xs font-bold text-amber-700">
                            {fmtRp(p.ppn_amount)}
                          </div>
                          <div className="text-[10px] font-semibold text-slate-400">
                            PPN {p.ppn_rate}%
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="p-4 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                      {fmtRp(p.grand_total)}
                    </td>
                    <td className="p-4 text-slate-600">
                      {p.recorded_by || '-'}
                    </td>
                    <td className="p-4 text-center">
                      <Link
                        href={`/dashboard/purchases/${p.id}`}
                        className="text-blue-600 hover:text-blue-800 font-bold text-xs uppercase tracking-wide"
                      >
                        Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* MOBILE KARTU */}
          <div className="md:hidden space-y-3">
            {filtered.map((p) => (
              <div key={p.id} className="card-modern p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/dashboard/purchases/${p.id}`}
                      className="font-bold text-slate-800 leading-tight block break-words"
                    >
                      {p.vendor_name}
                    </Link>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {fmtDateID(p.purchase_date)}
                      {p.vendor_invoice_no ? ` · ${p.vendor_invoice_no}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg tabular-nums inline-block">
                      {fmtRp(p.grand_total)}
                    </span>
                    {p.ppn_amount > 0 && (
                      <div className="text-[10px] font-bold text-amber-700 mt-1 tabular-nums">
                        PPN {p.ppn_rate}% ({fmtRp(p.ppn_amount)})
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-semibold">Sales Order</span>
                  {p.so_id && p.so_number ? (
                    <Link
                      href={`/dashboard/sales-orders/${p.so_id}`}
                      className="text-right min-w-0"
                    >
                      <span className="font-mono font-bold text-blue-700 block">
                        {p.so_number}
                      </span>
                      {p.customer_name && (
                        <span className="text-[11px] text-slate-500 block truncate">
                          {p.customer_name}
                        </span>
                      )}
                    </Link>
                  ) : (
                    <span className="text-slate-400 font-semibold">-</span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span>Dicatat oleh: {p.recorded_by || '-'}</span>
                  <Link
                    href={`/dashboard/purchases/${p.id}`}
                    className="font-bold text-blue-600"
                  >
                    Lihat Detail →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
