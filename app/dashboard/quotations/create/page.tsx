import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import CreateQuotationClient from './CreateQuotationClient';

export const dynamic = 'force-dynamic';

export default async function CreateQuotationPage() {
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
    redirect('/dashboard/quotations');
  }

  // Perhitungan sinkron (tanpa await) → siapkan dulu
  const today = new Date();
  const yearMonth = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `QO-HJP-${yearMonth}-`;

  // 4 query mandiri → jalankan bersamaan (hanya produk & pelanggan aktif untuk form baru)
  const [productsRes, subcodesRes, customersRes, lastDocRes] =
    await Promise.all([
      supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .order('part_code'),
      supabase
        .from('product_subcodes')
        .select('product_id, sub_code')
        .order('sub_code', { ascending: true }),
      supabase
        .from('customers')
        .select('*')
        .eq('is_active', true)
        .order('company_name'),
      supabase
        .from('quotations')
        .select('quotation_number')
        .like('quotation_number', `${prefix}%`)
        .order('quotation_number', { ascending: false })
        .limit(1),
    ]);

  const products = productsRes.data || [];
  const subcodesByProduct: Record<string, string[]> = {};
  for (const sc of subcodesRes.data ?? []) {
    const list = subcodesByProduct[sc.product_id] ?? [];
    list.push(sc.sub_code);
    subcodesByProduct[sc.product_id] = list;
  }
  const customers = customersRes.data || [];
  const lastDoc = lastDocRes.data;

  // Perhitungan ini BUTUH lastDoc → harus setelah Promise.all
  let nextSeq = 1;
  if (lastDoc && lastDoc.length > 0) {
    const remainder = lastDoc[0].quotation_number.replace(prefix, '');
    const seqString = remainder.split('-')[0];
    const parsedSeq = parseInt(seqString, 10);
    if (!isNaN(parsedSeq)) nextSeq = parsedSeq + 1;
  }
  const initialQuotationNumber = `${prefix}${String(nextSeq).padStart(3, '0')}`;

  const vDate = new Date();
  vDate.setDate(vDate.getDate() + 14);
  const initialValidUntil = vDate.toISOString().split('T')[0];

  return (
    <CreateQuotationClient
      products={products}
      subcodesByProduct={subcodesByProduct}
      customers={customers}
      initialQuotationNumber={initialQuotationNumber}
      initialValidUntil={initialValidUntil}
    />
  );
}