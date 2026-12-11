'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Tables } from '@/lib/database.types';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import { getErrorMessage } from '@/lib/errors';
import DeliveryOrderPrintSheet from './DeliveryOrderPrintSheet';
import {
  deleteDeliveryOrderSuperAdminAction,
  updateDeliveryOrderDateSuperAdminAction,
} from './actions';

/* ─── Konfigurasi Pagination Pintar ─── */
const ROWS_FULL_PAGE = 15; // Kapasitas halaman penuh (tanpa Total & TTD)
const ROWS_LAST_PAGE = 9; // Kapasitas halaman terakhir (berbagi ruang dengan Total & TTD)

function paginateItems<T>(list: T[]): T[][] {
  if (list.length === 0) return [[]];
  if (list.length <= ROWS_LAST_PAGE) return [list];

  const result: T[][] = [];
  let remaining = [...list];

  while (remaining.length > 0) {
    if (remaining.length <= ROWS_LAST_PAGE) {
      result.push(remaining);
      break;
    }
    // Jika sisa item nanggung, tinggalkan minimal 2 item untuk halaman terakhir
    if (remaining.length <= ROWS_FULL_PAGE) {
      const takeCount = remaining.length - 2;
      result.push(remaining.slice(0, takeCount));
      remaining = remaining.slice(takeCount);
    } else {
      result.push(remaining.slice(0, ROWS_FULL_PAGE));
      remaining = remaining.slice(ROWS_FULL_PAGE);
    }
  }
  return result;
}

export type DeliveryOrderItemRow = {
  id: string;
  qty_delivered: number;
  so_item_id: string;
  sales_order_items: {
    part_code: string | null;
    part_name: string | null;
    unit: string | null;
    remark: string | null;
    products: Pick<Tables<"products">, "part_code" | "part_name" | "unit" | "remark"> | null;
  } | null;
};

export default function DeliveryOrderDetailClient({
  deliveryOrder,
  salesOrder,
  customer,
  billingAddress,
  shippingAddress,
  items,
  isPartialDelivery,
  invoiceNumber,
  isSuperAdmin = false,
}: {
  deliveryOrder: Tables<"delivery_orders">;
  salesOrder: Tables<"sales_orders"> | null;
  customer: Tables<"customers"> | null;
  billingAddress: Tables<"customer_addresses"> | null;
  shippingAddress: Tables<"customer_addresses"> | null;
  items: DeliveryOrderItemRow[];
  isPartialDelivery: boolean;
  invoiceNumber: string | null;
  isSuperAdmin?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [editDate, setEditDate] = useState(
    deliveryOrder.delivery_date ? String(deliveryOrder.delivery_date).slice(0, 10) : '',
  );
  const [isSavingDate, setIsSavingDate] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handlePrint = () => window.print();

  const handleSaveDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setIsSavingDate(true);
    try {
      const res = await updateDeliveryOrderDateSuperAdminAction(deliveryOrder.id, editDate);
      if (!res.success) throw new Error(res.error);
      toast.success('Tanggal Surat Jalan berhasil dikoreksi.', 'Sukses');
      setIsDateModalOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(`Gagal mengoreksi tanggal: ${getErrorMessage(error)}`, 'Error');
    } finally {
      setIsSavingDate(false);
    }
  };

  const handleDeleteDO = async () => {
    if (!isSuperAdmin) return;
    if (
      !window.confirm(
        `HAPUS Surat Jalan ${deliveryOrder.do_number} secara permanen?\n\nSemua rincian pengiriman DO ini akan dihapus dan status Sales Order terkait akan disinkronkan ulang otomatis.`,
      )
    ) {
      return;
    }
    setIsDeleting(true);
    try {
      const res = await deleteDeliveryOrderSuperAdminAction(deliveryOrder.id);
      if (!res.success) throw new Error(res.error);
      toast.success(`Surat Jalan ${deliveryOrder.do_number} berhasil dihapus.`, 'Sukses');
      router.push('/dashboard/delivery-orders');
      router.refresh();
    } catch (error) {
      toast.error(`Gagal menghapus Surat Jalan: ${getErrorMessage(error)}`, 'Error');
      setIsDeleting(false);
    }
  };
  const totalQty = items.reduce(
    (sum, item) => sum + (item.qty_delivered || 0),
    0,
  );

  // Pisahkan item ke dalam beberapa halaman
  const pages = paginateItems(items || []);
  const totalPages = pages.length;

  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-6 pb-10 print:m-0 print:p-0 print:max-w-none text-black relative">
      {/* ── KONTROL UI (GAYA MODERN FIT TO A4) ── */}
      <div className="print:hidden w-full max-w-[210mm] mx-auto card-modern p-5 md:p-6 border-l-4 border-l-teal-500 animate-in fade-in slide-in-from-top-4 duration-500 mb-6">
        <div className="doc-header-row">
          <div className="flex flex-row items-center gap-2 sm:gap-4 min-w-0">
            <Link
              href="/dashboard/delivery-orders"
              title="Kembali ke daftar surat jalan"
              aria-label="Kembali ke daftar surat jalan"
              className="inline-flex items-center justify-center w-10 h-10 sm:w-auto sm:h-auto sm:p-3 bg-slate-50 hover:bg-slate-100 text-slate-500 rounded-xl transition-colors border border-slate-200 shrink-0"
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
                  d="M10 19l-7-7m0 0l7-7m-7 7h18"
                />
              </svg>
            </Link>
            <div className="min-w-0">
              <span className="hidden sm:block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                Status Pengiriman
              </span>
              {isPartialDelivery ? (
                <span
                  title="Dikirim sebagian (partial)"
                  className="bg-blue-100 text-blue-700 border border-blue-200 px-2 sm:px-3 py-1.5 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider inline-block whitespace-nowrap"
                >
                  PARTIAL<span className="hidden sm:inline"> (DIKIRIM SEBAGIAN)</span>
                </span>
              ) : (
                <span
                  title="Selesai (completed)"
                  className="bg-teal-100 text-teal-700 border border-teal-200 px-2 sm:px-3 py-1.5 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider inline-block whitespace-nowrap"
                >
                  SELESAI<span className="hidden sm:inline"> (COMPLETED)</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSuperAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditDate(
                      deliveryOrder.delivery_date
                        ? String(deliveryOrder.delivery_date).slice(0, 10)
                        : '',
                    );
                    setIsDateModalOpen(true);
                  }}
                  title="Koreksi Tanggal Surat Jalan (Khusus Superadmin)"
                  aria-label="Koreksi Tanggal Surat Jalan"
                  className="btn-icon-mobile inline-flex items-center justify-center bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 sm:px-3.5 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span className="btn-label">Tanggal</span>
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDeleteDO}
                  title="Hapus Surat Jalan (Khusus Superadmin)"
                  aria-label="Hapus Surat Jalan"
                  className="btn-icon-mobile inline-flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 sm:px-3.5 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors disabled:opacity-50"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  <span className="btn-label">{isDeleting ? 'Menghapus...' : 'Hapus DO'}</span>
                </button>
              </>
            )}

            <button
              onClick={handlePrint}
              title="Cetak Surat Jalan"
              aria-label="Cetak Surat Jalan"
              className="btn-icon-mobile inline-flex items-center justify-center bg-teal-600 hover:bg-teal-700 text-white sm:px-6 sm:py-2.5 rounded-xl font-bold text-sm transition-colors shadow-sm"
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
                  d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                />
              </svg>
              <span className="btn-label">Cetak Surat Jalan</span>
            </button>
          </div>
        </div>
      </div>

      <DeliveryOrderPrintSheet
        deliveryOrder={deliveryOrder}
        salesOrder={salesOrder}
        customer={customer}
        billingAddress={billingAddress}
        shippingAddress={shippingAddress}
        pages={pages}
        totalPages={totalPages}
        totalQty={totalQty}
        invoiceNumber={invoiceNumber}
      />

      {/* MODAL KOREKSI TANGGAL DO (KHUSUS SUPERADMIN) */}
      <div className="print:hidden">
        <Modal
          isOpen={isDateModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isSavingDate) setIsDateModalOpen(false);
          }}
          title="Koreksi Tanggal Surat Jalan (Superadmin)"
        >
          <form onSubmit={handleSaveDate} className="space-y-4">
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-800 leading-relaxed">
              Mengubah tanggal kirim pada cetakan Surat Jalan{' '}
              <strong>{deliveryOrder.do_number}</strong> dan laporan pengiriman.
              Perubahan tercatat di Audit Log.
            </div>

            <div>
              <label htmlFor="sa-do-date" className="label-modern">
                Tanggal Pengiriman (Delivery Date)
              </label>
              <input
                id="sa-do-date"
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="input-modern mt-1 font-bold"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                disabled={isSavingDate}
                onClick={() => setIsDateModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingDate}
                className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:opacity-50 transition-colors"
              >
                {isSavingDate ? 'Menyimpan...' : 'Simpan Tanggal'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </div>
  );
}
