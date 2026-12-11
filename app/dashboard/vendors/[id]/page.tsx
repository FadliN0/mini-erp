import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import { fmtDateID, fmtRp } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function VendorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: vendor }, { data: purchases }, userRes] = await Promise.all([
    supabase.from('vendors').select('*').eq('id', id).single(),
    supabase
      .from('purchases')
      .select('id, purchase_date, vendor_invoice_no, grand_total, recorded_by, notes')
      .eq('vendor_id', id)
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.auth.getUser(),
  ]);

  if (!vendor) {
    notFound();
  }

  let userRole: string | null = null;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }
  const canMutate = userRole === 'admin' || userRole === 'superadmin';

  const purchaseList = purchases ?? [];
  const totalSpent = purchaseList.reduce(
    (sum, p) => sum + Number(p.grand_total ?? 0),
    0,
  );

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight break-words">
              {vendor.name}
            </h1>
            {vendor.is_active ? (
              <span className="badge-success">Aktif</span>
            ) : (
              <span className="badge-neutral">Nonaktif</span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Detail informasi pemasok dan riwayat transaksi pembelian.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/dashboard/vendors"
            title="Kembali"
            aria-label="Kembali"
            className="btn-secondary btn-icon-mobile shrink-0 whitespace-nowrap"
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
                strokeWidth={2}
                d="M10 19l-7-7m0 0l7-7m-7 7h18"
              />
            </svg>
            <span className="hidden lg:inline">Kembali</span>
          </Link>

          {canMutate && (
            <Link
              href={`/dashboard/vendors/${vendor.id}/edit`}
              title="Edit Vendor"
              aria-label="Edit Vendor"
              className="btn-secondary btn-icon-mobile shrink-0 whitespace-nowrap"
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
                  strokeWidth={2}
                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                />
              </svg>
              <span className="hidden lg:inline">Edit</span>
            </Link>
          )}

          {canMutate && vendor.is_active && (
            <Link
              href={`/dashboard/purchases/tambah?vendor_id=${vendor.id}`}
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
      </div>

      {/* INFORMASI VENDOR */}
      <div className="card-modern p-5 sm:p-6">
        <h2 className="text-sm font-black uppercase tracking-wider text-slate-500 mb-4">
          Informasi Vendor
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Kontak Person (PIC)
            </span>
            <p className="font-semibold text-slate-800 mt-1">
              {vendor.contact_person || '-'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Telepon / WhatsApp
            </span>
            <p className="font-mono font-semibold text-slate-800 mt-1">
              {vendor.phone || '-'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Email
            </span>
            <p className="font-semibold text-slate-800 mt-1 break-words">
              {vendor.email || '-'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              NPWP
            </span>
            <p className="font-mono font-semibold text-slate-800 mt-1">
              {vendor.npwp || '-'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Term Pembayaran
            </span>
            <p className="font-semibold text-slate-800 mt-1">
              {vendor.payment_terms || '-'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100">
            <span className="text-xs font-bold text-blue-600 uppercase block">
              Total Transaksi ({purchaseList.length}x)
            </span>
            <p className="font-black text-blue-900 mt-1 tabular-nums">
              {fmtRp(totalSpent)}
            </p>
          </div>

          <div className="sm:col-span-2 lg:col-span-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Alamat
            </span>
            <p className="text-slate-700 mt-1 whitespace-pre-line">
              {vendor.address || '-'}
            </p>
          </div>

          {vendor.notes && (
            <div className="sm:col-span-2 lg:col-span-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <span className="text-xs font-bold text-slate-400 uppercase block">
                Catatan
              </span>
              <p className="text-slate-700 mt-1 whitespace-pre-line">
                {vendor.notes}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* RIWAYAT PEMBELIAN */}
      <div className="card-modern overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-slate-800">
              Riwayat Pembelian
            </h2>
            <p className="text-xs text-slate-500">
              Diurutkan dari tanggal pembelian terbaru.
            </p>
          </div>
          <span className="badge-neutral">{purchaseList.length} Transaksi</span>
        </div>

        {purchaseList.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada transaksi pembelian tercatat untuk vendor ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse min-w-[600px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-4 label-modern">Tanggal</th>
                  <th className="p-4 label-modern">No. Invoice Vendor</th>
                  <th className="p-4 label-modern">Dicatat Oleh</th>
                  <th className="p-4 label-modern text-right">Grand Total</th>
                  <th className="p-4 label-modern text-center">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseList.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-4 font-semibold text-slate-800 whitespace-nowrap">
                      {fmtDateID(p.purchase_date)}
                    </td>
                    <td className="p-4 font-mono text-xs font-bold text-slate-700">
                      {p.vendor_invoice_no || '-'}
                    </td>
                    <td className="p-4 text-slate-600">
                      {p.recorded_by || '-'}
                    </td>
                    <td className="p-4 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                      {fmtRp(Number(p.grand_total ?? 0))}
                    </td>
                    <td className="p-4 text-center">
                      <Link
                        href={`/dashboard/purchases/${p.id}`}
                        className="text-blue-600 hover:text-blue-800 font-bold text-xs uppercase tracking-wide"
                      >
                        Lihat
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
