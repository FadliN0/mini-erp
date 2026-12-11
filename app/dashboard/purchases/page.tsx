import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import PurchaseClient, { type PurchaseListRow } from './PurchaseClient';

export const dynamic = 'force-dynamic';

export default async function PurchasesPage() {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const supabase = await createClient();

  const [{ data: purchases }, { data: vendors }, userRes] = await Promise.all([
    supabase
      .from('purchases')
      .select(
        'id, vendor_id, so_id, purchase_date, vendor_invoice_no, subtotal, ppn_rate, ppn_amount, grand_total, recorded_by, created_at, vendors(id, name), sales_orders(id, so_number, customers(company_name))',
      )
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('vendors')
      .select('id, name')
      .order('name', { ascending: true }),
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

  const rows: PurchaseListRow[] = (purchases ?? []).map((p) => {
    const vendorRel = Array.isArray(p.vendors) ? p.vendors[0] : p.vendors;
    const soRel = Array.isArray(p.sales_orders)
      ? p.sales_orders[0]
      : p.sales_orders;
    const custRel = soRel?.customers
      ? Array.isArray(soRel.customers)
        ? soRel.customers[0]
        : soRel.customers
      : null;

    return {
      id: p.id,
      vendor_id: p.vendor_id,
      vendor_name: vendorRel?.name ?? '-',
      so_id: p.so_id,
      so_number: soRel?.so_number ?? null,
      customer_name: custRel?.company_name ?? null,
      purchase_date: p.purchase_date,
      vendor_invoice_no: p.vendor_invoice_no,
      subtotal: Number(p.subtotal ?? p.grand_total ?? 0),
      ppn_rate: Number(p.ppn_rate ?? 0),
      ppn_amount: Number(p.ppn_amount ?? 0),
      grand_total: Number(p.grand_total ?? 0),
      recorded_by: p.recorded_by,
    };
  });

  return (
    <PurchaseClient
      initialPurchases={rows}
      vendors={vendors ?? []}
      userRole={userRole}
    />
  );
}
