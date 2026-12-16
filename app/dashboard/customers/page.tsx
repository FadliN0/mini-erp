// app/dashboard/customers/page.tsx
import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import CustomersClient from './CustomersClient';

export const dynamic = 'force-dynamic';

type CustomersSearchParams = {
  q?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<CustomersSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);
  const q = sanitizeSearchPattern(sp.q);
  const status = sp.status ?? 'all';

  const [matchedAddrRes, activeCountRes, userRes] = await Promise.all([
    q
      ? supabase
          .from('customer_addresses')
          .select('customer_id')
          .or(`pic_name.ilike.%${q}%,site_code.ilike.%${q}%,site_name.ilike.%${q}%`)
      : Promise.resolve({ data: [] as { customer_id: string }[] }),
    supabase
      .from('customers')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true),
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

  let query = supabase
    .from('customers')
    .select(`*, customer_addresses (*)`, { count: 'exact' });

  if (status === 'active') {
    query = query.eq('is_active', true);
  } else if (status === 'inactive') {
    query = query.eq('is_active', false);
  }

  if (q) {
    const addrCustIds = Array.from(
      new Set((matchedAddrRes.data ?? []).map((a) => a.customer_id)),
    );
    const orParts = [
      `company_name.ilike.%${q}%`,
      `tax_id.ilike.%${q}%`,
      `email.ilike.%${q}%`,
      `phone.ilike.%${q}%`,
    ];
    if (addrCustIds.length > 0) {
      orParts.push(`id.in.(${addrCustIds.join(',')})`);
    }
    query = query.or(orParts.join(','));
  }

  const { data: customers, count } = await query
    .order('is_active', { ascending: false })
    .order('company_name', { ascending: true })
    .range(from, to);

  return (
    <Suspense fallback={null}>
      <CustomersClient
        initialCustomers={customers || []}
        totalCount={count ?? 0}
        activeCount={activeCountRes.count ?? 0}
        pageIndex={pageIndex}
        pageSize={pageSize}
        userRole={userRole}
      />
    </Suspense>
  );
}
