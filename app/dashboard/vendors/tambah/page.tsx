import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import VendorFormClient from '../VendorFormClient';

export const dynamic = 'force-dynamic';

export default async function AddVendorPage() {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();
  const role = profile?.role?.toLowerCase() ?? '';
  if (role !== 'admin' && role !== 'superadmin') {
    redirect('/dashboard/vendors');
  }

  return <VendorFormClient mode="create" />;
}
