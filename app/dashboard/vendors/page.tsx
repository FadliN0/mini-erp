import { createClient } from '@/lib/supabaseServer';
import VendorClient from './VendorClient';

export const dynamic = 'force-dynamic';

export default async function VendorsPage() {
  const supabase = await createClient();

  const [{ data: vendors }, userRes] = await Promise.all([
    supabase
      .from('vendors')
      .select('*')
      .order('name', { ascending: true }),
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

  return <VendorClient initialVendors={vendors || []} userRole={userRole} />;
}
