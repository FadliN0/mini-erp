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

  // Bila ada kata kunci pencarian, cocokkan juga terhadap tabel product_subcodes
  let matchedSubcodeProductIds: string[] = [];
  if (q) {
    const { data: scMatches } = await supabase
      .from('product_subcodes')
      .select('product_id')
      .ilike('sub_code', `%${q}%`);
    matchedSubcodeProductIds = Array.from(
      new Set((scMatches ?? []).map((r) => r.product_id).filter(Boolean)),
    );
  }

  let query = supabase.from('products').select('*', { count: 'exact' });
  if (status === 'active') {
    query = query.eq('is_active', true);
  } else if (status === 'inactive') {
    query = query.eq('is_active', false);
  }
  if (q) {
    const baseOr = `part_code.ilike.%${q}%,part_name.ilike.%${q}%,remark.ilike.%${q}%`;
    if (matchedSubcodeProductIds.length > 0) {
      query = query.or(
        `${baseOr},id.in.(${matchedSubcodeProductIds.join(',')})`,
      );
    } else {
      query = query.or(baseOr);
    }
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
  const subcodesByProduct: Record<string, string[]> = {};

  // Tarik harga beli terakhir & subcode HANYA untuk produk di halaman aktif
  if (pageProductIds.length > 0) {
    const [
      { data: purchaseItems, error: purchaseError },
      { data: subcodeRows },
    ] = await Promise.all([
      supabase
        .from('purchase_items')
        .select('product_id, unit_price, purchases(purchase_date, created_at)')
        .in('product_id', pageProductIds),
      supabase
        .from('product_subcodes')
        .select('product_id, sub_code')
        .in('product_id', pageProductIds)
        .order('sub_code', { ascending: true }),
    ]);

    for (const sc of subcodeRows ?? []) {
      const list = subcodesByProduct[sc.product_id] ?? [];
      list.push(sc.sub_code);
      subcodesByProduct[sc.product_id] = list;
    }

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
        subcodesByProduct={subcodesByProduct}
        userRole={userRole}
      />
    </Suspense>
  );
}
