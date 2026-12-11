import { createClient } from '@/lib/supabaseServer';
import ProductClient from './ProductClient';

export const dynamic = 'force-dynamic';

export default async function ProductsPage() {
  const supabase = await createClient();

  const [{ data: products }, userRes] = await Promise.all([
    supabase
      .from('products')
      .select('*')
      .order('part_code', { ascending: true })
      .limit(5000),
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

  return <ProductClient initialProducts={products || []} userRole={userRole} />;
}
