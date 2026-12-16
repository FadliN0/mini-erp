import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import InvoiceClient from './InvoiceClient';

export const dynamic = 'force-dynamic';

type InvoiceSearchParams = {
  q?: string;
  status?: string;
  customer?: string;
  page?: string;
  pageSize?: string;
};

export default async function InvoiceListPage({
  searchParams,
}: {
  searchParams: Promise<InvoiceSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);

  const q = sanitizeSearchPattern(sp.q);
  const status = (sp.status ?? 'All').trim() || 'All';
  const customerId = (sp.customer ?? '').trim();
  const todayISO = todayJakartaISO();

  const [customersRes, userRes, overdueRes, matchedCustRes, matchedSoRes] =
    await Promise.all([
      supabase
        .from('customers')
        .select('id, company_name')
        .order('company_name', { ascending: true }),
      supabase.auth.getUser(),
      supabase
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .lt('due_date', todayISO)
        .not('status', 'in', '("Paid","Cancelled","Canceled")'),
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

  let query = supabase.from('invoices').select(
    '*, customers ( company_name ), sales_orders!invoices_so_id_fkey ( so_number, customer_addresses ( site_code, site_name, complete_address ) ), payments ( amount_paid )',
    { count: 'exact' },
  );

  if (customerId) {
    query = query.eq('customer_id', customerId);
  }

  if (status === 'Paid') {
    query = query.eq('status', 'Paid');
  } else if (status === 'Cancelled') {
    query = query.in('status', ['Cancelled', 'Canceled']);
  } else if (status === 'Overdue') {
    query = query
      .lt('due_date', todayISO)
      .not('status', 'in', '("Paid","Cancelled","Canceled")');
  } else if (status === 'Unpaid') {
    query = query
      .gte('due_date', todayISO)
      .not('status', 'in', '("Paid","Cancelled","Canceled")');
  }

  if (q) {
    const orParts: string[] = [`invoice_number.ilike.%${q}%`];
    const custIds = (matchedCustRes.data ?? []).map((c) => c.id);
    const soIds = (matchedSoRes.data ?? []).map((s) => s.id);
    if (custIds.length > 0) {
      orParts.push(`customer_id.in.(${custIds.join(',')})`);
    }
    if (soIds.length > 0) {
      orParts.push(`so_id.in.(${soIds.join(',')})`);
    }
    query = query.or(orParts.join(','));
  }

  const { data: invoices, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to);

  const customerOptions = (customersRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.company_name,
  }));

  return (
    <Suspense fallback={null}>
      <InvoiceClient
        invoices={invoices || []}
        totalCount={count ?? 0}
        pageIndex={pageIndex}
        pageSize={pageSize}
        customerOptions={customerOptions}
        overdueCount={overdueRes.count ?? 0}
        todayISO={todayISO}
        canBulkPay={userRole === 'atasan' || userRole === 'superadmin'}
        canCreate={userRole === 'admin' || userRole === 'superadmin'}
      />
    </Suspense>
  );
}
