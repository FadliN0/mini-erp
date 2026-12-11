import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import AddProductClient from './AddProductClient';

export const dynamic = 'force-dynamic';

export default async function AddProductPage() {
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
    redirect('/dashboard/products');
  }

  const { data } = await supabase.from('products').select('part_code');

  const existingCodes = (data || []).map((p) =>
    p.part_code.toUpperCase().trim(),
  );

  return <AddProductClient existingCodes={existingCodes} />;
}