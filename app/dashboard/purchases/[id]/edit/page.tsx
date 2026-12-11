import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import EditPurchaseClient from './EditPurchaseClient';

export const dynamic = 'force-dynamic';

export default async function EditPurchasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profile?.role?.toLowerCase() !== 'superadmin') {
    redirect(`/dashboard/purchases/${id}`);
  }

  const [{ data: purchase }, { data: items }, { data: vendors }, { data: products }] =
    await Promise.all([
      supabase
        .from('purchases')
        .select(
          'id, vendor_id, so_id, purchase_date, vendor_invoice_no, subtotal, ppn_rate, ppn_amount, grand_total, notes, sales_orders(so_number, customers(company_name))',
        )
        .eq('id', id)
        .single(),
      supabase
        .from('purchase_items')
        .select(
          'id, product_id, so_item_id, qty, unit_price, total_price, products(part_code, part_name, unit, remark)',
        )
        .eq('purchase_id', id),
      supabase
        .from('vendors')
        .select('id, name, is_active, payment_terms')
        .order('name', { ascending: true }),
      supabase
        .from('products')
        .select('id, part_code, part_name, unit, remark')
        .order('part_code', { ascending: true })
        .limit(5000),
    ]);

  if (!purchase) notFound();

  const soRel = Array.isArray(purchase.sales_orders)
    ? purchase.sales_orders[0]
    : purchase.sales_orders;
  const custRel = soRel?.customers
    ? Array.isArray(soRel.customers)
      ? soRel.customers[0]
      : soRel.customers
    : null;

  const initialItems = (items ?? []).map((it) => {
    const prod = Array.isArray(it.products) ? it.products[0] : it.products;
    return {
      id: it.id,
      product_id: it.product_id,
      so_item_id: it.so_item_id,
      part_code: prod?.part_code ?? '',
      part_name: prod?.part_name ?? '',
      unit: prod?.unit ?? 'PCS',
      remark: prod?.remark ?? null,
      qty: Number(it.qty ?? 1),
      unit_price: Number(it.unit_price ?? 0),
    };
  });

  return (
    <EditPurchaseClient
      purchase={{
        id: purchase.id,
        vendor_id: purchase.vendor_id,
        so_id: purchase.so_id,
        so_number: soRel?.so_number ?? null,
        customer_name: custRel?.company_name ?? null,
        purchase_date: purchase.purchase_date,
        vendor_invoice_no: purchase.vendor_invoice_no ?? '',
        notes: purchase.notes ?? '',
        ppn_rate: Number(purchase.ppn_rate ?? 0),
        grand_total: Number(purchase.grand_total ?? 0),
      }}
      initialItems={initialItems}
      vendors={vendors ?? []}
      products={products ?? []}
    />
  );
}
