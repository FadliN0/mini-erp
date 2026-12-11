'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireSuperAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
import { isValidISODate } from '@/lib/invoice-terms';

type ActionResult = { success: boolean; error?: string };

function revalidateDoRelatedPaths(doId: string, soId?: string | null) {
  revalidatePath(`/dashboard/delivery-orders/${doId}`);
  revalidatePath('/dashboard/delivery-orders');
  if (soId) revalidatePath(`/dashboard/sales-orders/${soId}`);
  revalidatePath('/dashboard/sales-orders');
  revalidatePath('/dashboard/monitoring');
  revalidatePath('/dashboard/reports');
  revalidatePath('/dashboard');
}

/**
 * Khusus Superadmin: Koreksi tanggal Surat Jalan (delivery_date).
 */
export async function updateDeliveryOrderDateSuperAdminAction(
  doId: string,
  deliveryDate: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanDate = deliveryDate?.trim();
    if (!isValidISODate(cleanDate)) {
      throw new Error('Format tanggal surat jalan tidak valid.');
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('delivery_orders')
      .select('id, so_id')
      .eq('id', doId)
      .single();

    if (fetchErr || !existing) throw new Error('Surat Jalan (DO) tidak ditemukan.');

    const { error: updErr } = await supabase
      .from('delivery_orders')
      .update({ delivery_date: cleanDate })
      .eq('id', doId);

    if (updErr) throw updErr;

    revalidateDoRelatedPaths(doId, existing.so_id);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Hapus Surat Jalan (DO) yang salah dibuat beserta item-itemnya,
 * lalu sinkronkan ulang status Sales Order terkait (Completed -> Processing / Open).
 */
export async function deleteDeliveryOrderSuperAdminAction(
  doId: string,
): Promise<{ success: boolean; soId?: string | null; error?: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const { data: existing, error: fetchErr } = await supabase
      .from('delivery_orders')
      .select('id, do_number, so_id')
      .eq('id', doId)
      .single();

    if (fetchErr || !existing) throw new Error('Surat Jalan (DO) tidak ditemukan.');

    // 1. Hapus rincian item DO terlebih dahulu agar aman terhadap FK
    const { error: delItemsErr } = await supabase
      .from('delivery_order_items')
      .delete()
      .eq('do_id', doId);

    if (delItemsErr) throw delItemsErr;

    // 2. Hapus header DO
    const { error: delDoErr } = await supabase
      .from('delivery_orders')
      .delete()
      .eq('id', doId);

    if (delDoErr) throw delDoErr;

    // 3. Sinkronkan status Sales Order terkait berdasarkan sisa DO yang tersisa
    if (existing.so_id) {
      const [{ data: so }, { data: soItems }, { data: remainingDos }] =
        await Promise.all([
          supabase
            .from('sales_orders')
            .select('id, status')
            .eq('id', existing.so_id)
            .single(),
          supabase
            .from('sales_order_items')
            .select('id, qty')
            .eq('so_id', existing.so_id),
          supabase
            .from('delivery_orders')
            .select('id')
            .eq('so_id', existing.so_id),
        ]);

      if (so && so.status !== 'Cancelled') {
        const remainingDoIds = (remainingDos ?? []).map((d) => d.id);
        let nextSoStatus = so.status ?? 'Open';

        if (remainingDoIds.length === 0) {
          // Tidak ada DO tersisa -> jika sebelumnya Completed, turunkan ke Open
          if (so.status === 'Completed') {
            nextSoStatus = 'Open';
          }
        } else {
          const { data: remItems } = await supabase
            .from('delivery_order_items')
            .select('so_item_id, qty_delivered')
            .in('do_id', remainingDoIds);

          const deliveredMap = new Map<string, number>();
          for (const item of remItems ?? []) {
            deliveredMap.set(
              item.so_item_id,
              (deliveredMap.get(item.so_item_id) ?? 0) + Number(item.qty_delivered || 0),
            );
          }

          const allFulfilled =
            (soItems ?? []).length > 0 &&
            (soItems ?? []).every(
              (si) => (deliveredMap.get(si.id) ?? 0) >= Number(si.qty || 0),
            );

          nextSoStatus = allFulfilled ? 'Completed' : 'Processing';
        }

        if (nextSoStatus !== so.status) {
          await supabase
            .from('sales_orders')
            .update({ status: nextSoStatus })
            .eq('id', existing.so_id);
        }
      }
    }

    revalidateDoRelatedPaths(doId, existing.so_id);
    return { success: true, soId: existing.so_id };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
