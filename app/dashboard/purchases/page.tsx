import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import PurchaseClient, { type PurchaseListRow } from './PurchaseClient';

export const dynamic = 'force-dynamic';

type PurchaseSearchParams = {
  q?: string;
  vendor?: string;
  page?: string;
  pageSize?: string;
};

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<PurchaseSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);

  const q = sanitizeSearchPattern(sp.q);
  const vendorId = (sp.vendor ?? 'all').trim() || 'all';

  const [vendorsRes, userRes, matchedVendorsRes, matchedSoRes, matchedCustRes] =
    await Promise.all([
      supabase
        .from('vendors')
        .select('id, name')
        .order('name', { ascending: true }),
      supabase.auth.getUser(),
      q
        ? supabase.from('vendors').select('id').ilike('name', `%${q}%`)
        : Promise.resolve({ data: [] as { id: string }[] }),
      q
        ? supabase
            .from('sales_orders')
            .select('id')
            .ilike('so_number', `%${q}%`)
        : Promise.resolve({ data: [] as { id: string }[] }),
      q
        ? supabase
            .from('customers')
            .select('id')
            .ilike('company_name', `%${q}%`)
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

  let matchedSoIds = (matchedSoRes.data ?? []).map((s) => s.id);
  const matchedCustIds = (matchedCustRes.data ?? []).map((c) => c.id);
  if (q && matchedCustIds.length > 0) {
    const { data: soByCust } = await supabase
      .from('sales_orders')
      .select('id')
      .in('customer_id', matchedCustIds);
    matchedSoIds = Array.from(
      new Set([...matchedSoIds, ...(soByCust ?? []).map((s) => s.id)]),
    );
  }

  let query = supabase.from('purchases').select(
    'id, vendor_id, so_id, purchase_date, vendor_invoice_no, subtotal, ppn_rate, ppn_amount, grand_total, recorded_by, created_at, vendors(id, name), sales_orders(id, so_number, customers(company_name))',
    { count: 'exact' },
  );

  if (vendorId && vendorId !== 'all') {
    query = query.eq('vendor_id', vendorId);
  }

  if (q) {
    const orParts = [
      `vendor_invoice_no.ilike.%${q}%`,
      `recorded_by.ilike.%${q}%`,
    ];
    const matchedVendorIds = (matchedVendorsRes.data ?? []).map((v) => v.id);
    if (matchedVendorIds.length > 0) {
      orParts.push(`vendor_id.in.(${matchedVendorIds.join(',')})`);
    }
    if (matchedSoIds.length > 0) {
      orParts.push(`so_id.in.(${matchedSoIds.join(',')})`);
    }
    query = query.or(orParts.join(','));
  }

  const { data: purchases, count } = await query
    .order('purchase_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, to);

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
    <Suspense fallback={null}>
      <PurchaseClient
        initialPurchases={rows}
        totalCount={count ?? 0}
        pageIndex={pageIndex}
        pageSize={pageSize}
        vendors={vendorsRes.data ?? []}
        userRole={userRole}
      />
    </Suspense>
  );
}
