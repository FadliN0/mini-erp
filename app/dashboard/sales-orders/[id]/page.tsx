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
  const [
    customerRes,
    addressRes,
    itemsRes,
    doRes,
    invRes,
    quotationRes,
    allAddressesRes,
    purchasesRes,
  ] = await Promise.all([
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
    supabase
      .from('purchases')
      .select('id, purchase_date, vendor_invoice_no, grand_total, vendors(name)')
      .eq('so_id', id)
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  const relatedPurchases = (purchasesRes.data ?? []).map((p) => {
    const vendorRel = Array.isArray(p.vendors) ? p.vendors[0] : p.vendors;
    return {
      id: p.id,
      purchase_date: p.purchase_date,
      vendor_name: vendorRel?.name ?? '-',
      vendor_invoice_no: p.vendor_invoice_no,
      grand_total: Number(p.grand_total ?? 0),
    };
  });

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
      relatedPurchases={relatedPurchases}
    />
  );
}
