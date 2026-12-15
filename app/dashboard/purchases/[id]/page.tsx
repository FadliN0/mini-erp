import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import {
  fetchDocumentAuditHistory,
  fetchDocumentChain,
} from '@/lib/document-detail';
import { PurchaseOrderPrintPreview } from './PrintPOControls';
import PurchaseDetailClient from './PurchaseDetailClient';

export const dynamic = 'force-dynamic';

export default async function PurchaseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const isPrintMode = sp.print === '1';
  const supabase = await createClient();

  const [{ data: purchase }, { data: items }, userRes, auditLogs] =
    await Promise.all([
      supabase
        .from('purchases')
        .select(
          'id, vendor_id, so_id, po_number, purchase_date, vendor_invoice_no, subtotal, ppn_rate, ppn_amount, grand_total, notes, recorded_by, created_at, vendors(id, name, contact_person, phone, email, address, npwp, payment_terms), sales_orders(id, so_number, customers(company_name))',
        )
        .eq('id', id)
        .single(),
      supabase
        .from('purchase_items')
        .select(
          'id, product_id, so_item_id, qty, unit_price, total_price, products(part_code, part_name, unit, remark), sales_order_items(sub_code)',
        )
        .eq('purchase_id', id),
      supabase.auth.getUser(),
      fetchDocumentAuditHistory(supabase, id),
    ]);

  if (!purchase) {
    notFound();
  }

  const [profileRes, documentChain] = await Promise.all([
    userRes.data.user
      ? supabase
          .from('profiles')
          .select('role')
          .eq('id', userRes.data.user.id)
          .maybeSingle()
      : Promise.resolve({ data: null as { role: string | null } | null }),
    purchase.so_id
      ? fetchDocumentChain(supabase, { soId: purchase.so_id })
      : Promise.resolve({
          quotation: null,
          salesOrder: null,
          deliveryOrders: [],
          invoices: [],
          purchases: [],
        }),
  ]);

  const isSuperAdmin = profileRes.data?.role?.toLowerCase() === 'superadmin';

  const vendorRel = Array.isArray(purchase.vendors)
    ? purchase.vendors[0]
    : purchase.vendors;
  const soRel = Array.isArray(purchase.sales_orders)
    ? purchase.sales_orders[0]
    : purchase.sales_orders;
  const custRel = soRel?.customers
    ? Array.isArray(soRel.customers)
      ? soRel.customers[0]
      : soRel.customers
    : null;
  const itemList = items ?? [];

  // Bila dibuka langsung dengan ?print=1 pada pembelian lama tanpa po_number, isi sekali di server
  let resolvedPoNumber = purchase.po_number;
  if (isPrintMode && !resolvedPoNumber) {
    const { data: ensuredPo } = await supabase.rpc('ensure_purchase_po_number', {
      p_purchase_id: purchase.id,
    });
    if (typeof ensuredPo === 'string' && ensuredPo) {
      resolvedPoNumber = ensuredPo;
    }
  }

  const normalizedItems = itemList.map((item) => {
    const prod = Array.isArray(item.products)
      ? item.products[0]
      : item.products;
    const soItem = Array.isArray(item.sales_order_items)
      ? item.sales_order_items[0]
      : item.sales_order_items;
    return {
      id: item.id,
      product_id: item.product_id,
      part_code: prod?.part_code ?? '-',
      sub_code: soItem?.sub_code ?? null,
      part_name: prod?.part_name ?? '-',
      unit: prod?.unit ?? 'PCS',
      remark: prod?.remark ?? null,
      qty: Number(item.qty ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      total_price: Number(item.total_price ?? 0),
    };
  });

  const normalizedVendor = vendorRel
    ? {
        id: vendorRel.id,
        name: vendorRel.name,
        contact_person: vendorRel.contact_person ?? null,
        phone: vendorRel.phone ?? null,
        email: vendorRel.email ?? null,
        address: vendorRel.address ?? null,
        npwp: vendorRel.npwp ?? null,
        payment_terms: vendorRel.payment_terms ?? null,
      }
    : null;

  if (isPrintMode) {
    return (
      <PurchaseOrderPrintPreview
        purchaseId={purchase.id}
        sheetProps={{
          poNumber: resolvedPoNumber || '-',
          purchaseDate: purchase.purchase_date,
          vendor: normalizedVendor,
          soNumber: soRel?.so_number ?? null,
          subtotal: Number(purchase.subtotal ?? purchase.grand_total ?? 0),
          ppnRate: Number(purchase.ppn_rate ?? 0),
          ppnAmount: Number(purchase.ppn_amount ?? 0),
          grandTotal: Number(purchase.grand_total ?? 0),
          notes: purchase.notes ?? null,
          recordedBy: purchase.recorded_by ?? null,
          items: normalizedItems,
        }}
      />
    );
  }

  return (
    <PurchaseDetailClient
      purchase={{
        id: purchase.id,
        po_number: resolvedPoNumber ?? null,
        purchase_date: purchase.purchase_date,
        vendor_invoice_no: purchase.vendor_invoice_no ?? null,
        subtotal: Number(purchase.subtotal ?? purchase.grand_total ?? 0),
        ppn_rate: Number(purchase.ppn_rate ?? 0),
        ppn_amount: Number(purchase.ppn_amount ?? 0),
        grand_total: Number(purchase.grand_total ?? 0),
        notes: purchase.notes ?? null,
        recorded_by: purchase.recorded_by ?? null,
      }}
      vendor={normalizedVendor}
      salesOrder={
        purchase.so_id && soRel?.so_number
          ? {
              id: purchase.so_id,
              so_number: soRel.so_number,
              customer_name: custRel?.company_name ?? null,
            }
          : null
      }
      items={normalizedItems}
      isSuperAdmin={isSuperAdmin}
      documentChain={documentChain}
      auditLogs={auditLogs}
    />
  );
}
