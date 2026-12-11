'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ui/Alert';
import { deletePurchaseSuperAdminAction } from '../actions';
import { getErrorMessage } from '@/lib/errors';

export default function DeletePurchaseButton({
  purchaseId,
}: {
  purchaseId: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (
      !window.confirm(
        'Hapus transaksi pembelian ini secara permanen?\nSeluruh item di dalamnya ikut terhapus dan tercatat di Audit Log.',
      )
    ) {
      return;
    }

    setDeleting(true);
    try {
      const res = await deletePurchaseSuperAdminAction(purchaseId);
      if (!res.success) throw new Error(res.error);
      toast.success('Transaksi pembelian berhasil dihapus.', 'Sukses');
      router.push('/dashboard/purchases');
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menghapus');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <button
      type="button"
      disabled={deleting}
      onClick={handleDelete}
      title="Hapus Pembelian (Khusus Superadmin)"
      aria-label="Hapus Pembelian"
      className="btn-danger btn-icon-mobile shrink-0 whitespace-nowrap"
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
          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
        />
      </svg>
      <span className="hidden lg:inline">
        {deleting ? 'Menghapus...' : 'Hapus Pembelian'}
      </span>
    </button>
  );
}
