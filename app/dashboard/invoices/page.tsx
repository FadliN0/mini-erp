import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import InvoiceClient from './InvoiceClient';

export const dynamic = 'force-dynamic';

export default async function InvoiceListPage() {
  const supabase = await createClient();

  const [invoicesRes, userRes] = await Promise.all([
    supabase
      .from('invoices')
      .select(
        '*, customers ( company_name ), sales_orders!invoices_so_id_fkey ( so_number ), payments ( amount_paid )',
      )
      .order('created_at', { ascending: false }),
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
    <Suspense fallback={null}>
      <InvoiceClient
        invoices={invoicesRes.data || []}
        canBulkPay={userRole === 'atasan' || userRole === 'superadmin'}
      />
    </Suspense>
  );
}
