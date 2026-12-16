import { createClient } from '@/lib/supabaseServer';
import { notFound } from 'next/navigation';
import {
  fetchDocumentAuditHistory,
  fetchDocumentChain,
} from '@/lib/document-detail';
import InvoiceDetailClient from './InvoiceDetailClient';

export const dynamic = 'force-dynamic';

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const initialPrintPreview = sp.print === '1';
  const supabase = await createClient();

  // 1. Ambil Invoice sekaligus relasi SO (beserta alamat site SO), Customer, dan Billing Address HO
  const { data: invoice } = await supabase
    .from('invoices')
    .select(`
      *,
      sales_orders!invoices_so_id_fkey (
        *,
        customer_addresses ( id, site_code, site_name, complete_address )
      ),
      customers (*),
      customer_addresses (*)
    `)
    .eq('id', id)
    .single();

  if (!invoice) notFound();

  // 2. Ambil History Pembayaran, Item Invoice, Alamat, Role, Rantai Dokumen, dan Audit Log secara paralel
  const [
    { data: paymentsHistory },
    { data: invItemsData },
    { data: allAddresses },
    userRes,
    documentChain,
    auditLogs,
  ] = await Promise.all([
    supabase
      .from('payments')
      .select('*')
      .eq('invoice_id', id)
      .order('created_at', { ascending: true }),
    supabase
      .from('invoice_items')
      .select(`
        id,
        so_item_id,
        qty_billed,
        unit_price,
        discount,
        total_price,
        item_note,
        sub_code,
        sales_order_items (
          id,
          product_id,
          qty,
          part_code,
          part_name,
          unit,
          remark,
          sub_code,
          products ( part_code, part_name, unit, remark )
        )
      `)
      .eq('invoice_id', id),
    supabase
      .from('customer_addresses')
      .select('id, address_type, complete_address, pic_name, pic_phone, is_active')
      .eq('customer_id', invoice.customer_id)
      .order('created_at', { ascending: false }),
    supabase.auth.getUser(),
    fetchDocumentChain(supabase, { soId: invoice.so_id }),
    fetchDocumentAuditHistory(supabase, id),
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

  // 3. Mapping item berbasis invoice_items
  const items = (invItemsData || []).map((invItem) => {
    const soItem = invItem.sales_order_items || {};
    return {
      id: soItem.id || invItem.so_item_id,
      product_id: soItem.product_id,
      part_code: soItem.part_code ?? null,
      sub_code: invItem.sub_code ?? soItem.sub_code ?? null,
      part_name: soItem.part_name ?? null,
      unit: soItem.unit ?? null,
      remark: soItem.remark ?? null,
      products: soItem.products,
      qty: soItem.qty ?? invItem.qty_billed,
      invoice_item_id: invItem.id,
      qty_billed: invItem.qty_billed,
      unit_price: invItem.unit_price,
      discount: invItem.discount ?? 0,
      total_price: invItem.total_price,
      item_note: invItem.item_note || '',
    };
  });

  const {
    sales_orders: salesOrderRaw,
    customers: customer,
    customer_addresses: billingAddress,
    ...cleanInvoice
  } = invoice;

  const salesOrderObj = Array.isArray(salesOrderRaw)
    ? salesOrderRaw[0] ?? null
    : salesOrderRaw;
  const soAddrRel = salesOrderObj?.customer_addresses
    ? Array.isArray(salesOrderObj.customer_addresses)
      ? salesOrderObj.customer_addresses[0] ?? null
      : salesOrderObj.customer_addresses
    : null;
  const salesOrder = salesOrderObj
    ? (() => {
        const { customer_addresses: _drop, ...restSo } = salesOrderObj;
        void _drop;
        return restSo;
      })()
    : null;
  const site = soAddrRel?.site_code?.trim()
    ? {
        id: soAddrRel.id,
        code: soAddrRel.site_code.trim(),
        name: soAddrRel.site_name?.trim() || soAddrRel.complete_address,
      }
    : null;

  const activeAddresses = (allAddresses || []).filter(
    (a) => a.is_active || a.id === invoice.address_id,
  );

  return (
    <InvoiceDetailClient
      invoice={cleanInvoice}
      salesOrder={salesOrder}
      customer={customer}
      billingAddress={billingAddress}
      site={site}
      items={items}
      paymentsHistory={paymentsHistory || []}
      allAddresses={activeAddresses}
      initialUserRole={userRole}
      documentChain={documentChain}
      auditLogs={auditLogs}
      initialPrintPreview={initialPrintPreview}
    />
  );
}
