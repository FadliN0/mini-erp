import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import ProductDetailClient, {
  type ProductPurchaseHistoryRow,
  type ProductSalesHistoryRow,
} from './ProductDetailClient';

export const dynamic = 'force-dynamic';

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [prodRes, subcodesRes, purchaseItemsRes, soItemsRes, userRes] =
    await Promise.all([
      supabase.from('products').select('*').eq('id', id).single(),
      supabase
        .from('product_subcodes')
        .select('id, product_id, sub_code, created_at')
        .eq('product_id', id)
        .order('sub_code', { ascending: true }),
      supabase
        .from('purchase_items')
        .select(
          `id, qty, unit_price, total_price,
           purchases!inner(id, purchase_date, vendor_invoice_no, created_at, vendor_id, so_id,
             vendors(id, name),
             sales_orders(id, so_number))`,
        )
        .eq('product_id', id)
        .limit(200),
      supabase
        .from('sales_order_items')
        .select(
          `id, qty, unit_price, discount, total_price,
           sales_orders!inner(id, so_number, po_number, status, created_at, customer_id,
             customers(id, company_name, logo_path))`,
        )
        .eq('product_id', id)
        .limit(200),
      supabase.auth.getUser(),
    ]);

  if (!prodRes.data) {
    notFound();
  }

  const product = prodRes.data;
  let userRole: string | null = null;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  // Normalisasi & urutkan riwayat pembelian (terbaru lebih dulu)
  const purchaseHistory: ProductPurchaseHistoryRow[] = (
    purchaseItemsRes.data ?? []
  )
    .map((row) => {
      const p = one(row.purchases);
      const v = one(p?.vendors);
      const so = one(p?.sales_orders);
      return {
        id: row.id,
        purchase_id: p?.id ?? '',
        purchase_date: p?.purchase_date ?? '',
        created_at: p?.created_at ?? '',
        vendor_id: v?.id ?? p?.vendor_id ?? null,
        vendor_name: v?.name ?? 'Vendor Tidak Diketahui',
        vendor_invoice_no: p?.vendor_invoice_no ?? null,
        so_id: so?.id ?? p?.so_id ?? null,
        so_number: so?.so_number ?? null,
        qty: Number(row.qty ?? 0),
        unit_price: Number(row.unit_price ?? 0),
        total_price: Number(row.total_price ?? 0),
      };
    })
    .filter((r) => Boolean(r.purchase_id))
    .sort((a, b) => {
      if (b.purchase_date !== a.purchase_date) {
        return b.purchase_date.localeCompare(a.purchase_date);
      }
      return b.created_at.localeCompare(a.created_at);
    });

  // Normalisasi & urutkan riwayat penjualan (terbaru lebih dulu)
  const salesHistory: ProductSalesHistoryRow[] = (soItemsRes.data ?? [])
    .map((row) => {
      const so = one(row.sales_orders);
      const cust = one(so?.customers);
      return {
        id: row.id,
        so_id: so?.id ?? '',
        so_number: so?.so_number ?? '-',
        po_number: so?.po_number ?? null,
        status: so?.status ?? null,
        so_date: so?.created_at ?? '',
        customer_id: cust?.id ?? so?.customer_id ?? null,
        customer_name: cust?.company_name ?? '-',
        customer_logo_path: cust?.logo_path ?? null,
        qty: Number(row.qty ?? 0),
        unit_price: Number(row.unit_price ?? 0),
        discount: Number(row.discount ?? 0),
        total_price: Number(row.total_price ?? 0),
      };
    })
    .filter((r) => Boolean(r.so_id))
    .sort((a, b) => b.so_date.localeCompare(a.so_date));

  return (
    <ProductDetailClient
      product={product}
      userRole={userRole}
      initialSubcodes={subcodesRes.data ?? []}
      purchaseHistory={purchaseHistory}
      salesHistory={salesHistory}
    />
  );
}
