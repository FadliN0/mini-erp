import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import ReportsClient from './ReportsClient';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const supabase = await createClient();
  const todayISO = todayJakartaISO();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let userRole: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  const canViewMargin = userRole === 'atasan' || userRole === 'superadmin';

  const [{ data: customers }, { data: vendors }, { data: siteAddrs }] =
    await Promise.all([
      supabase
        .from('customers')
        .select('id, company_name, logo_path')
        .order('company_name'),
      canViewMargin
        ? supabase.from('vendors').select('id, name').order('name')
        : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      supabase
        .from('customer_addresses')
        .select('id, customer_id, site_code, site_name, complete_address, is_active')
        .not('site_code', 'is', null)
        .order('site_code', { ascending: true }),
    ]);

  const siteByCompositeKey = new Map<
    string,
    {
      id: string;
      customer_id: string;
      code: string;
      name: string;
      hasExplicitName: boolean;
      is_active: boolean;
    }
  >();

  for (const a of siteAddrs ?? []) {
    const code = a.site_code?.trim().toUpperCase();
    if (!code) continue;
    const key = `${a.customer_id}::${code}`;
    const explicitName = a.site_name?.trim() || '';
    const prev = siteByCompositeKey.get(key);
    if (!prev) {
      siteByCompositeKey.set(key, {
        id: key,
        customer_id: a.customer_id,
        code,
        name: explicitName || a.complete_address,
        hasExplicitName: Boolean(explicitName),
        is_active: a.is_active,
      });
    } else {
      prev.is_active = prev.is_active || a.is_active;
      if (!prev.hasExplicitName && explicitName) {
        prev.name = explicitName;
        prev.hasExplicitName = true;
      }
    }
  }

  const initialSites = Array.from(siteByCompositeKey.values())
    .map(({ id, customer_id, code, name, is_active }) => ({
      id,
      customer_id,
      code,
      name,
      is_active,
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  return (
    <ReportsClient
      initialCustomers={customers || []}
      initialVendors={vendors || []}
      initialSites={initialSites}
      todayISO={todayISO}
      userRole={userRole}
    />
  );
}
