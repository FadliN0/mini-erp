import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import QuotationClient from './QuotationClient';

export const dynamic = 'force-dynamic';

type QuotationSearchParams = {
  q?: string;
  customer?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

export default async function QuotationsPage({
  searchParams,
}: {
  searchParams: Promise<QuotationSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);

  const q = sanitizeSearchPattern(sp.q);
  const customerId = (sp.customer ?? '').trim();
  const status = (sp.status ?? 'aktif').trim() || 'aktif';

  const todayISO = todayJakartaISO();
  const cutoffDate = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const staleOrFilter = `valid_until.lt.${todayISO},and(valid_until.is.null,updated_at.lt.${cutoffDate}),and(valid_until.is.null,updated_at.is.null,created_at.lt.${cutoffDate})`;

  // Ambil opsi customer, role user, jumlah QO basi, dan (jika search aktif) customer cocok secara paralel
  const [customersRes, userRes, staleCountRes, matchedCustRes] =
    await Promise.all([
      supabase
        .from('customers')
        .select('id, company_name')
        .order('company_name', { ascending: true }),
      supabase.auth.getUser(),
      supabase
        .from('quotations')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'Sent')
        .or(staleOrFilter),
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

  let query = supabase
    .from('quotations')
    .select(`*, customers ( company_name )`, { count: 'exact' });

  if (customerId) {
    query = query.eq('customer_id', customerId);
  }

  if (status === 'aktif') {
    query = query.not('status', 'in', '("Cancelled","Canceled")');
  } else if (status === 'basi') {
    query = query.eq('status', 'Sent').or(staleOrFilter);
  } else if (status === 'Cancelled') {
    query = query.in('status', ['Cancelled', 'Canceled']);
  } else if (status && status !== 'all') {
    query = query.eq('status', status);
  }

  if (q) {
    const matchedIds = (matchedCustRes.data ?? []).map((c) => c.id);
    if (matchedIds.length > 0) {
      query = query.or(
        `quotation_number.ilike.%${q}%,customer_id.in.(${matchedIds.join(',')})`,
      );
    } else {
      query = query.ilike('quotation_number', `%${q}%`);
    }
  }

  const { data: quotations, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to);

  const customerOptions = (customersRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.company_name,
  }));

  return (
    <Suspense fallback={null}>
      <QuotationClient
        initialQuotations={quotations || []}
        totalCount={count ?? 0}
        pageIndex={pageIndex}
        pageSize={pageSize}
        customerOptions={customerOptions}
        staleCount={staleCountRes.count ?? 0}
        userRole={userRole}
      />
    </Suspense>
  );
}
