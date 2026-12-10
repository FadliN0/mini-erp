import { Suspense } from 'react';
import { createClient } from '@/lib/supabaseServer';
import QuotationClient from './QuotationClient';

export const dynamic = 'force-dynamic';

export default async function QuotationsPage() {
  const supabase = await createClient();

  const [{ data: quotations }, userRes] = await Promise.all([
    supabase
      .from('quotations')
      .select(`*, customers ( company_name )`)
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
      <QuotationClient
        initialQuotations={quotations || []}
        userRole={userRole}
      />
    </Suspense>
  );
}