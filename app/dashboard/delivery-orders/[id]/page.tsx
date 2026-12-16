import { createClient } from '@/lib/supabaseServer';
import { notFound } from 'next/navigation';
import type { Tables } from '@/lib/database.types';
import {
  buildDeliveredQtyMap,
  isOrderDeliveryPartial,
} from '@/lib/delivery-status';
import {
  fetchDocumentAuditHistory,
  fetchDocumentChain,
} from '@/lib/document-detail';
import DeliveryOrderDetailClient from './DeliveryOrderDetailClient';

export const dynamic = 'force-dynamic';

export default async function DeliveryOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const initialPrintPreview = sp.print === '1';
  const supabase = await createClient();

  // ── TAHAP 1: deliveryOrder (untuk guard + so_id + address_id) ──
  const { data: deliveryOrder } = await supabase
    .from('delivery_orders')
    .select(`
      *,
      sales_orders (
        po_number,
        customer_id,
        address_id,
        customer_addresses ( id, site_code, site_name, complete_address ),
        invoices!invoices_so_id_fkey ( invoice_number, status )
      ),
      delivery_order_items ( *, sales_order_items ( *, products ( * ) ) )
    `)
    .eq('id', id)
    .single();

  if (!deliveryOrder) notFound();

  // ── TAHAP 2: query paralel termasuk rantai dokumen & audit log ──
  const [
    soRes,
    soItemsRes,
    shippingRes,
    itemsRes,
    allDeliveredRes,
    userRes,
    documentChain,
    auditLogs,
  ] = await Promise.all([
    deliveryOrder.so_id
      ? supabase
          .from('sales_orders')
          .select('*')
          .eq('id', deliveryOrder.so_id)
          .single()
      : Promise.resolve({ data: null }),

    deliveryOrder.so_id
      ? supabase
          .from('sales_order_items')
          .select('id, qty')
          .eq('so_id', deliveryOrder.so_id)
      : Promise.resolve({ data: [] as never[] }),

    deliveryOrder.address_id
      ? supabase
          .from('customer_addresses')
          .select('*')
          .eq('id', deliveryOrder.address_id)
          .single()
      : Promise.resolve({ data: null }),

    supabase
      .from('delivery_order_items')
      .select(
        `
        id, qty_delivered, so_item_id, sub_code,
        sales_order_items (
          part_code, part_name, unit, remark, sub_code,
          products ( part_code, part_name, unit, remark )
        )
      `,
      )
      .eq('do_id', id),

    deliveryOrder.so_id
      ? supabase
          .from('delivery_order_items')
          .select('so_item_id, qty_delivered, delivery_orders!inner(so_id)')
          .eq('delivery_orders.so_id', deliveryOrder.so_id)
      : Promise.resolve({ data: [] as never[] }),

    supabase.auth.getUser(),
    fetchDocumentChain(supabase, { soId: deliveryOrder.so_id }),
    fetchDocumentAuditHistory(supabase, id),
  ]);

  let isSuperAdmin = false;
  if (userRes.data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userRes.data.user.id)
      .maybeSingle();
    isSuperAdmin = profile?.role?.toLowerCase() === 'superadmin';
  }

  const salesOrder = soRes.data;
  const soItemsOriginal = soItemsRes.data || [];
  const shippingAddress: Tables<'customer_addresses'> | null = shippingRes.data;
  const rawItems = itemsRes.data || [];
  const allDeliveredForSO = allDeliveredRes.data || [];

  // ── TAHAP 3: customer + billing (butuh salesOrder.customer_id) → paralel ──
  let customer: Tables<'customers'> | null = null;
  let billingAddress: Tables<'customer_addresses'> | null = null;
  let deliveryOnlyRefInvoiceNumber: string | null = null;

  if (salesOrder?.customer_id) {
    const [custRes, addrsRes, refInvRes] = await Promise.all([
      supabase
        .from('customers')
        .select('*')
        .eq('id', salesOrder.customer_id)
        .single(),
      supabase
        .from('customer_addresses')
        .select('*')
        .eq('customer_id', salesOrder.customer_id),
      salesOrder.is_delivery_only && salesOrder.reference_invoice_id
        ? supabase
            .from('invoices')
            .select('invoice_number')
            .eq('id', salesOrder.reference_invoice_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    customer = custRes.data;
    deliveryOnlyRefInvoiceNumber = refInvRes.data?.invoice_number ?? null;
    const allAddrs = addrsRes.data;
    if (allAddrs && allAddrs.length > 0) {
      billingAddress =
        allAddrs.find((a) => a.address_type?.toLowerCase() === 'billing') ||
        allAddrs[0];
    }
  }

  const soEmbedded = Array.isArray(deliveryOrder.sales_orders)
    ? deliveryOrder.sales_orders[0]
    : deliveryOrder.sales_orders;

  const invoiceRow = Array.isArray(soEmbedded?.invoices)
    ? soEmbedded.invoices[0]
    : soEmbedded?.invoices;

  const invoiceNumber = customer?.requires_invoice_on_do
    ? (invoiceRow?.invoice_number ?? null)
    : null;

  const items = rawItems.map((item) => {
    const so = Array.isArray(item.sales_order_items)
      ? item.sales_order_items[0]
      : item.sales_order_items;
    const prod = so
      ? Array.isArray(so.products)
        ? so.products[0]
        : so.products
      : null;
    return {
      ...item,
      sub_code: item.sub_code ?? so?.sub_code ?? null,
      sales_order_items: so
        ? {
            part_code: so.part_code ?? null,
            part_name: so.part_name ?? null,
            unit: so.unit ?? null,
            remark: so.remark ?? null,
            products: prod ?? null,
          }
        : null,
    };
  });

  // Definisi akumulasi Partial yang sama persis dengan daftar DO
  const deliveredMap = buildDeliveredQtyMap(allDeliveredForSO);
  const isPartialDelivery = isOrderDeliveryPartial(soItemsOriginal, deliveredMap);

  const soItemQtyById: Record<string, number> = {};
  for (const si of soItemsOriginal) {
    soItemQtyById[si.id] = Number(si.qty ?? 0);
  }

  const soAddr = Array.isArray(soEmbedded?.customer_addresses)
    ? soEmbedded.customer_addresses[0]
    : soEmbedded?.customer_addresses;
  const effectiveSiteAddr = shippingAddress?.site_code?.trim()
    ? shippingAddress
    : soAddr?.site_code?.trim()
      ? soAddr
      : null;
  const site =
    effectiveSiteAddr && effectiveSiteAddr.site_code?.trim()
      ? {
          id: effectiveSiteAddr.id,
          code: effectiveSiteAddr.site_code.trim(),
          name:
            effectiveSiteAddr.site_name?.trim() ||
            effectiveSiteAddr.complete_address,
        }
      : null;

  return (
    <DeliveryOrderDetailClient
      deliveryOrder={deliveryOrder}
      salesOrder={salesOrder}
      customer={customer}
      billingAddress={billingAddress}
      shippingAddress={shippingAddress}
      site={site}
      items={items}
      isPartialDelivery={isPartialDelivery}
      invoiceNumber={invoiceNumber}
      deliveryOnlyRefInvoiceNumber={deliveryOnlyRefInvoiceNumber}
      isSuperAdmin={isSuperAdmin}
      soItemQtyById={soItemQtyById}
      deliveredBySoItem={deliveredMap}
      documentChain={documentChain}
      auditLogs={auditLogs}
      initialPrintPreview={initialPrintPreview}
    />
  );
}
