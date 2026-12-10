import { createClient } from '@/lib/supabaseServer';
import { notFound } from 'next/navigation';
import QuotationDetailClient from './QuotationDetailClient';

export const dynamic = 'force-dynamic';

export default async function QuotationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: quotation } = await supabase
    .from('quotations')
    .select('*')
    .eq('id', id)
    .single();

  if (!quotation) notFound();

  // Cek apakah Quotation ini sudah punya Sales Order + ambil role user
  const [soRes, customerRes, addressRes, itemsRes, userRes] = await Promise.all([
    supabase
      .from('sales_orders')
      .select('id, so_number')
      .eq('quotation_id', id)
      .maybeSingle(),
    quotation.customer_id
      ? supabase
        .from('customers')
        .select('*')
        .eq('id', quotation.customer_id)
        .single()
      : Promise.resolve({ data: null }),
    quotation.address_id
      ? supabase
        .from('customer_addresses')
        .select('*')
        .eq('id', quotation.address_id)
        .single()
      : Promise.resolve({ data: null }),
    supabase
      .from('quotation_items')
      .select('*, products(*)')
      .eq('quotation_id', id),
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
  
  const existingSO = soRes.data;
  const customer = customerRes.data;
  const address = addressRes.data;
  const items = itemsRes.data || [];

  // Snapshot ttd dulu; khusus Draft (sebelum dibekukan ke Sent), fallback ke ttd profil pembuat saat ini
  let effectiveSignaturePath = quotation.signature_path;
  if (!effectiveSignaturePath && quotation.status === 'Draft' && quotation.created_by_id) {
    const { data: creatorProfile } = await supabase
      .from('profiles')
      .select('signature_path')
      .eq('id', quotation.created_by_id)
      .maybeSingle();
    effectiveSignaturePath = creatorProfile?.signature_path ?? null;
  }

  let signatureUrl: string | null = null;
  if (effectiveSignaturePath) {
    const { data: signed } = await supabase.storage
      .from('signatures')
      .createSignedUrl(effectiveSignaturePath, 3600);
    signatureUrl = signed?.signedUrl ?? null;
  }

  return (
    <QuotationDetailClient
      id={id}
      initialQuotation={quotation}
      customer={customer}
      address={address}
      items={items}
      initialExistingSO={existingSO}
      signatureUrl={signatureUrl}
      userRole={userRole}
    />
  );
}