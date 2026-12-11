'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { getErrorMessage } from '@/lib/errors';

export type DeliverableSalesOrderOption = {
  so_id: string;
  so_number: string;
  po_number: string;
  customer_name: string;
  so_date: string | null;
  remaining_items_count: number;
  remaining_qty_total: number;
  ordered_qty_total: number;
};

/**
 * Ambil daftar Sales Order yang masih memiliki sisa kirim > 0
 * untuk pemilih "Buat DO" di halaman daftar Surat Jalan.
 */
export async function fetchDeliverableSalesOrdersAction(): Promise<
  | { success: true; data: DeliverableSalesOrderOption[] }
  | { success: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data: sos, error: soErr } = await supabase
      .from('sales_orders')
      .select(
        `id, so_number, po_number, status, created_at,
         customers(company_name),
         sales_order_items(id, qty)`,
      )
      .not('status', 'in', '("Cancelled","Canceled","Completed")')
      .order('created_at', { ascending: false })
      .limit(300);

    if (soErr) throw soErr;
    const candidateSOs = sos ?? [];
    if (candidateSOs.length === 0) {
      return { success: true, data: [] };
    }

    const soIds = candidateSOs.map((s) => s.id);
    const { data: deliveredRows, error: doErr } = await supabase
      .from('delivery_order_items')
      .select('so_item_id, qty_delivered, delivery_orders!inner(so_id)')
      .in('delivery_orders.so_id', soIds);

    if (doErr) throw doErr;

    const deliveredByItem = new Map<string, number>();
    for (const row of deliveredRows ?? []) {
      if (!row.so_item_id) continue;
      deliveredByItem.set(
        row.so_item_id,
        (deliveredByItem.get(row.so_item_id) ?? 0) +
          Number(row.qty_delivered ?? 0),
      );
    }

    const result: DeliverableSalesOrderOption[] = [];
    for (const so of candidateSOs) {
      const custRel = Array.isArray(so.customers)
        ? so.customers[0]
        : so.customers;
      const items = Array.isArray(so.sales_order_items)
        ? so.sales_order_items
        : [];

      let remainingItemsCount = 0;
      let remainingQtyTotal = 0;
      let orderedQtyTotal = 0;

      for (const it of items) {
        const ordered = Number(it.qty ?? 0);
        const delivered = deliveredByItem.get(it.id) ?? 0;
        const rem = Math.max(0, ordered - delivered);
        orderedQtyTotal += ordered;
        if (rem > 0) {
          remainingItemsCount += 1;
          remainingQtyTotal += rem;
        }
      }

      if (remainingQtyTotal > 0) {
        result.push({
          so_id: so.id,
          so_number: so.so_number,
          po_number: so.po_number,
          customer_name: custRel?.company_name ?? '-',
          so_date: so.created_at,
          remaining_items_count: remainingItemsCount,
          remaining_qty_total: remainingQtyTotal,
          ordered_qty_total: orderedQtyTotal,
        });
      }
    }

    return { success: true, data: result };
  } catch (err) {
    return { success: false, error: getErrorMessage(err) };
  }
}
