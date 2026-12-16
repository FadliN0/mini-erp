import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import SalesOrderClient from './SalesOrderClient';

export const dynamic = 'force-dynamic';

export default async function SalesOrderListPage() {
  const supabase = await createClient();

  const [{ data: rows }, userRes] = await Promise.all([
    supabase
      .from('sales_orders')
      .select(
        `*,
      customers ( company_name ),
      delivery_orders ( id ),
      invoices!invoices_so_id_fkey ( id, status, canceled_at )
      `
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

  const salesOrders = (rows || []).map((so) => ({
    ...so,
    hasInvoice: (so.invoices || []).some(
      (inv) => !inv.canceled_at && inv.status !== 'Cancelled'
    ),
  }));

  return (
    <Suspense fallback={null}>
      <SalesOrderClient salesOrders={salesOrders} userRole={userRole} />
    </Suspense>
  );
}