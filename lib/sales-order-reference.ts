import type { createClient } from '@/lib/supabaseServer';
import type { ReferenceSoOption } from './sales-order-billing';

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Ambil daftar SO milik customer yang sudah punya minimal 1 invoice non-Cancelled,
 * beserta invoice non-Cancelled terbaru per SO untuk referensi SO Delivery-Only.
 */
export async function fetchReferenceSoOptionsForCustomer(
  supabase: ServerClient,
  customerId: string,
  excludeSoId?: string,
): Promise<ReferenceSoOption[]> {
  if (!customerId) return [];

  let soQuery = supabase
    .from('sales_orders')
    .select(
      'id, so_number, po_number, status, created_at, is_delivery_only, invoices!invoices_so_id_fkey(id, invoice_number, status, canceled_at, created_at)',
    )
    .eq('customer_id', customerId)
    .eq('is_delivery_only', false)
    .not('status', 'in', '("Cancelled","Canceled")')
    .order('created_at', { ascending: false })
    .limit(200);

  if (excludeSoId) {
    soQuery = soQuery.neq('id', excludeSoId);
  }

  const { data: rows, error } = await soQuery;
  if (error || !rows) return [];

  const options: ReferenceSoOption[] = [];
  for (const so of rows) {
    const invList = Array.isArray(so.invoices) ? so.invoices : [];
    const activeInvs = invList
      .filter((inv) => {
        const st = (inv.status ?? '').toLowerCase();
        return st !== 'cancelled' && st !== 'canceled' && !inv.canceled_at;
      })
      .sort((a, b) =>
        String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
      );
    const latestInv = activeInvs[0];
    if (!latestInv) continue;

    options.push({
      so_id: so.id,
      so_number: so.so_number,
      po_number: so.po_number,
      invoice_id: latestInv.id,
      invoice_number: latestInv.invoice_number,
    });
  }

  return options;
}

/**
 * Validasi server-side SO referensi delivery-only:
 * wajib milik customerId yang sama, bukan diri sendiri, bukan Cancelled,
 * bukan sesama delivery-only, dan memiliki minimal 1 invoice non-Cancelled.
 */
export async function resolveValidReferenceSo(
  supabase: ServerClient,
  payload: {
    referenceSoId: string;
    expectedCustomerId: string;
    excludeSoId?: string;
  },
): Promise<{
  referenceSoId: string;
  referenceInvoiceId: string;
  referenceSoNumber: string;
  referenceInvoiceNumber: string;
}> {
  const refSoId = payload.referenceSoId.trim();
  if (!refSoId) {
    throw new Error('SO referensi wajib dipilih untuk SO Delivery-Only.');
  }
  if (payload.excludeSoId && refSoId === payload.excludeSoId) {
    throw new Error('SO tidak boleh mereferensikan dirinya sendiri.');
  }

  const { data: refSo, error: refSoErr } = await supabase
    .from('sales_orders')
    .select('id, so_number, customer_id, status, is_delivery_only')
    .eq('id', refSoId)
    .single();

  if (refSoErr || !refSo) {
    throw new Error('SO referensi tidak ditemukan.');
  }
  if (refSo.customer_id !== payload.expectedCustomerId) {
    throw new Error(
      'SO referensi harus berasal dari pelanggan yang sama.',
    );
  }
  const refStatus = (refSo.status ?? '').toLowerCase();
  if (refStatus === 'cancelled' || refStatus === 'canceled') {
    throw new Error('SO referensi berstatus Cancelled dan tidak valid.');
  }
  if (refSo.is_delivery_only) {
    throw new Error(
      'SO referensi tidak boleh berasal dari sesama SO Delivery-Only.',
    );
  }

  const { data: refInvs, error: refInvErr } = await supabase
    .from('invoices')
    .select('id, invoice_number, status, canceled_at, created_at')
    .eq('so_id', refSoId)
    .not('status', 'in', '("Cancelled","Canceled")')
    .is('canceled_at', null)
    .order('created_at', { ascending: false })
    .limit(1);

  if (refInvErr) throw refInvErr;
  const latestInv = refInvs?.[0];
  if (!latestInv) {
    throw new Error(
      `SO referensi (${refSo.so_number}) belum memiliki invoice aktif (non-Cancelled).`,
    );
  }

  return {
    referenceSoId: refSo.id,
    referenceInvoiceId: latestInv.id,
    referenceSoNumber: refSo.so_number,
    referenceInvoiceNumber: latestInv.invoice_number,
  };
}
