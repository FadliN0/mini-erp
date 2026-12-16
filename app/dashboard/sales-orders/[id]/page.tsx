import { createClient } from '@/lib/supabaseServer';
import { notFound } from 'next/navigation';
import {
  fetchDocumentAuditHistory,
  fetchDocumentChain,
} from '@/lib/document-detail';
import { fetchReferenceSoOptionsForCustomer } from '@/lib/sales-order-reference';
import type { ReferenceSoOption } from '@/lib/sales-order-billing';
import SalesOrderDetailClient from './SalesOrderDetailClient';

export const dynamic = 'force-dynamic';

export default async function SalesOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const initialPrintPreview = sp.print === '1';
  const supabase = await createClient();

  const { data: salesOrder } = await supabase
    .from('sales_orders')
    .select('*')
    .eq('id', id)
    .single();

  if (!salesOrder) notFound();

  // Tentukan grup SO pembelian: SO Delivery-Only menyatu pembeliannya dengan SO referensi
  const groupRootSoId =
    salesOrder.is_delivery_only && salesOrder.reference_so_id
      ? salesOrder.reference_so_id
      : salesOrder.id;
  const { data: siblingDeliveryOnlySos } = await supabase
    .from('sales_orders')
    .select('id')
    .eq('reference_so_id', groupRootSoId)
    .eq('is_delivery_only', true);
  const purchaseGroupSoIds = Array.from(
    new Set([
      salesOrder.id,
      groupRootSoId,
      ...(siblingDeliveryOnlySos ?? []).map((s) => s.id),
    ]),
  );

  // Ambil data pendukung + progress kirim/beli untuk SEMUA role yang berhak
  const [
    customerRes,
    addressRes,
    referenceSoRes,
    referenceInvoiceRes,
    itemsRes,
    doItemsRes,
    purchaseItemsRes,
    quotationRes,
    allAddressesRes,
    userRes,
    documentChain,
    auditLogs,
  ] = await Promise.all([
    salesOrder.customer_id
      ? supabase
          .from('customers')
          .select('*')
          .eq('id', salesOrder.customer_id)
          .single()
      : Promise.resolve({ data: null }),
    salesOrder.address_id
      ? supabase
          .from('customer_addresses')
          .select('*')
          .eq('id', salesOrder.address_id)
          .single()
      : Promise.resolve({ data: null }),
    salesOrder.reference_so_id
      ? supabase
          .from('sales_orders')
          .select('id, so_number, po_number')
          .eq('id', salesOrder.reference_so_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    salesOrder.reference_invoice_id
      ? supabase
          .from('invoices')
          .select('id, invoice_number')
          .eq('id', salesOrder.reference_invoice_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from('sales_order_items')
      .select(`*, products ( part_code, part_name, unit, remark )`)
      .eq('so_id', id),
    supabase
      .from('delivery_order_items')
      .select('so_item_id, qty_delivered, delivery_orders!inner(so_id)')
      .eq('delivery_orders.so_id', id),
    supabase
      .from('purchase_items')
      .select('so_item_id, product_id, qty, purchases!inner(so_id)')
      .in('purchases.so_id', purchaseGroupSoIds),
    salesOrder.quotation_id
      ? supabase
          .from('quotations')
          .select('franco')
          .eq('id', salesOrder.quotation_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    salesOrder.customer_id
      ? supabase
          .from('customer_addresses')
          .select('id, address_type, complete_address, pic_name, pic_phone, is_active')
          .eq('customer_id', salesOrder.customer_id)
      : Promise.resolve({ data: [] }),
    supabase.auth.getUser(),
    fetchDocumentChain(supabase, {
      soId: id,
      quotationId: salesOrder.quotation_id,
    }),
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

  const items = itemsRes.data || [];

  // Akumulasi qty terkirim per item SO (untuk SEMUA role yang berhak)
  const deliveredQtyByItem: Record<string, number> = {};
  for (const di of doItemsRes.data ?? []) {
    if (!di.so_item_id) continue;
    deliveredQtyByItem[di.so_item_id] =
      (deliveredQtyByItem[di.so_item_id] ?? 0) + Number(di.qty_delivered ?? 0);
  }

  // Akumulasi qty dibeli vendor per item SO (exact so_item_id + fallback product_id)
  const boughtExactByItem: Record<string, number> = {};
  const boughtFallbackByProduct: Record<string, number> = {};
  for (const pi of purchaseItemsRes.data ?? []) {
    const qty = Number(pi.qty ?? 0);
    if (pi.so_item_id) {
      boughtExactByItem[pi.so_item_id] =
        (boughtExactByItem[pi.so_item_id] ?? 0) + qty;
    } else if (pi.product_id) {
      boughtFallbackByProduct[pi.product_id] =
        (boughtFallbackByProduct[pi.product_id] ?? 0) + qty;
    }
  }

  const boughtQtyByItem: Record<string, number> = {};
  for (const item of items) {
    const exact = boughtExactByItem[item.id] ?? 0;
    boughtQtyByItem[item.id] =
      exact > 0 ? exact : boughtFallbackByProduct[item.product_id] ?? 0;
  }

  // Data tambahan khusus Superadmin untuk editor item SO
  let allProducts: Array<{
    id: string;
    part_code: string;
    part_name: string;
    unit: string;
    price: number;
    remark: string | null;
    subcodes: string[];
  }> = [];
  let invoicedItemIds: string[] = [];

  if (userRole === 'superadmin') {
    const soItemIds = items.map((it) => it.id);
    const [prodRes, subcodesRes, invItemsRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, part_code, part_name, unit, price, remark')
        .order('part_code', { ascending: true }),
      supabase
        .from('product_subcodes')
        .select('product_id, sub_code')
        .order('sub_code', { ascending: true }),
      soItemIds.length > 0
        ? supabase
            .from('invoice_items')
            .select('so_item_id')
            .in('so_item_id', soItemIds)
        : Promise.resolve({ data: [] as { so_item_id: string }[] }),
    ]);

    const subcodesByProd = new Map<string, string[]>();
    for (const sc of subcodesRes.data ?? []) {
      const list = subcodesByProd.get(sc.product_id) ?? [];
      list.push(sc.sub_code);
      subcodesByProd.set(sc.product_id, list);
    }

    allProducts = (prodRes.data ?? []).map((p) => ({
      id: p.id,
      part_code: p.part_code,
      part_name: p.part_name,
      unit: p.unit,
      price: Number(p.price ?? 0),
      remark: p.remark,
      subcodes: subcodesByProd.get(p.id) ?? [],
    }));

    invoicedItemIds = Array.from(
      new Set((invItemsRes.data ?? []).map((ii) => ii.so_item_id)),
    );
  }

  const hasDO = documentChain.deliveryOrders.length > 0;
  const hasInvoice = documentChain.invoices.some(
    (inv) =>
      inv.status?.toLowerCase() !== 'cancelled' &&
      inv.status?.toLowerCase() !== 'canceled',
  );

  let referenceSoOptions: ReferenceSoOption[] = [];
  if (
    userRole === 'superadmin' &&
    salesOrder.customer_id &&
    (salesOrder.is_delivery_only || !hasInvoice)
  ) {
    referenceSoOptions = await fetchReferenceSoOptionsForCustomer(
      supabase,
      salesOrder.customer_id,
      salesOrder.id,
    );
  }

  const site = addressRes.data?.site_code?.trim()
    ? {
        id: addressRes.data.id,
        code: addressRes.data.site_code.trim(),
        name: addressRes.data.site_name?.trim() || addressRes.data.complete_address,
      }
    : null;
  const activeCustomerAddresses = (allAddressesRes.data || []).filter(
    (a) => a.is_active || a.id === salesOrder.address_id,
  );

  return (
    <SalesOrderDetailClient
      salesOrder={salesOrder}
      customer={customerRes.data}
      address={addressRes.data}
      site={site}
      referenceSo={referenceSoRes.data}
      referenceInvoice={referenceInvoiceRes.data}
      referenceSoOptions={referenceSoOptions}
      items={items}
      hasDO={hasDO}
      hasInvoice={hasInvoice}
      initialFranco={quotationRes.data?.franco ?? ''}
      customerAddresses={activeCustomerAddresses}
      relatedPurchases={documentChain.purchases}
      userRole={userRole}
      allProducts={allProducts}
      deliveredQtyByItem={deliveredQtyByItem}
      boughtQtyByItem={boughtQtyByItem}
      invoicedItemIds={invoicedItemIds}
      documentChain={documentChain}
      auditLogs={auditLogs}
      initialPrintPreview={initialPrintPreview}
    />
  );
}
