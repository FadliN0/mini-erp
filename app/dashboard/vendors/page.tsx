import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import {
  parsePaginationParams,
  sanitizeSearchPattern,
} from '@/lib/pagination';
import VendorClient from './VendorClient';

export const dynamic = 'force-dynamic';

type VendorSearchParams = {
  q?: string;
  status?: string;
  page?: string;
  pageSize?: string;
};

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<VendorSearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { pageIndex, pageSize, from, to } = parsePaginationParams(sp);

  const q = sanitizeSearchPattern(sp.q);
  const status = (sp.status ?? 'all').trim() || 'all';

  let query = supabase.from('vendors').select('*', { count: 'exact' });
  if (status === 'active') {
    query = query.eq('is_active', true);
  } else if (status === 'inactive') {
    query = query.eq('is_active', false);
  }

  if (q) {
    query = query.or(
      `name.ilike.%${q}%,contact_person.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%,payment_terms.ilike.%${q}%`,
    );
  }

  const [{ data: vendors, count }, activeCountRes, userRes] = await Promise.all(
    [
      query.order('name', { ascending: true }).range(from, to),
      supabase
        .from('vendors')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabase.auth.getUser(),
    ],
  );

  let userRole: string | null = null;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  return (
    <Suspense fallback={null}>
      <VendorClient
        initialVendors={vendors || []}
        totalCount={count ?? 0}
        activeCount={activeCountRes.count ?? 0}
        pageIndex={pageIndex}
        pageSize={pageSize}
        userRole={userRole}
      />
    </Suspense>
  );
}
