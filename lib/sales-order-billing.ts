/**
 * Helper bersama status penagihan Sales Order (Modul 1 — SO Delivery-Only).
 * Dipakai seragam di daftar SO, detail SO, Monitoring, dan Laporan.
 */

export type ReferenceSoOption = {
  so_id: string;
  so_number: string;
  po_number: string;
  invoice_id: string;
  invoice_number: string;
};

/**
 * Mengembalikan true bila SO berstatus penagihan "Tidak Ditagih":
 * 1) SO resmi ditandai delivery-only (`is_delivery_only = true`), ATAU
 * 2) Fallback data lama: SO tanpa invoice aktif dengan `grand_total = 0`.
 */
export function isSoNotBilled(
  so: {
    is_delivery_only?: boolean | null;
    grand_total?: number | null;
    status?: string | null;
  },
  hasActiveInvoice: boolean,
): boolean {
  const s = (so.status ?? '').toLowerCase();
  if (s === 'cancelled' || s === 'canceled') return false;
  if (so.is_delivery_only) return true;
  if (!hasActiveInvoice && Number(so.grand_total ?? 0) === 0) return true;
  return false;
}
