// app/dashboard/delivery-orders/page.tsx
import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  buildDeliveredQtyMap,
  isOrderDeliveryPartial,
  type DeliveredQtyRow,
} from '@/lib/delivery-status';
import DeliveryOrderListClient from './DeliveryOrderClient';

export const dynamic = 'force-dynamic';

export default async function DeliveryOrderListPage() {
  const supabase = await createClient();

  const [{ data, error }, userRes] = await Promise.all([
    supabase
      .from('delivery_orders')
      .select(`
      *,
      sales_orders (
        so_number,
        customer_id,
        customers ( company_name ),
        sales_order_items ( id, qty )
      ),
      delivery_order_items ( qty_delivered, so_item_id )
    `)
      .order('created_at', { ascending: false }),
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

  if (error) console.error('Gagal memuat data DO:', error.message);

  // Samakan definisi Partial/Completed dengan halaman detail DO:
  // akumulasi qty_delivered dari SELURUH DO milik Sales Order yang sama.
  const rows = data || [];
  const deliveredRowsBySo = new Map<string, DeliveredQtyRow[]>();
  for (const doItem of rows) {
    if (!doItem.so_id) continue;
    const bucket = deliveredRowsBySo.get(doItem.so_id) ?? [];
    for (const doi of doItem.delivery_order_items || []) {
      bucket.push(doi);
    }
    deliveredRowsBySo.set(doItem.so_id, bucket);
  }

  const deliveredMapBySo = new Map<string, Record<string, number>>();
  deliveredRowsBySo.forEach((deliveredList, soId) => {
    deliveredMapBySo.set(soId, buildDeliveredQtyMap(deliveredList));
  });

  const initialOrders = rows.map((doItem) => {
    const soItems = doItem.sales_orders?.sales_order_items || [];
    const deliveredMap = doItem.so_id
      ? deliveredMapBySo.get(doItem.so_id) ?? {}
      : buildDeliveredQtyMap(doItem.delivery_order_items || []);
    const isPartial = isOrderDeliveryPartial(soItems, deliveredMap);

    return {
      ...doItem,
      calculatedStatus: (isPartial ? 'Partial' : 'Completed') as
        | 'Partial'
        | 'Completed',
    };
  });

  return (
    <Suspense fallback={null}>
      <DeliveryOrderListClient initialOrders={initialOrders} userRole={userRole} />
    </Suspense>
  );
}
