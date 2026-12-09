'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Tables } from '@/lib/database.types';
import { AlertBanner, useToast } from '@/components/ui/Alert';
import { createVendorAction, updateVendorAction } from './actions';
import { getErrorMessage } from '@/lib/errors';

type VendorFormClientProps = {
  mode: 'create' | 'edit';
  initialVendor?: Tables<'vendors'>;
};

export default function VendorFormClient({
  mode,
  initialVendor,
}: VendorFormClientProps) {
  const router = useRouter();
  const toast = useToast();

  const [name, setName] = useState(initialVendor?.name ?? '');
  const [contactPerson, setContactPerson] = useState(
    initialVendor?.contact_person ?? '',
  );
  const [phone, setPhone] = useState(initialVendor?.phone ?? '');
  const [email, setEmail] = useState(initialVendor?.email ?? '');
  const [address, setAddress] = useState(initialVendor?.address ?? '');
  const [npwp, setNpwp] = useState(initialVendor?.npwp ?? '');
  const [paymentTerms, setPaymentTerms] = useState(
    initialVendor?.payment_terms ?? '',
  );
  const [notes, setNotes] = useState(initialVendor?.notes ?? '');
  const [isActive, setIsActive] = useState(initialVendor?.is_active ?? true);

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Nama vendor wajib diisi.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: name.trim(),
        contact_person: contactPerson,
        phone,
        email,
        address,
        npwp,
        payment_terms: paymentTerms,
        notes,
        is_active: isActive,
      };

      const res =
        mode === 'create'
          ? await createVendorAction(payload)
          : await updateVendorAction(initialVendor!.id, payload);

      if (!res.success) {
        setError(res.error);
        return;
      }

      toast.success(
        mode === 'create'
          ? 'Vendor baru berhasil ditambahkan.'
          : 'Data vendor berhasil diperbarui.',
        'Sukses',
      );
      router.push(
        mode === 'edit' && initialVendor
          ? `/dashboard/vendors/${initialVendor.id}`
          : '/dashboard/vendors',
      );
      router.refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            {mode === 'create' ? 'Tambah Vendor Baru' : 'Edit Data Vendor'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {mode === 'create'
              ? 'Daftarkan pemasok barang baru untuk transaksi pembelian.'
              : `Perbarui informasi untuk ${initialVendor?.name ?? 'vendor'}.`}
          </p>
        </div>

        <Link
          href={
            mode === 'edit' && initialVendor
              ? `/dashboard/vendors/${initialVendor.id}`
              : '/dashboard/vendors'
          }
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

      {error && (
        <AlertBanner
          variant="error"
          title="Gagal Menyimpan"
          message={error}
          onClose={() => setError(null)}
        />
      )}

      {/* FORM */}
      <form
        onSubmit={handleSubmit}
        className="card-modern p-5 sm:p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="vendor-name" className="label-modern">
              Nama Vendor / Perusahaan <span className="text-rose-500">*</span>
            </label>
            <input
              id="vendor-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: PT Sumber Sparepart Nusantara"
              className="input-modern"
            />
          </div>

          <div>
            <label htmlFor="vendor-pic" className="label-modern">
              Kontak Person (PIC)
            </label>
            <input
              id="vendor-pic"
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Nama sales / kontak"
              className="input-modern"
            />
          </div>

          <div>
            <label htmlFor="vendor-phone" className="label-modern">
              Telepon / WhatsApp
            </label>
            <input
              id="vendor-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08xx / 021-xxx"
              className="input-modern"
            />
          </div>

          <div>
            <label htmlFor="vendor-email" className="label-modern">
              Email
            </label>
            <input
              id="vendor-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sales@vendor.co.id"
              className="input-modern"
            />
          </div>

          <div>
            <label htmlFor="vendor-npwp" className="label-modern">
              NPWP
            </label>
            <input
              id="vendor-npwp"
              type="text"
              value={npwp}
              onChange={(e) => setNpwp(e.target.value)}
              placeholder="Opsional"
              className="input-modern font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="vendor-terms" className="label-modern">
              Term Pembayaran (Payment Terms)
            </label>
            <input
              id="vendor-terms"
              type="text"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              placeholder="Contoh: Net 30, Tunai, atau Transfer H+14"
              className="input-modern"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="vendor-address" className="label-modern">
              Alamat
            </label>
            <textarea
              id="vendor-address"
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat lengkap kantor / gudang vendor"
              className="input-modern"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="vendor-notes" className="label-modern">
              Catatan
            </label>
            <textarea
              id="vendor-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan (rekening, spesifikasi barang unggulan, dll.)"
              className="input-modern"
            />
          </div>

          <div className="sm:col-span-2 pt-1">
            <label className="inline-flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none w-full">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm">
                <strong className="text-slate-800 block">Vendor Aktif</strong>
                <span className="text-xs text-slate-500">
                  Hapus centang untuk menonaktifkan vendor tanpa menghapus
                  riwayat pembeliannya. Vendor nonaktif tidak tampil di pilihan
                  form pembelian baru.
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-wrap justify-end gap-3">
          <Link
            href={
              mode === 'edit' && initialVendor
                ? `/dashboard/vendors/${initialVendor.id}`
                : '/dashboard/vendors'
            }
            className="btn-secondary"
          >
            Batal
          </Link>
          <button
            type="submit"
            disabled={isSaving}
            className="btn-primary"
          >
            {isSaving
              ? 'Menyimpan...'
              : mode === 'create'
                ? 'Simpan Vendor'
                : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </div>
  );
}
