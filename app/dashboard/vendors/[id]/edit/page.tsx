import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';
import VendorFormClient from '../../VendorFormClient';

export const dynamic = 'force-dynamic';

export default async function EditVendorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!IS_PURCHASING_ENABLED) redirect('/dashboard');
  const { id } = await params;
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

  const { data: vendor } = await supabase
    .from('vendors')
    .select('*')
    .eq('id', id)
    .single();

  if (!vendor) {
    notFound();
  }

  return <VendorFormClient mode="edit" initialVendor={vendor} />;
}
