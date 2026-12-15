'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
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
      className="btn-secondary text-xs text-rose-600 border-rose-200 hover:bg-rose-50 disabled:opacity-50"
    >
      <Trash2 className="w-3.5 h-3.5" />
      <span>{deleting ? 'Menghapus...' : 'Hapus'}</span>
    </button>
  );
}
