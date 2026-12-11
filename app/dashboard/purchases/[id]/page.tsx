import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import { fmtDateID, fmtRp } from '@/lib/format';
import DeletePurchaseButton from './DeletePurchaseButton';
import EditPurchaseDateButton from './EditPurchaseDateButton';

export const dynamic = 'force-dynamic';

export default async function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: purchase }, { data: items }, userRes] = await Promise.all([
    supabase
      .from('purchases')
      .select(
        'id, vendor_id, so_id, purchase_date, vendor_invoice_no, subtotal, ppn_rate, ppn_amount, grand_total, notes, recorded_by, created_at, vendors(id, name, contact_person, phone), sales_orders(id, so_number, customers(company_name))',
      )
      .eq('id', id)
      .single(),
    supabase
      .from('purchase_items')
      .select(
        'id, product_id, so_item_id, qty, unit_price, total_price, products(part_code, part_name, unit, remark)',
      )
      .eq('purchase_id', id),
    supabase.auth.getUser(),
  ]);

  if (!purchase) {
    notFound();
  }

  let isSuperAdmin = false;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    isSuperAdmin = profile?.role?.toLowerCase() === 'superadmin';
  }

  const vendorRel = Array.isArray(purchase.vendors)
    ? purchase.vendors[0]
    : purchase.vendors;
  const soRel = Array.isArray(purchase.sales_orders)
    ? purchase.sales_orders[0]
    : purchase.sales_orders;
  const custRel = soRel?.customers
    ? Array.isArray(soRel.customers)
      ? soRel.customers[0]
      : soRel.customers
    : null;
  const itemList = items ?? [];

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Detail Pembelian
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {fmtDateID(purchase.purchase_date)}
            {purchase.vendor_invoice_no
              ? ` · No. Invoice Vendor: ${purchase.vendor_invoice_no}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isSuperAdmin && (
            <>
              <Link
                href={`/dashboard/purchases/${purchase.id}/edit`}
                title="Edit Pembelian (Khusus Superadmin)"
                aria-label="Edit Pembelian"
                className="btn-icon-mobile inline-flex items-center justify-center bg-purple-600 hover:bg-purple-700 text-white sm:px-3.5 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors shadow-sm shrink-0 whitespace-nowrap"
              >
                <svg
                  className="w-4 h-4 shrink-0"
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
                <span className="hidden lg:inline">Edit Pembelian</span>
              </Link>
              <EditPurchaseDateButton
                purchaseId={purchase.id}
                initialDate={purchase.purchase_date}
              />
              <DeletePurchaseButton purchaseId={purchase.id} />
            </>
          )}
          <Link
            href="/dashboard/purchases"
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
        </div>
      </div>

      {/* RINGKASAN HEADER */}
      <div className="card-modern p-5 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Vendor
            </span>
            {vendorRel ? (
              <Link
                href={`/dashboard/vendors/${vendorRel.id}`}
                className="font-bold text-blue-600 hover:text-blue-800 mt-1 block break-words"
              >
                {vendorRel.name}
              </Link>
            ) : (
              <p className="font-semibold text-slate-700 mt-1">-</p>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Referensi SO
            </span>
            {purchase.so_id && soRel?.so_number ? (
              <Link
                href={`/dashboard/sales-orders/${purchase.so_id}`}
                className="mt-1 block group"
              >
                <span className="font-mono font-bold text-blue-700 group-hover:underline block">
                  {soRel.so_number}
                </span>
                {custRel?.company_name && (
                  <span className="text-xs text-slate-500 block break-words">
                    {custRel.company_name}
                  </span>
                )}
              </Link>
            ) : (
              <p className="font-semibold text-slate-400 mt-1">-</p>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Tanggal Pembelian
            </span>
            <p className="font-bold text-slate-800 mt-1">
              {fmtDateID(purchase.purchase_date)}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              No. Invoice Vendor
            </span>
            <p className="font-mono font-bold text-slate-800 mt-1 break-words">
              {purchase.vendor_invoice_no || '-'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-400 uppercase block">
              Dicatat Oleh
            </span>
            <p className="font-bold text-slate-800 mt-1">
              {purchase.recorded_by || '-'}
            </p>
          </div>

          {purchase.notes && (
            <div className="sm:col-span-2 lg:col-span-5 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <span className="text-xs font-bold text-slate-400 uppercase block">
                Catatan
              </span>
              <p className="text-slate-700 mt-1 whitespace-pre-line">
                {purchase.notes}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* TABEL ITEM */}
      <div className="card-modern overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-black text-slate-800">
            Rincian Barang Dibeli ({itemList.length} Item)
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse min-w-[660px]">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="p-4 label-modern w-12 text-center">No</th>
                <th className="p-4 label-modern">Part Code</th>
                <th className="p-4 label-modern">Nama Part</th>
                <th className="p-4 label-modern text-center">Qty</th>
                <th className="p-4 label-modern text-right">
                  Harga Beli Satuan
                </th>
                <th className="p-4 label-modern text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemList.map((item, idx) => {
                const prod = Array.isArray(item.products)
                  ? item.products[0]
                  : item.products;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="p-4 text-center text-xs font-mono text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="p-4 font-mono font-bold text-blue-700">
                      {prod?.part_code ?? '-'}
                    </td>
                    <td className="p-4">
                      <div className="font-bold text-slate-800">
                        {prod?.part_name ?? '-'}
                      </div>
                      {prod?.remark && (
                        <div className="text-xs text-slate-400 mt-0.5">
                          {prod.remark}
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-center font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      {Number(item.qty).toLocaleString('id-ID')}{' '}
                      <span className="text-xs text-slate-500">
                        {prod?.unit ?? ''}
                      </span>
                    </td>
                    <td className="p-4 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {fmtRp(Number(item.unit_price))}
                    </td>
                    <td className="p-4 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                      {fmtRp(Number(item.total_price))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-white border-t border-slate-200">
                <td
                  colSpan={5}
                  className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  Subtotal Barang
                </td>
                <td className="px-4 py-2.5 text-right text-sm font-bold text-slate-800 tabular-nums whitespace-nowrap">
                  {fmtRp(Number(purchase.subtotal || purchase.grand_total || 0))}
                </td>
              </tr>
              <tr className="bg-white border-t border-slate-100">
                <td
                  colSpan={5}
                  className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  PPN ({Number(purchase.ppn_rate ?? 0)}%)
                </td>
                <td
                  className={`px-4 py-2.5 text-right text-sm font-bold tabular-nums whitespace-nowrap ${
                    Number(purchase.ppn_amount ?? 0) > 0
                      ? 'text-amber-700'
                      : 'text-slate-400'
                  }`}
                >
                  {fmtRp(Number(purchase.ppn_amount ?? 0))}
                </td>
              </tr>
              <tr className="bg-slate-50 border-t-2 border-slate-200">
                <td
                  colSpan={5}
                  className="p-4 text-right text-xs font-black uppercase tracking-wider text-slate-600"
                >
                  Grand Total
                </td>
                <td className="p-4 text-right text-lg font-black text-slate-900 tabular-nums whitespace-nowrap">
                  {fmtRp(Number(purchase.grand_total ?? 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
