import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import {
  getQuotationLostInfo,
  getQuotationStaleInfo,
} from '@/lib/quotation-status';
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
  const rawStatus = (sp.status ?? 'aktif').trim() || 'aktif';
  const status =
    rawStatus.toLowerCase() === 'basi' || rawStatus.toLowerCase() === 'expired'
      ? 'expired'
      : rawStatus.toLowerCase() === 'lost'
        ? 'lost'
        : rawStatus;

  const todayISO = todayJakartaISO();

  // Ambil opsi customer, role user, QO Sent (untuk klasifikasi Expired vs Lost yang 100% konsisten), dan (jika search aktif) customer cocok
  const [customersRes, userRes, sentQuotationsRes, matchedCustRes] =
    await Promise.all([
      supabase
        .from('customers')
        .select('id, company_name')
        .order('company_name', { ascending: true }),
      supabase.auth.getUser(),
      supabase
        .from('quotations')
        .select('id, status, valid_until, updated_at, created_at, lost_reset_at')
        .eq('status', 'Sent'),
      q
        ? supabase
            .from('customers')
            .select('id')
            .ilike('company_name', `%${q}%`)
        : Promise.resolve({ data: [] as { id: string }[] }),
    ]);

  const expiredIds: string[] = [];
  const lostIds: string[] = [];
  for (const sq of sentQuotationsRes.data ?? []) {
    if (getQuotationLostInfo(sq, todayISO).isLost) {
      lostIds.push(sq.id);
    } else if (getQuotationStaleInfo(sq, todayISO).isStale) {
      expiredIds.push(sq.id);
    }
  }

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
  let query = supabase
    .from('quotations')
    .select(
      `*, customers ( company_name ), customer_addresses ( site_code, site_name, complete_address )`,
      { count: 'exact' },
    );

  if (customerId) {
    query = query.eq('customer_id', customerId);
  }

  if (status === 'aktif') {
    query = query.not('status', 'in', '("Cancelled","Canceled")');
  } else if (status === 'expired') {
    if (expiredIds.length === 0) {
      impossibleEmpty = true;
    } else {
      query = query.in('id', expiredIds);
    }
  } else if (status === 'lost') {
    if (lostIds.length === 0) {
      impossibleEmpty = true;
    } else {
      query = query.in('id', lostIds);
    }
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

  let quotations: NonNullable<Awaited<typeof query>['data']> = [];
  let totalCount = 0;

  if (!impossibleEmpty) {
    const { data, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to);
    quotations = data || [];
    totalCount = count ?? 0;
  }

  const customerOptions = (customersRes.data ?? []).map((c) => ({
    id: c.id,
    name: c.company_name,
  }));

  return (
    <Suspense fallback={null}>
      <QuotationClient
        initialQuotations={quotations}
        totalCount={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        customerOptions={customerOptions}
        expiredCount={expiredIds.length}
        lostCount={lostIds.length}
        userRole={userRole}
      />
    </Suspense>
  );
}
