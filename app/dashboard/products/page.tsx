import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import ProductClient from './ProductClient';

export const dynamic = 'force-dynamic';

export default async function ProductsPage() {
  const supabase = await createClient();

  const [{ data: products }, { data: purchaseItems, error: purchaseError }, userRes] =
    await Promise.all([
      supabase
        .from('products')
        .select('*')
        .order('part_code', { ascending: true })
        .limit(5000),
      IS_PURCHASING_ENABLED
        ? supabase
            .from('purchase_items')
            .select('product_id, unit_price, purchases(purchase_date, created_at)')
        : Promise.resolve({ data: null, error: null }),
      supabase.auth.getUser(),
    ]);

  let userRole: string | null = null;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  const lastPurchasePrices: Record<string, number> = {};

  if (!purchaseError && purchaseItems) {
    const latestMeta: Record<
      string,
      { purchaseDate: string; createdAt: string; unitPrice: number }
    > = {};

    for (const row of purchaseItems) {
      const purchaseRel = Array.isArray(row.purchases)
        ? row.purchases[0]
        : row.purchases;
      if (!purchaseRel?.purchase_date) continue;

      const dateStr = purchaseRel.purchase_date;
      const createdAtStr = purchaseRel.created_at ?? '';
      const existing = latestMeta[row.product_id];

      const isNewer =
        !existing ||
        dateStr > existing.purchaseDate ||
        (dateStr === existing.purchaseDate &&
          createdAtStr > existing.createdAt);

      if (isNewer) {
        latestMeta[row.product_id] = {
          purchaseDate: dateStr,
          createdAt: createdAtStr,
          unitPrice: Number(row.unit_price),
        };
      }
    }

    for (const [productId, meta] of Object.entries(latestMeta)) {
      lastPurchasePrices[productId] = meta.unitPrice;
    }
  }

  return (
    <ProductClient
      initialProducts={products || []}
      lastPurchasePrices={lastPurchasePrices}
      userRole={userRole}
    />
  );
}
