// app/dashboard/delivery-orders/page.tsx
import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  buildDeliveredQtyMap,
  isOrderDeliveryPartial,
  type DeliveredQtyRow,
} from '@/lib/delivery-status';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import DeliveryOrderListClient from './DeliveryOrderClient';

export const dynamic = 'force-dynamic';

type DeliveryOrderSearchParams = {
  q?: string;
  customer?: string;
  page?: string;
  pageSize?: string;
};

export default async function DeliveryOrderListPage({
  searchParams,
}: {
  searchParams: Promise<DeliveryOrderSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);

  const q = sanitizeSearchPattern(sp.q);
  const customerId = (sp.customer ?? '').trim();

  // Ambil opsi customer, role user, serta SO filter bila customer/q aktif
  const [customersRes, userRes, custSoRes, searchCustRes, searchSoRes] =
    await Promise.all([
      supabase
        .from('customers')
        .select('id, company_name')
        .order('company_name', { ascending: true }),
      supabase.auth.getUser(),
      customerId
        ? supabase
            .from('sales_orders')
            .select('id')
            .eq('customer_id', customerId)
        : Promise.resolve({ data: null as { id: string }[] | null }),
      q
        ? supabase
            .from('customers')
            .select('id')
            .ilike('company_name', `%${q}%`)
        : Promise.resolve({ data: [] as { id: string }[] }),
      q
        ? supabase
            .from('sales_orders')
            .select('id')
            .ilike('so_number', `%${q}%`)
        : Promise.resolve({ data: [] as { id: string }[] }),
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

  // Jika q cocok dengan customer, cari juga SO milik customer tersebut
  let searchMatchedSoIds = (searchSoRes.data ?? []).map((s) => s.id);
  const matchedCustIds = (searchCustRes.data ?? []).map((c) => c.id);
  if (q && matchedCustIds.length > 0) {
    const { data: soByCust } = await supabase
      .from('sales_orders')
      .select('id')
      .in('customer_id', matchedCustIds);
    searchMatchedSoIds = Array.from(
      new Set([...searchMatchedSoIds, ...(soByCust ?? []).map((s) => s.id)]),
    );
  }

  let impossibleEmpty = false;
  let query = supabase.from('delivery_orders').select(
    `
      *,
      customer_addresses ( site_code, site_name, complete_address ),
      sales_orders (
        so_number,
        customer_id,
        customer_addresses ( site_code, site_name, complete_address ),
        customers ( company_name ),
        sales_order_items ( id, qty )
      ),
      delivery_order_items ( qty_delivered, so_item_id )
    `,
    { count: 'exact' },
  );

  if (customerId) {
    const allowedSoIds = (custSoRes.data ?? []).map((s) => s.id);
    if (allowedSoIds.length === 0) {
      impossibleEmpty = true;
    } else {
      query = query.in('so_id', allowedSoIds);
    }
  }

  if (q && !impossibleEmpty) {
    if (searchMatchedSoIds.length > 0) {
      query = query.or(
        `do_number.ilike.%${q}%,so_id.in.(${searchMatchedSoIds.join(',')})`,
      );
    } else {
      query = query.ilike('do_number', `%${q}%`);
    }
  }

  let rows: NonNullable<Awaited<typeof query>['data']> = [];
  let totalCount = 0;

  if (!impossibleEmpty) {
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) console.error('Gagal memuat data DO:', error.message);
    rows = data ?? [];
    totalCount = count ?? 0;
  }

  // Samakan definisi Partial/Completed dengan halaman detail DO:
  // tarik akumulasi delivery_order_items lintas SEMUA DO milik SO pada halaman aktif.
  const pageSoIds = Array.from(
    new Set(rows.map((r) => r.so_id).filter((id): id is string => Boolean(id))),
  );
  const deliveredMapBySo = new Map<string, Record<string, number>>();

  if (pageSoIds.length > 0) {
    const { data: allDoItemsForPageSOs } = await supabase
      .from('delivery_order_items')
      .select('so_item_id, qty_delivered, delivery_orders!inner(so_id)')
      .in('delivery_orders.so_id', pageSoIds);

    const grouped = new Map<string, DeliveredQtyRow[]>();
    for (const item of allDoItemsForPageSOs ?? []) {
      const doRel = Array.isArray(item.delivery_orders)
        ? item.delivery_orders[0]
        : item.delivery_orders;
      const soId = doRel?.so_id;
      if (!soId) continue;
      const list = grouped.get(soId) ?? [];
      list.push({
        so_item_id: item.so_item_id,
        qty_delivered: item.qty_delivered,
      });
      grouped.set(soId, list);
    }

    grouped.forEach((list, soId) => {
      deliveredMapBySo.set(soId, buildDeliveredQtyMap(list));
    });
  }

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

  const customerOptions = (customersRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.company_name,
  }));

  return (
    <Suspense fallback={null}>
      <DeliveryOrderListClient
        initialOrders={initialOrders}
        totalCount={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        customerOptions={customerOptions}
        userRole={userRole}
      />
    </Suspense>
  );
}
