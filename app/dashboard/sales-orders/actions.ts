'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';

export async function deleteSalesOrderAction(
  id: string,
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const [
      { count: doCount, error: doErr },
      { count: invCount, error: invErr },
      { count: poCount, error: poErr },
    ] = await Promise.all([
      supabase
        .from('delivery_orders')
        .select('id', { count: 'exact', head: true })
        .eq('so_id', id),
      supabase
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .eq('so_id', id),
      supabase
        .from('purchases')
        .select('id', { count: 'exact', head: true })
        .eq('so_id', id),
    ]);

    if (doErr) throw doErr;
    if (invErr) throw invErr;
    if (poErr) throw poErr;

    const blockers: string[] = [];
    if ((doCount ?? 0) > 0) blockers.push(`${doCount} Surat Jalan (DO)`);
    if ((invCount ?? 0) > 0) blockers.push(`${invCount} Invoice`);
    if ((poCount ?? 0) > 0) blockers.push(`${poCount} Pembelian (PO)`);

    if (blockers.length > 0) {
      return {
        success: false,
        error: `Sales Order tidak dapat dihapus karena masih terhubung dengan ${blockers.join(', ')}.`,
      };
    }

    const { error } = await supabase.from('sales_orders').delete().eq('id', id);
    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/dashboard/sales-orders');
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}