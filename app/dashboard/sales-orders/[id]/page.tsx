import { createClient } from '@/lib/supabaseServer';
import { notFound } from 'next/navigation';
import SalesOrderDetailClient from './SalesOrderDetailClient';

export const dynamic = 'force-dynamic';

export default async function SalesOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: salesOrder } = await supabase
    .from('sales_orders')
    .select('*')
    .eq('id', id)
    .single();

  if (!salesOrder) notFound();

  // Ambil data pendukung secara paralel
  const [customerRes, addressRes, itemsRes, doRes, invRes, quotationRes, allAddressesRes, userRes] = await Promise.all([
    salesOrder.customer_id
      ? supabase.from('customers').select('*').eq('id', salesOrder.customer_id).single()
      : Promise.resolve({ data: null }),
    salesOrder.address_id
      ? supabase.from('customer_addresses').select('*').eq('id', salesOrder.address_id).single()
      : Promise.resolve({ data: null }),
    supabase
      .from('sales_order_items')
      .select(`*, products ( part_code, part_name, unit, remark )`)
      .eq('so_id', id),
    supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('so_id', id),
    supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('so_id', id).neq('status', 'Cancelled'),
    salesOrder.quotation_id
      ? supabase.from('quotations').select('franco').eq('id', salesOrder.quotation_id).maybeSingle()
      : Promise.resolve({ data: null }),
    salesOrder.customer_id
      ? supabase
          .from('customer_addresses')
          .select('id, address_type, complete_address, pic_name, pic_phone')
          .eq('customer_id', salesOrder.customer_id)
      : Promise.resolve({ data: [] }),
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
    <SalesOrderDetailClient
      salesOrder={salesOrder}
      customer={customerRes.data}
      address={addressRes.data}
      items={itemsRes.data || []}
      hasDO={(doRes.count || 0) > 0}
      hasInvoice={(invRes.count || 0) > 0}
      initialFranco={quotationRes.data?.franco ?? ''}
      customerAddresses={allAddressesRes.data || []}
      userRole={userRole}
    />
  );
}
