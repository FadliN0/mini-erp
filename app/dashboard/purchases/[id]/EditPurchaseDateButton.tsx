'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import { updatePurchaseDateSuperAdminAction } from '../actions';
import { getErrorMessage } from '@/lib/errors';

export default function EditPurchaseDateButton({
  purchaseId,
  initialDate,
}: {
  purchaseId: string;
  initialDate: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [dateVal, setDateVal] = useState(initialDate.slice(0, 10));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await updatePurchaseDateSuperAdminAction(purchaseId, dateVal);
      if (!res.success) throw new Error(res.error);
      toast.success('Tanggal pembelian berhasil dikoreksi.', 'Sukses');
      setIsOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Mengoreksi Tanggal');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDateVal(initialDate.slice(0, 10));
          setIsOpen(true);
        }}
        title="Koreksi Tanggal Pembelian (Khusus Superadmin)"
        aria-label="Koreksi Tanggal Pembelian"
        className="btn-icon-mobile inline-flex items-center justify-center bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 sm:px-3.5 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors shrink-0 whitespace-nowrap"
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
            d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
          />
        </svg>
        <span className="hidden lg:inline">Koreksi Tanggal</span>
      </button>

      <Modal
        isOpen={isOpen}
        onClose={() => {
          if (!saving) setIsOpen(false);
        }}
        title="Koreksi Tanggal Pembelian (Superadmin)"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-800 leading-relaxed">
            Mengubah tanggal transaksi pembelian ini beserta urutan harga beli
            terakhir dan laporan barang. Tercatat di Audit Log.
          </div>
          <div>
            <label htmlFor="sa-purchase-date" className="label-modern">
              Tanggal Pembelian
            </label>
            <input
              id="sa-purchase-date"
              type="date"
              required
              value={dateVal}
              onChange={(e) => setDateVal(e.target.value)}
              className="input-modern mt-1 font-bold"
            />
          </div>
          <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => setIsOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:opacity-50 transition-colors"
            >
              {saving ? 'Menyimpan...' : 'Simpan Tanggal'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
