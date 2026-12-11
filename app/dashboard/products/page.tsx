import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import ProductClient from './ProductClient';

export const dynamic = 'force-dynamic';

type ProductSearchParams = {
  q?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<ProductSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);
  const q = sanitizeSearchPattern(sp.q);
  const status = sp.status ?? 'all';

  let query = supabase.from('products').select('*', { count: 'exact' });
  if (status === 'active') {
    query = query.eq('is_active', true);
  } else if (status === 'inactive') {
    query = query.eq('is_active', false);
  }
  if (q) {
    query = query.or(
      `part_code.ilike.%${q}%,part_name.ilike.%${q}%,remark.ilike.%${q}%`,
    );
  }

  const [{ data: products, count }, activeCountRes, userRes] = await Promise.all([
    query
      .order('is_active', { ascending: false })
      .order('part_code', { ascending: true })
      .range(from, to),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true),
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

  const pageProducts = products ?? [];
  const pageProductIds = pageProducts.map((p) => p.id);
  const lastPurchasePrices: Record<string, number> = {};

  // Tarik harga beli terakhir HANYA untuk produk di halaman aktif
  if (pageProductIds.length > 0) {
    const { data: purchaseItems, error: purchaseError } = await supabase
      .from('purchase_items')
      .select('product_id, unit_price, purchases(purchase_date, created_at)')
      .in('product_id', pageProductIds);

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
  }

  return (
    <Suspense fallback={null}>
      <ProductClient
        initialProducts={pageProducts}
        totalCount={count ?? 0}
        activeCount={activeCountRes.count ?? 0}
        pageIndex={pageIndex}
        pageSize={pageSize}
        lastPurchasePrices={lastPurchasePrices}
        userRole={userRole}
      />
    </Suspense>
  );
}
