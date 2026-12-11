import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import ReportsClient from './ReportsClient';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const supabase = await createClient();
  const todayISO = todayJakartaISO();

  const [{ data: customers }, { data: vendors }] = await Promise.all([
    supabase
      .from('customers')
      .select('id, company_name, logo_path')
      .order('company_name'),
    supabase.from('vendors').select('id, name').order('name'),
  ]);

  return (
    <ReportsClient
      initialCustomers={customers || []}
      initialVendors={vendors || []}
      todayISO={todayISO}
    />
  );
}
