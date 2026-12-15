'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Printer } from 'lucide-react';
import { useToast } from '@/components/ui/Alert';
import { getErrorMessage } from '@/lib/errors';
import { ensurePurchasePoNumberAction } from '../actions';
import PrintPreviewToolbar from '@/components/document/PrintPreviewToolbar';
import PurchaseOrderPrintSheet, {
  type PurchaseOrderPrintSheetProps,
} from './PurchaseOrderPrintSheet';

export function PrintPOButton({
  purchaseId,
  poNumber,
}: {
  purchaseId: string;
  poNumber: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isLoading, setIsLoading] = useState(false);

  const handleClick = async () => {
    setIsLoading(true);
    try {
      if (!poNumber) {
        const res = await ensurePurchasePoNumberAction(purchaseId);
        if (!res.success) throw new Error(res.error);
      }
      router.push(`/dashboard/purchases/${purchaseId}?print=1`);
    } catch (err) {
      toast.error(
        `Gagal menyiapkan Print PO: ${getErrorMessage(err)}`,
        'Error',
      );
      setIsLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isLoading}
      title="Print Purchase Order (PO)"
      className="btn-primary text-xs shrink-0 whitespace-nowrap disabled:opacity-60"
    >
      <Printer className="w-4 h-4 shrink-0" />
      <span>{isLoading ? 'Menyiapkan PO...' : 'Print PO'}</span>
    </button>
  );
}

export function PurchaseOrderPrintPreview({
  purchaseId,
  sheetProps,
}: {
  purchaseId: string;
  sheetProps: PurchaseOrderPrintSheetProps;
}) {
  const router = useRouter();

  return (
    <div className="space-y-5 pb-10 print:m-0 print:p-0 print:space-y-0 text-black">
      <PrintPreviewToolbar
        title={`Pratinjau Cetak PO — ${sheetProps.poNumber}`}
        subtitle={sheetProps.vendor?.name || undefined}
        onExitPreview={() => router.push(`/dashboard/purchases/${purchaseId}`)}
        onPrint={() => window.print()}
      />
      <div className="bg-slate-100/80 border border-slate-200 rounded-xl py-6 px-2 sm:px-6 overflow-x-auto print:bg-transparent print:border-none print:p-0 print:overflow-visible">
        <PurchaseOrderPrintSheet {...sheetProps} />
      </div>
    </div>
  );
}
