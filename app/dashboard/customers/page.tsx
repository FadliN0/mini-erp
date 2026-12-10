// app/dashboard/customers/page.tsx
import { createClient } from '@/lib/supabaseServer';
import CustomersClient from './CustomersClient';

export const dynamic = 'force-dynamic';

export default async function CustomersPage() {
  const supabase = await createClient();

  const [{ data: customers }, userRes] = await Promise.all([
    supabase
      .from('customers')
      .select(`*, customer_addresses (*)`)
      .order('company_name', { ascending: true }),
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

  return (
    <CustomersClient
      initialCustomers={customers || []}
      userRole={userRole}
    />
  );
}