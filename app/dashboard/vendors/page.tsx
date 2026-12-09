import { createClient } from '@/lib/supabaseServer';
import VendorClient from './VendorClient';

export const dynamic = 'force-dynamic';

export default async function VendorsPage() {
  const supabase = await createClient();

  const { data: vendors } = await supabase
    .from('vendors')
    .select('*')
    .order('name', { ascending: true });

  return <VendorClient initialVendors={vendors || []} />;
}
