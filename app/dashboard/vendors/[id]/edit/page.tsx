import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import VendorFormClient from '../../VendorFormClient';

export const dynamic = 'force-dynamic';

export default async function EditVendorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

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
