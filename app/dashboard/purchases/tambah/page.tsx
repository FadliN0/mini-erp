import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import { todayJakartaISO } from '@/lib/invoice-terms';
import { getSoPurchasedMap, type SoPurchasedMap } from '../queries';
import CreatePurchaseClient, {
  type SalesOrderOption,
} from './CreatePurchaseClient';

export const dynamic = 'force-dynamic';

export default async function AddPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ vendor_id?: string; so_id?: string }>;
}) {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const { vendor_id, so_id } = await searchParams;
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
  const role = profile?.role?.toLowerCase() ?? '';
  if (role !== 'admin' && role !== 'superadmin') {
    redirect('/dashboard/purchases');
  }

  const [{ data: vendors }, { data: products }, { data: salesOrders }] =
    await Promise.all([
      supabase
        .from('vendors')
        .select('id, name, payment_terms')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('products')
        .select('id, part_code, part_name, unit, remark')
        .order('part_code', { ascending: true })
        .limit(5000),
      supabase
        .from('sales_orders')
        .select(
          'id, so_number, po_number, status, customers(company_name), sales_order_items(id, product_id, qty, part_code, part_name, unit, remark)',
        )
        .neq('status', 'Cancelled')
        .order('created_at', { ascending: false })
        .limit(500),
    ]);

  const activeVendors = vendors ?? [];
  const defaultVendorId =
    vendor_id && activeVendors.some((v) => v.id === vendor_id)
      ? vendor_id
      : '';

  const soOptions: SalesOrderOption[] = (salesOrders ?? []).map((so) => {
    const cust = Array.isArray(so.customers) ? so.customers[0] : so.customers;
    const rawItems = Array.isArray(so.sales_order_items)
      ? so.sales_order_items
      : [];

    return {
      id: so.id,
      so_number: so.so_number,
      po_number: so.po_number,
      status: so.status,
      customer_name: cust?.company_name ?? '-',
      items: rawItems.map((it) => ({
        so_item_id: it.id,
        product_id: it.product_id,
        qty: Number(it.qty ?? 1),
        part_code: it.part_code,
        part_name: it.part_name,
        unit: it.unit,
        remark: it.remark,
      })),
    };
  });

  // Jika dibuka dari tombol "+ Catat Pembelian" di halaman detail SO, kunci SO tersebut
  let lockedSO: SalesOrderOption | null = null;
  if (so_id) {
    lockedSO = soOptions.find((s) => s.id === so_id) ?? null;

    // Fallback bila SO yang diminta tidak termasuk 500 terbaru
    if (!lockedSO) {
      const { data: specificSO } = await supabase
        .from('sales_orders')
        .select(
          'id, so_number, po_number, status, customers(company_name), sales_order_items(id, product_id, qty, part_code, part_name, unit, remark)',
        )
        .eq('id', so_id)
        .maybeSingle();

      if (specificSO) {
        const cust = Array.isArray(specificSO.customers)
          ? specificSO.customers[0]
          : specificSO.customers;
        const rawItems = Array.isArray(specificSO.sales_order_items)
          ? specificSO.sales_order_items
          : [];
        lockedSO = {
          id: specificSO.id,
          so_number: specificSO.so_number,
          po_number: specificSO.po_number,
          status: specificSO.status,
          customer_name: cust?.company_name ?? '-',
          items: rawItems.map((it) => ({
            so_item_id: it.id,
            product_id: it.product_id,
            qty: Number(it.qty ?? 1),
            part_code: it.part_code,
            part_name: it.part_name,
            unit: it.unit,
            remark: it.remark,
          })),
        };
      }
    }
  }

  let lockedPurchased: SoPurchasedMap = {};
  if (lockedSO) {
    try {
      lockedPurchased = await getSoPurchasedMap(supabase, lockedSO.id);
    } catch {
      lockedPurchased = {};
    }
  }

  return (
    <CreatePurchaseClient
      vendors={activeVendors}
      products={products ?? []}
      salesOrders={soOptions}
      lockedSO={lockedSO}
      lockedPurchased={lockedPurchased}
      defaultDate={todayJakartaISO()}
      defaultVendorId={defaultVendorId}
    />
  );
}
