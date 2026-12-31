import { createClient } from '@/lib/supabaseServer';
import { createAdminClient } from '@/lib/supabaseAdmin';
import { notFound } from 'next/navigation';
import {
  fetchDocumentAuditHistory,
  fetchDocumentChain,
} from '@/lib/document-detail';
import { fetchReferenceSoOptionsForCustomer } from '@/lib/sales-order-reference';
import QuotationDetailClient from './QuotationDetailClient';

export const dynamic = 'force-dynamic';

export default async function QuotationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const initialPrintPreview = sp.print === '1';
  const supabase = await createClient();

  const { data: quotation } = await supabase
    .from('quotations')
    .select('*')
    .eq('id', id)
    .single();

  if (!quotation) notFound();

  // Ambil relasi dokumen, rantai terkait, dan riwayat audit secara paralel
  const [
    soRes,
    customerRes,
    addressRes,
    itemsRes,
    userRes,
    documentChain,
    auditLogs,
    referenceSoOptions,
  ] = await Promise.all([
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
      .eq('quotation_id', id)
      .order('id', { ascending: true }),
    supabase.auth.getUser(),
    fetchDocumentChain(supabase, { quotationId: id }),
    fetchDocumentAuditHistory(supabase, id),
    quotation.customer_id
      ? fetchReferenceSoOptionsForCustomer(supabase, quotation.customer_id)
      : Promise.resolve([]),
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
  const site = address?.site_code?.trim()
    ? {
        id: address.id,
        code: address.site_code.trim(),
        name: address.site_name?.trim() || address.complete_address,
      }
    : null;
  const items = itemsRes.data || [];

  // Snapshot ttd dulu; jika belum terisi (Draft, QO lama, atau ttd baru di-upload belakangan),
  // fallback ke ttd profil pembuat via admin client agar tidak terhalang RLS profiles lintas user.
  let effectiveSignaturePath = quotation.signature_path;
  let adminSupabase: ReturnType<typeof createAdminClient> | null = null;
  const getAdminClient = () => {
    if (!adminSupabase) {
      try {
        adminSupabase = createAdminClient();
      } catch {
        adminSupabase = null;
      }
    }
    return adminSupabase;
  };

  if (!effectiveSignaturePath) {
    const reader = getAdminClient() ?? supabase;
    if (quotation.created_by_id) {
      const { data: creatorProfile } = await reader
        .from('profiles')
        .select('signature_path')
        .eq('id', quotation.created_by_id)
        .maybeSingle();
      effectiveSignaturePath = creatorProfile?.signature_path ?? null;
    }

    if (!effectiveSignaturePath && quotation.created_by?.trim()) {
      const { data: byName } = await reader
        .from('profiles')
        .select('signature_path')
        .ilike('full_name', quotation.created_by.trim())
        .not('signature_path', 'is', null)
        .limit(1)
        .maybeSingle();
      effectiveSignaturePath = byName?.signature_path ?? null;
    }
  }

  let signatureUrl: string | null = null;
  if (effectiveSignaturePath) {
    const { data: signed } = await supabase.storage
      .from('signatures')
      .createSignedUrl(effectiveSignaturePath, 3600);
    signatureUrl = signed?.signedUrl ?? null;

    if (!signatureUrl) {
      const admin = getAdminClient();
      if (admin) {
        const { data: adminSigned } = await admin.storage
          .from('signatures')
          .createSignedUrl(effectiveSignaturePath, 3600);
        signatureUrl = adminSigned?.signedUrl ?? null;
      }
    }
  }

  return (
    <QuotationDetailClient
      id={id}
      initialQuotation={quotation}
      customer={customer}
      address={address}
      site={site}
      items={items}
      initialExistingSO={existingSO}
      signatureUrl={signatureUrl}
      userRole={userRole}
      documentChain={documentChain}
      auditLogs={auditLogs}
      referenceSoOptions={referenceSoOptions}
      initialPrintPreview={initialPrintPreview}
    />
  );
}
