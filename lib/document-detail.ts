import type { createClient } from '@/lib/supabaseServer';
import { createAdminClient } from '@/lib/supabaseAdmin';
import { computeDeliveryOrderStatus } from './delivery-status';

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type DocumentChainQuotation = {
  id: string;
  quotation_number: string;
  status: string | null;
  created_at: string | null;
  grand_total: number;
};

export type DocumentChainSalesOrder = {
  id: string;
  so_number: string;
  po_number: string;
  status: string | null;
  created_at: string | null;
  grand_total: number;
};

export type DocumentChainDeliveryOrder = {
  id: string;
  do_number: string;
  delivery_date: string;
  calculatedStatus: 'Partial' | 'Completed';
};

export type DocumentChainInvoice = {
  id: string;
  invoice_number: string;
  status: string | null;
  due_date: string;
  created_at: string | null;
  grand_total: number;
  amount_paid: number;
};

export type DocumentChainPurchase = {
  id: string;
  purchase_date: string;
  vendor_name: string;
  vendor_invoice_no: string | null;
  grand_total: number;
};

export type DocumentChain = {
  quotation: DocumentChainQuotation | null;
  salesOrder: DocumentChainSalesOrder | null;
  deliveryOrders: DocumentChainDeliveryOrder[];
  invoices: DocumentChainInvoice[];
  purchases: DocumentChainPurchase[];
};

export type DocumentAuditRow = {
  id: string;
  table_name: string;
  action: string;
  changed_by: string | null;
  timestamp: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};

type RawAuditRow = {
  id?: string | number | null;
  table_name?: string | null;
  action?: string | null;
  changed_by?: string | null;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
  changed_at?: string | null;
  created_at?: string | null;
};

/**
 * Ambil rantai dokumen lengkap (QO <-> SO <-> DO <-> Invoice <-> Pembelian)
 * dari quotationId dan/atau soId sehingga tab "Dokumen Terkait" di semua detail
 * dapat diklik langsung ke dokumen spesifiknya ujung-ke-ujung.
 */
export async function fetchDocumentChain(
  supabase: ServerSupabase,
  seed: { quotationId?: string | null; soId?: string | null },
): Promise<DocumentChain> {
  let quotationId = seed.quotationId ?? null;
  let soId = seed.soId ?? null;
  let quotation: DocumentChainQuotation | null = null;
  let salesOrder: DocumentChainSalesOrder | null = null;
  let soIsDeliveryOnly = false;
  let soReferenceSoId: string | null = null;

  // Langkah 1: temukan SO & Quotation induk
  if (soId) {
    const { data: so } = await supabase
      .from('sales_orders')
      .select(
        'id, so_number, po_number, status, created_at, grand_total, quotation_id, is_delivery_only, reference_so_id',
      )
      .eq('id', soId)
      .maybeSingle();

    if (so) {
      soIsDeliveryOnly = Boolean(so.is_delivery_only);
      soReferenceSoId = so.reference_so_id ?? null;
      salesOrder = {
        id: so.id,
        so_number: so.so_number,
        po_number: so.po_number,
        status: so.status,
        created_at: so.created_at,
        grand_total: Number(so.grand_total ?? 0),
      };
      if (!quotationId && so.quotation_id) {
        quotationId = so.quotation_id;
      }
    }
  } else if (quotationId) {
    const { data: so } = await supabase
      .from('sales_orders')
      .select(
        'id, so_number, po_number, status, created_at, grand_total, is_delivery_only, reference_so_id',
      )
      .eq('quotation_id', quotationId)
      .maybeSingle();

    if (so) {
      soId = so.id;
      soIsDeliveryOnly = Boolean(so.is_delivery_only);
      soReferenceSoId = so.reference_so_id ?? null;
      salesOrder = {
        id: so.id,
        so_number: so.so_number,
        po_number: so.po_number,
        status: so.status,
        created_at: so.created_at,
        grand_total: Number(so.grand_total ?? 0),
      };
    }
  }

  // Grup SO pembelian: SO Delivery-Only menyatu pembeliannya dengan SO referensi
  let purchaseGroupSoIds: string[] = [];
  if (soId) {
    const groupRootSoId =
      soIsDeliveryOnly && soReferenceSoId ? soReferenceSoId : soId;
    const { data: siblingDoSos } = await supabase
      .from('sales_orders')
      .select('id')
      .eq('reference_so_id', groupRootSoId)
      .eq('is_delivery_only', true);
    purchaseGroupSoIds = Array.from(
      new Set([
        soId,
        groupRootSoId,
        ...(siblingDoSos ?? []).map((s) => s.id),
      ]),
    );
  }

  // Langkah 2: ambil Quotation, DO, SO Items, Invoice, dan Pembelian secara paralel
  const [qoRes, doRes, soItemsRes, invRes, purRes] = await Promise.all([
    quotationId
      ? supabase
          .from('quotations')
          .select('id, quotation_number, status, created_at, grand_total')
          .eq('id', quotationId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    soId
      ? supabase
          .from('delivery_orders')
          .select('id, do_number, delivery_date, created_at, delivery_order_items(so_item_id, qty_delivered)')
          .eq('so_id', soId)
          .order('delivery_date', { ascending: false })
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    soId
      ? supabase
          .from('sales_order_items')
          .select('id, qty')
          .eq('so_id', soId)
      : Promise.resolve({ data: [] as never[] }),
    soId
      ? supabase
          .from('invoices')
          .select('id, invoice_number, status, due_date, created_at, grand_total, amount_paid')
          .eq('so_id', soId)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    purchaseGroupSoIds.length > 0
      ? supabase
          .from('purchases')
          .select('id, purchase_date, vendor_invoice_no, grand_total, vendors(name)')
          .in('so_id', purchaseGroupSoIds)
          .order('purchase_date', { ascending: false })
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
  ]);

  if (qoRes.data) {
    quotation = {
      id: qoRes.data.id,
      quotation_number: qoRes.data.quotation_number,
      status: qoRes.data.status,
      created_at: qoRes.data.created_at,
      grand_total: Number(qoRes.data.grand_total ?? 0),
    };
  }

  // Hitung status akumulasi DO (konsisten dengan daftar & detail DO)
  const rawDos = doRes.data ?? [];
  const allDoItems = rawDos.flatMap((d) =>
    Array.isArray(d.delivery_order_items) ? d.delivery_order_items : [],
  );
  const overallDoStatus = computeDeliveryOrderStatus(
    soItemsRes.data ?? [],
    allDoItems,
  );

  const deliveryOrders: DocumentChainDeliveryOrder[] = rawDos.map((d) => ({
    id: d.id,
    do_number: d.do_number,
    delivery_date: d.delivery_date,
    calculatedStatus: overallDoStatus,
  }));

  const invoices: DocumentChainInvoice[] = (invRes.data ?? []).map((inv) => ({
    id: inv.id,
    invoice_number: inv.invoice_number,
    status: inv.status,
    due_date: inv.due_date,
    created_at: inv.created_at,
    grand_total: Number(inv.grand_total ?? 0),
    amount_paid: Number(inv.amount_paid ?? 0),
  }));

  const purchases: DocumentChainPurchase[] = (purRes.data ?? []).map((p) => {
    const vendorRel = Array.isArray(p.vendors) ? p.vendors[0] : p.vendors;
    return {
      id: p.id,
      purchase_date: p.purchase_date,
      vendor_name: vendorRel?.name ?? '-',
      vendor_invoice_no: p.vendor_invoice_no,
      grand_total: Number(p.grand_total ?? 0),
    };
  });

  return {
    quotation,
    salesOrder,
    deliveryOrders,
    invoices,
    purchases,
  };
}

/**
 * Ambil riwayat audit (`document_audit_log`) khusus untuk satu dokumen.
 * Dipanggil dari Server Component detail dokumen setelah otorisasi akses halaman.
 */
export async function fetchDocumentAuditHistory(
  supabase: ServerSupabase,
  docId: string,
  limit = 40,
): Promise<DocumentAuditRow[]> {
  let reader: { from: (table: string) => unknown } = supabase as unknown as {
    from: (table: string) => unknown;
  };
  try {
    reader = createAdminClient() as unknown as {
      from: (table: string) => unknown;
    };
  } catch {
    // Fallback ke client user jika service role tidak tersedia
  }

  const runQuery = async (orderCol: 'changed_at' | 'created_at'): Promise<{ data: RawAuditRow[] | null; error: { message: string } | null }> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client = reader as any;
    return client
      .from('document_audit_log')
      .select('id, table_name, action, changed_by, old_data, new_data, changed_at, created_at')
      .or(`doc_id.eq.${docId},record_id.eq.${docId}`)
      .order(orderCol, { ascending: false })
      .limit(limit);
  };

  let res = await runQuery('changed_at');
  if (res.error && /column .*changed_at.* does not exist/i.test(res.error.message)) {
    res = await runQuery('created_at');
  }
  if (res.error) {
    // Jika kolom select kedua tidak ada, fallback ke select('*')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client = reader as any;
    res = await client
      .from('document_audit_log')
      .select('*')
      .or(`doc_id.eq.${docId},record_id.eq.${docId}`)
      .limit(limit);
  }
  if (res.error || !res.data) return [];

  return res.data.map((r, idx) => ({
    id: String(r.id ?? idx),
    table_name: r.table_name ?? '-',
    action: (r.action ?? '-').toUpperCase(),
    changed_by: r.changed_by ?? null,
    timestamp: r.changed_at ?? r.created_at ?? null,
    old_data: r.old_data ?? null,
    new_data: r.new_data ?? null,
  }));
}
