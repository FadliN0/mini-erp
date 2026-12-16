import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import SalesOrderClient from './SalesOrderClient';

export const dynamic = 'force-dynamic';

type SalesOrderSearchParams = {
  q?: string;
  kirim?: string;
  tagih?: string;
  beli?: string;
  customer?: string;
  page?: string;
  pageSize?: string;
};

export default async function SalesOrderListPage({
  searchParams,
}: {
  searchParams: Promise<SalesOrderSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);

  const q = sanitizeSearchPattern(sp.q);
  const kirim = (sp.kirim ?? '').trim();
  const tagih = (sp.tagih ?? '').trim();
  const beli = (sp.beli ?? '').trim();
  const customerId = (sp.customer ?? '').trim();

  // Ambil opsi customer, role user, serta indeks bantu HANYA bila filter terkait aktif
  const [
    customersRes,
    userRes,
    matchedCustRes,
    doSoIdsRes,
    invSoIdsRes,
    purchaseSoIdsRes,
    deliveryOnlyLinksRes,
  ] = await Promise.all([
    supabase
      .from('customers')
      .select('id, company_name')
      .order('company_name', { ascending: true }),
    supabase.auth.getUser(),
    q
      ? supabase
          .from('customers')
          .select('id')
          .ilike('company_name', `%${q}%`)
      : Promise.resolve({ data: [] as { id: string }[] }),
    kirim === 'belum' || kirim === 'proses'
      ? supabase.from('delivery_orders').select('so_id')
      : Promise.resolve({ data: null as { so_id: string }[] | null }),
    tagih === 'belum' || tagih === 'sudah'
      ? supabase
          .from('invoices')
          .select('so_id')
          .not('status', 'in', '("Cancelled","Canceled")')
          .is('canceled_at', null)
      : Promise.resolve({ data: null as { so_id: string }[] | null }),
    supabase
      .from('purchases')
      .select('so_id')
      .not('so_id', 'is', null),
    supabase
      .from('sales_orders')
      .select('id, reference_so_id')
      .eq('is_delivery_only', true)
      .not('reference_so_id', 'is', null),
  ]);

  // Penyatuan status pembelian antara SO Delivery-Only dan SO referensinya
  const rawPurchasedSoIds = new Set(
    (purchaseSoIdsRes.data ?? [])
      .map((p) => p.so_id)
      .filter((id): id is string => Boolean(id)),
  );
  const childrenByRefSo = new Map<string, string[]>();
  for (const link of deliveryOnlyLinksRes.data ?? []) {
    if (!link.reference_so_id) continue;
    const list = childrenByRefSo.get(link.reference_so_id) ?? [];
    list.push(link.id);
    childrenByRefSo.set(link.reference_so_id, list);
  }
  const unifiedPurchasedSoIdSet = new Set<string>(rawPurchasedSoIds);
  for (const [refSoId, childIds] of childrenByRefSo.entries()) {
    const groupIds = [refSoId, ...childIds];
    if (groupIds.some((gid) => rawPurchasedSoIds.has(gid))) {
      for (const gid of groupIds) unifiedPurchasedSoIdSet.add(gid);
    }
  }
  const unifiedPurchasedSoIds = Array.from(unifiedPurchasedSoIdSet);

  let userRole: string | null = null;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  let impossibleEmpty = false;
  let query = supabase.from('sales_orders').select(
    `*,
    customers ( company_name ),
    customer_addresses ( site_code, site_name, complete_address ),
    delivery_orders ( id ),
    invoices!invoices_so_id_fkey ( id, status, canceled_at ),
    purchases ( id )`,
    { count: 'exact' },
  );

  if (customerId) {
    query = query.eq('customer_id', customerId);
  }

  if (q) {
    const matchedIds = (matchedCustRes.data ?? []).map((c) => c.id);
    if (matchedIds.length > 0) {
      query = query.or(
        `so_number.ilike.%${q}%,po_number.ilike.%${q}%,customer_id.in.(${matchedIds.join(',')})`,
      );
    } else {
      query = query.or(`so_number.ilike.%${q}%,po_number.ilike.%${q}%`);
    }
  }

  if (kirim === 'selesai') {
    query = query.eq('status', 'Completed');
  } else if (kirim === 'belum') {
    query = query.not('status', 'in', '("Cancelled","Canceled","Completed")');
    const soIdsWithDo = Array.from(
      new Set((doSoIdsRes.data ?? []).map((d) => d.so_id).filter(Boolean)),
    );
    if (soIdsWithDo.length > 0) {
      query = query.not('id', 'in', `(${soIdsWithDo.join(',')})`);
    }
  } else if (kirim === 'proses') {
    query = query.not('status', 'in', '("Cancelled","Canceled","Completed")');
    const soIdsWithDo = Array.from(
      new Set((doSoIdsRes.data ?? []).map((d) => d.so_id).filter(Boolean)),
    );
    if (soIdsWithDo.length === 0) {
      impossibleEmpty = true;
    } else {
      query = query.in('id', soIdsWithDo);
    }
  }

  if (tagih === 'sudah') {
    const soIdsWithInv = Array.from(
      new Set((invSoIdsRes.data ?? []).map((i) => i.so_id).filter(Boolean)),
    );
    if (soIdsWithInv.length === 0) {
      impossibleEmpty = true;
    } else {
      query = query.in('id', soIdsWithInv);
    }
  } else if (tagih === 'belum') {
    const soIdsWithInv = Array.from(
      new Set((invSoIdsRes.data ?? []).map((i) => i.so_id).filter(Boolean)),
    );
    if (soIdsWithInv.length > 0) {
      query = query.not('id', 'in', `(${soIdsWithInv.join(',')})`);
    }
    query = query.eq('is_delivery_only', false).gt('grand_total', 0);
  } else if (tagih === 'tidak_ditagih') {
    query = query.not('status', 'in', '("Cancelled","Canceled")');
    const soIdsWithInv = Array.from(
      new Set((invSoIdsRes.data ?? []).map((i) => i.so_id).filter(Boolean)),
    );
    if (soIdsWithInv.length > 0) {
      query = query.not('id', 'in', `(${soIdsWithInv.join(',')})`);
    }
    query = query.or('is_delivery_only.eq.true,grand_total.eq.0');
  }

  if (beli === 'sudah') {
    if (unifiedPurchasedSoIds.length === 0) {
      impossibleEmpty = true;
    } else {
      query = query.in('id', unifiedPurchasedSoIds);
    }
  } else if (beli === 'belum') {
    // Selaras dengan definisi Monitoring: SO aktif (belum Completed/Cancelled) yang belum punya pembelian terkait
    query = query.not('status', 'in', '("Cancelled","Canceled","Completed")');
    if (unifiedPurchasedSoIds.length > 0) {
      query = query.not('id', 'in', `(${unifiedPurchasedSoIds.join(',')})`);
    }
  }

  let salesOrders: Array<
    NonNullable<Awaited<typeof query>['data']>[number] & {
      hasInvoice: boolean;
      hasPurchase: boolean;
    }
  > = [];
  let totalCount = 0;

  if (!impossibleEmpty) {
    const { data: rows, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    salesOrders = (rows || []).map((so) => ({
      ...so,
      hasInvoice: (so.invoices || []).some(
        (inv) =>
          !inv.canceled_at &&
          inv.status !== 'Cancelled' &&
          inv.status !== 'Canceled',
      ),
      hasPurchase:
        (so.purchases || []).length > 0 || unifiedPurchasedSoIdSet.has(so.id),
    }));
    totalCount = count ?? 0;
  }

  const customerOptions = (customersRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.company_name,
  }));

  return (
    <Suspense fallback={null}>
      <SalesOrderClient
        salesOrders={salesOrders}
        totalCount={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        customerOptions={customerOptions}
        userRole={userRole}
      />
    </Suspense>
  );
}
