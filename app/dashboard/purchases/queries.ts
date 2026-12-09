import type { createClient } from '@/lib/supabaseServer';

type ServerClient = Awaited<ReturnType<typeof createClient>>;

// Ringkasan "sudah dibeli" per item SO: total qty dari seluruh pembelian + nama vendornya
export type SoPurchasedMap = Record<
  string,
  { qty: number; vendors: string[] }
>;

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function getSoPurchasedMap(
  supabase: ServerClient,
  soId: string,
): Promise<SoPurchasedMap> {
  const { data, error } = await supabase
    .from('purchase_items')
    .select('so_item_id, qty, purchases!inner(so_id, vendors(name))')
    .eq('purchases.so_id', soId)
    .not('so_item_id', 'is', null);

  if (error) throw error;

  const result: SoPurchasedMap = {};
  for (const row of data ?? []) {
    if (!row.so_item_id) continue;
    const purchase = one(row.purchases);
    const vendor = one(purchase?.vendors);
    const entry = result[row.so_item_id] ?? { qty: 0, vendors: [] };
    entry.qty += Number(row.qty ?? 0);
    if (vendor?.name && !entry.vendors.includes(vendor.name)) {
      entry.vendors.push(vendor.name);
    }
    result[row.so_item_id] = entry;
  }
  return result;
}
