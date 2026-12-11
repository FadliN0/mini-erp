'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { todayJakartaISO } from '@/lib/invoice-terms';
import { revalidatePath } from 'next/cache';

export async function createDeliveryOrderAction(
  so_id: string,
  address_id: string,
  items: Array<{ so_item_id: string; qty_delivered: number }>,
  delivery_date?: string,
) {
  await requireAdmin();
  const supabase = await createClient();

  const cleanDate =
    delivery_date && /^\d{4}-\d{2}-\d{2}$/.test(delivery_date.trim())
      ? delivery_date.trim()
      : todayJakartaISO();

  const { data, error } = await supabase.rpc('create_do_transaction', {
    p_so_id: so_id,
    p_address_id: address_id,
    p_delivery_date: cleanDate,
    p_items: items,
  });

  if (error) throw new Error(error.message || 'Gagal menyimpan Surat Jalan');

  revalidatePath('/dashboard/delivery-orders');
  revalidatePath(`/dashboard/sales-orders/${so_id}`);
  const result = data as {
    success: boolean;
    do_id: string;
    do_number: string;
  } | null;
  return { success: true, do_id: result?.do_id as string };
}
