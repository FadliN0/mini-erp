'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAtasan, requireUser } from '@/lib/auth-guards';
import { getErrorMessage } from '@/lib/errors';
import { todayJakartaISO } from '@/lib/invoice-terms';
import { diffCalendarDays } from '@/lib/quotation-status';
import {
  computeReceivablesAsOf,
  isActiveInvoiceStatus,
  toJakartaDateKey,
  unwrapOne,
  type AsOfReceivablesResult,
} from '@/lib/reporting';
import { isSoNotBilled } from '@/lib/sales-order-billing';
import type { Tables } from '@/lib/database.types';

type ActionResult<T> = { success: true; data: T } | { success: false; error: string };

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ags',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function fmtMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12) return `${MONTH_SHORT[idx]} ${y}`;
  return monthKey;
}

// ─── 1. LAPORAN PENJUALAN (BASIS: TANGGAL TERBIT INVOICE) ────────────────────
export type SalesReportRow = {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  so_id: string;
  so_number: string;
  payment_category: string | null;
  status: string;
  grand_total: number;
  amount_paid: number;
};

export type MonthlyChartPoint = {
  monthKey: string;
  label: string;
  amount: number;
};

export type SalesReportResult = {
  rows: SalesReportRow[];
  monthlyChart: MonthlyChartPoint[];
  totalOmset: number;
  invoiceCount: number;
};

export async function fetchSalesReportAction(filter: {
  startDate: string;
  endDate: string;
  customerId?: string;
}): Promise<ActionResult<SalesReportResult>> {
  const supabase = await createClient();
  try {
    await requireUser();

    let query = supabase
      .from('invoices')
      .select(
        'id, invoice_number, so_id, customer_id, grand_total, amount_paid, due_date, status, payment_category, created_at, customers(id, company_name, logo_path), sales_orders!invoices_so_id_fkey(id, so_number)',
      )
      .neq('status', 'Cancelled')
      .order('created_at', { ascending: false })
      .limit(5000);

    if (filter.customerId) {
      query = query.eq('customer_id', filter.customerId);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows: SalesReportRow[] = [];
    const monthTotals = new Map<string, number>();
    let totalOmset = 0;

    for (const inv of data ?? []) {
      if (!isActiveInvoiceStatus(inv.status)) continue;
      const invDate = toJakartaDateKey(inv.created_at);
      if (!invDate) continue;
      if (filter.startDate && invDate < filter.startDate) continue;
      if (filter.endDate && invDate > filter.endDate) continue;

      const cust = unwrapOne(inv.customers);
      const so = unwrapOne(inv.sales_orders);
      const grandTotal = Number(inv.grand_total ?? 0);

      rows.push({
        id: inv.id,
        invoice_number: inv.invoice_number,
        invoice_date: invDate,
        due_date: toJakartaDateKey(inv.due_date, invDate),
        customer_id: inv.customer_id,
        customer_name: cust?.company_name ?? '-',
        customer_logo_path: cust?.logo_path ?? null,
        so_id: inv.so_id,
        so_number: so?.so_number ?? '-',
        payment_category: inv.payment_category,
        status: inv.status ?? 'Unpaid',
        grand_total: grandTotal,
        amount_paid: Number(inv.amount_paid ?? 0),
      });

      totalOmset += grandTotal;
      const mKey = invDate.slice(0, 7);
      monthTotals.set(mKey, (monthTotals.get(mKey) ?? 0) + grandTotal);
    }

    const monthlyChart: MonthlyChartPoint[] = Array.from(monthTotals.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, amount]) => ({
        monthKey,
        label: fmtMonthLabel(monthKey),
        amount,
      }));

    return {
      success: true,
      data: {
        rows,
        monthlyChart,
        totalOmset,
        invoiceCount: rows.length,
      },
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── 2. LAPORAN PENERIMAAN / CASH-IN (BASIS: TANGGAL BAYAR) ──────────────────
export type ReceiptReportRow = {
  id: string;
  payment_date: string;
  invoice_id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  payment_method: string;
  reference_number: string | null;
  amount_paid: number;
};

export type ReceiptsReportResult = {
  rows: ReceiptReportRow[];
  monthlyChart: MonthlyChartPoint[];
  totalCashIn: number;
  paymentCount: number;
};

export async function fetchReceiptsReportAction(filter: {
  startDate: string;
  endDate: string;
  customerId?: string;
}): Promise<ActionResult<ReceiptsReportResult>> {
  const supabase = await createClient();
  try {
    await requireUser();

    let query = supabase
      .from('payments')
      .select(
        'id, invoice_id, payment_date, amount_paid, payment_method, reference_number, invoices!inner(id, invoice_number, customer_id, status, customers(id, company_name, logo_path))',
      )
      .order('payment_date', { ascending: false })
      .limit(5000);

    if (filter.startDate) {
      query = query.gte('payment_date', filter.startDate);
    }
    if (filter.endDate) {
      query = query.lte('payment_date', filter.endDate);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rows: ReceiptReportRow[] = [];
    const monthTotals = new Map<string, number>();
    let totalCashIn = 0;

    for (const p of data ?? []) {
      const inv = unwrapOne(p.invoices);
      if (!inv || !isActiveInvoiceStatus(inv.status)) continue;
      if (filter.customerId && inv.customer_id !== filter.customerId) continue;

      const payDate = toJakartaDateKey(p.payment_date);
      if (!payDate) continue;
      const cust = unwrapOne(inv.customers);
      const amount = Number(p.amount_paid ?? 0);

      rows.push({
        id: p.id,
        payment_date: payDate,
        invoice_id: inv.id,
        invoice_number: inv.invoice_number,
        customer_id: inv.customer_id,
        customer_name: cust?.company_name ?? '-',
        customer_logo_path: cust?.logo_path ?? null,
        payment_method: p.payment_method || '-',
        reference_number: p.reference_number,
        amount_paid: amount,
      });

      totalCashIn += amount;
      const mKey = payDate.slice(0, 7);
      monthTotals.set(mKey, (monthTotals.get(mKey) ?? 0) + amount);
    }

    const monthlyChart: MonthlyChartPoint[] = Array.from(monthTotals.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, amount]) => ({
        monthKey,
        label: fmtMonthLabel(monthKey),
        amount,
      }));

    return {
      success: true,
      data: {
        rows,
        monthlyChart,
        totalCashIn,
        paymentCount: rows.length,
      },
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── 3. LAPORAN PIUTANG & AGING (BASIS: TANGGAL POTONG / AS-OF) ──────────────
export async function fetchReceivablesAsOfReportAction(filter: {
  asOfDate: string;
  customerId?: string;
  siteId?: string;
}): Promise<ActionResult<AsOfReceivablesResult>> {
  const supabase = await createClient();
  try {
    await requireUser();
    const asOfDate = filter.asOfDate || todayJakartaISO();

    const [invRes, payRes] = await Promise.all([
      supabase
        .from('invoices')
        .select(
          'id, invoice_number, customer_id, so_id, grand_total, due_date, status, created_at, payment_category, customers(id, company_name, logo_path), sales_orders!invoices_so_id_fkey(address_id, customer_addresses(id, site_code, site_name, complete_address))',
        )
        .neq('status', 'Cancelled')
        .limit(5000),
      supabase
        .from('payments')
        .select('id, invoice_id, amount_paid, payment_date')
        .lte('payment_date', asOfDate)
        .limit(10000),
    ]);

    if (invRes.error) throw invRes.error;
    if (payRes.error) throw payRes.error;

    const result = computeReceivablesAsOf(
      invRes.data ?? [],
      payRes.data ?? [],
      asOfDate,
      filter.customerId || undefined,
      filter.siteId || undefined,
    );

    return { success: true, data: result };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── 4. LAPORAN PEMBELIAN & MARGIN (BASIS: TGL BELI & TGL INVOICE) ───────────
export type PurchaseReportRow = {
  id: string;
  purchase_date: string;
  vendor_id: string;
  vendor_name: string;
  vendor_invoice_no: string | null;
  so_id: string | null;
  so_number: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_logo_path: string | null;
  subtotal: number;
  ppn_amount: number;
  grand_total: number;
};

export type SoMarginReportRow = {
  so_id: string;
  so_number: string;
  so_date: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  has_invoice: boolean;
  has_purchase: boolean;
  sell_total: number;
  buy_total: number;
  margin_amount: number | null;
  margin_pct: number | null;
};

export type PurchasingMarginReportResult = {
  purchases: PurchaseReportRow[];
  totalPurchaseSpend: number;
  soMargins: SoMarginReportRow[];
  completeSellTotal: number;
  completeBuyTotal: number;
  completeMarginTotal: number;
  completeMarginPct: number | null;
  incompleteMarginCount: number;
};

export async function fetchPurchasingMarginReportAction(filter: {
  startDate: string;
  endDate: string;
  customerId?: string;
  vendorId?: string;
}): Promise<ActionResult<PurchasingMarginReportResult>> {
  const supabase = await createClient();
  try {
    await requireAtasan();

    let purQuery = supabase
      .from('purchases')
      .select(
        'id, vendor_id, so_id, purchase_date, vendor_invoice_no, subtotal, ppn_amount, grand_total, vendors(id, name), sales_orders(id, so_number, customer_id, customers(id, company_name, logo_path))',
      )
      .order('purchase_date', { ascending: false })
      .limit(3000);

    if (filter.startDate) purQuery = purQuery.gte('purchase_date', filter.startDate);
    if (filter.endDate) purQuery = purQuery.lte('purchase_date', filter.endDate);
    if (filter.vendorId) purQuery = purQuery.eq('vendor_id', filter.vendorId);

    const [purRes, soRes, invRes, allPurRes] = await Promise.all([
      purQuery,
      supabase
        .from('sales_orders')
        .select(
          'id, so_number, customer_id, status, created_at, is_delivery_only, reference_so_id, customers(id, company_name, logo_path)',
        )
        .neq('status', 'Cancelled')
        .order('created_at', { ascending: false })
        .limit(2000),
      supabase
        .from('invoices')
        .select('id, so_id, grand_total, status, created_at')
        .neq('status', 'Cancelled')
        .limit(5000),
      supabase
        .from('purchases')
        .select('id, so_id, grand_total')
        .not('so_id', 'is', null)
        .limit(5000),
    ]);

    if (purRes.error) throw purRes.error;
    if (soRes.error) throw soRes.error;
    if (invRes.error) throw invRes.error;
    if (allPurRes.error) throw allPurRes.error;

    const purchases: PurchaseReportRow[] = [];
    let totalPurchaseSpend = 0;

    for (const p of purRes.data ?? []) {
      const vendor = unwrapOne(p.vendors);
      const so = unwrapOne(p.sales_orders);
      const cust = so ? unwrapOne(so.customers) : null;
      const custId = so?.customer_id ?? cust?.id ?? null;

      if (filter.customerId && custId !== filter.customerId) continue;

      const gt = Number(p.grand_total ?? 0);
      totalPurchaseSpend += gt;

      purchases.push({
        id: p.id,
        purchase_date: p.purchase_date,
        vendor_id: p.vendor_id,
        vendor_name: vendor?.name ?? '-',
        vendor_invoice_no: p.vendor_invoice_no,
        so_id: p.so_id,
        so_number: so?.so_number ?? null,
        customer_id: custId,
        customer_name: cust?.company_name ?? null,
        customer_logo_path: cust?.logo_path ?? null,
        subtotal: Number(p.subtotal ?? gt),
        ppn_amount: Number(p.ppn_amount ?? 0),
        grand_total: gt,
      });
    }

    const invTotalBySo = new Map<string, number>();
    const hasInvBySo = new Set<string>();
    for (const inv of invRes.data ?? []) {
      if (!inv.so_id || !isActiveInvoiceStatus(inv.status)) continue;
      hasInvBySo.add(inv.so_id);
      invTotalBySo.set(
        inv.so_id,
        (invTotalBySo.get(inv.so_id) ?? 0) + Number(inv.grand_total ?? 0),
      );
    }

    const allSoRows = soRes.data ?? [];
    const soIdSet = new Set(allSoRows.map((s) => s.id));
    const deliveryOnlyRefBySo = new Map<string, string>();
    for (const s of allSoRows) {
      if (s.is_delivery_only && s.reference_so_id && soIdSet.has(s.reference_so_id)) {
        deliveryOnlyRefBySo.set(s.id, s.reference_so_id);
      }
    }

    const purTotalBySo = new Map<string, number>();
    const hasPurBySo = new Set<string>();
    const ownPurTotalBySo = new Map<string, number>();
    const hasOwnPurBySo = new Set<string>();
    for (const p of allPurRes.data ?? []) {
      if (!p.so_id) continue;
      const gt = Number(p.grand_total ?? 0);
      hasOwnPurBySo.add(p.so_id);
      ownPurTotalBySo.set(p.so_id, (ownPurTotalBySo.get(p.so_id) ?? 0) + gt);

      const targetSoId = deliveryOnlyRefBySo.get(p.so_id) ?? p.so_id;
      hasPurBySo.add(targetSoId);
      purTotalBySo.set(targetSoId, (purTotalBySo.get(targetSoId) ?? 0) + gt);
    }

    const soMargins: SoMarginReportRow[] = [];
    let completeSellTotal = 0;
    let completeBuyTotal = 0;
    let incompleteMarginCount = 0;

    for (const so of allSoRows) {
      if (filter.customerId && so.customer_id !== filter.customerId) continue;
      const soDate = toJakartaDateKey(so.created_at);
      if (!soDate) continue;
      if (filter.startDate && soDate < filter.startDate) continue;
      if (filter.endDate && soDate > filter.endDate) continue;

      if (so.is_delivery_only) {
        const hasOwnPurchase = hasOwnPurBySo.has(so.id);
        const refLinked = deliveryOnlyRefBySo.has(so.id);
        if (!refLinked && hasOwnPurchase) {
          incompleteMarginCount += 1;
          const cust = unwrapOne(so.customers);
          soMargins.push({
            so_id: so.id,
            so_number: so.so_number,
            so_date: soDate,
            customer_id: so.customer_id,
            customer_name: cust?.company_name ?? '-',
            customer_logo_path: cust?.logo_path ?? null,
            has_invoice: false,
            has_purchase: true,
            sell_total: 0,
            buy_total: ownPurTotalBySo.get(so.id) ?? 0,
            margin_amount: null,
            margin_pct: null,
          });
        }
        continue;
      }

      const hasInvoice = hasInvBySo.has(so.id);
      const hasPurchase = hasPurBySo.has(so.id);
      const sellTotal = invTotalBySo.get(so.id) ?? 0;
      const buyTotal = purTotalBySo.get(so.id) ?? 0;
      const isComplete = hasInvoice && hasPurchase;

      if (isComplete) {
        completeSellTotal += sellTotal;
        completeBuyTotal += buyTotal;
      } else if (hasInvoice || hasPurchase) {
        incompleteMarginCount += 1;
      }

      const cust = unwrapOne(so.customers);
      const marginAmount = isComplete ? sellTotal - buyTotal : null;
      const marginPct =
        isComplete && sellTotal > 0 ? ((sellTotal - buyTotal) / sellTotal) * 100 : null;

      soMargins.push({
        so_id: so.id,
        so_number: so.so_number,
        so_date: soDate,
        customer_id: so.customer_id,
        customer_name: cust?.company_name ?? '-',
        customer_logo_path: cust?.logo_path ?? null,
        has_invoice: hasInvoice,
        has_purchase: hasPurchase,
        sell_total: sellTotal,
        buy_total: buyTotal,
        margin_amount: marginAmount,
        margin_pct: marginPct,
      });
    }

    const completeMarginTotal = completeSellTotal - completeBuyTotal;
    const completeMarginPct =
      completeSellTotal > 0 ? (completeMarginTotal / completeSellTotal) * 100 : null;

    return {
      success: true,
      data: {
        purchases,
        totalPurchaseSpend,
        soMargins,
        completeSellTotal,
        completeBuyTotal,
        completeMarginTotal,
        completeMarginPct,
        incompleteMarginCount,
      },
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── 5. PERGERAKAN BARANG PER PART (DENGAN RENTANG TANGGAL) ─────────────────
export type ProductPurchaseInfo = {
  purchase_id: string;
  vendor_name: string;
  unit_price: number;
  qty: number;
  total_price: number;
  purchase_date: string;
};

export type ProductHistoryRow = Pick<
  Tables<'sales_order_items'>,
  'id' | 'qty' | 'unit_price' | 'total_price'
> & {
  products: Pick<Tables<'products'>, 'part_code' | 'part_name' | 'unit'>;
  sales_orders: Pick<
    Tables<'sales_orders'>,
    'id' | 'so_number' | 'created_at' | 'customer_id' | 'address_id' | 'is_delivery_only'
  > & {
    customers: Pick<Tables<'customers'>, 'company_name'> | null;
    customer_addresses: Pick<
      Tables<'customer_addresses'>,
      'site_code' | 'site_name' | 'complete_address'
    > | null;
  };
  purchases: ProductPurchaseInfo[];
};

function parseCompositeSiteKey(
  raw?: string,
): { customerId: string; siteCode: string } | null {
  const val = (raw ?? '').trim();
  const sepIdx = val.indexOf('::');
  if (sepIdx <= 0) return null;
  const customerId = val.slice(0, sepIdx).trim();
  const siteCode = val.slice(sepIdx + 2).trim().toUpperCase();
  if (!customerId || !siteCode) return null;
  return { customerId, siteCode };
}

export async function fetchProductHistoryAction(filter: {
  search: string;
  customerId: string;
  siteId?: string;
  startDate?: string;
  endDate?: string;
}): Promise<{ success: boolean; data?: ProductHistoryRow[]; error?: string }> {
  const supabase = await createClient();
  try {
    await requireUser();

    const parsedSite = parseCompositeSiteKey(filter.siteId);
    let matchingSiteAddressIds: string[] | null = null;
    if (parsedSite) {
      if (filter.customerId && filter.customerId !== parsedSite.customerId) {
        return { success: true, data: [] };
      }
      const { data: siteAddrs, error: siteAddrErr } = await supabase
        .from('customer_addresses')
        .select('id, site_code')
        .eq('customer_id', parsedSite.customerId)
        .not('site_code', 'is', null);
      if (siteAddrErr) throw siteAddrErr;
      matchingSiteAddressIds = (siteAddrs ?? [])
        .filter((a) => a.site_code?.trim().toUpperCase() === parsedSite.siteCode)
        .map((a) => a.id);
      if (matchingSiteAddressIds.length === 0) {
        return { success: true, data: [] };
      }
    }

    let query = supabase
      .from('sales_order_items')
      .select(`
      id, qty, unit_price, total_price,
      products!inner(part_code, part_name, unit),
      sales_orders!inner(id, so_number, created_at, customer_id, address_id, is_delivery_only, status, customers(company_name), customer_addresses(site_code, site_name, complete_address))
    `)
      .neq('sales_orders.status', 'Cancelled');

    if (filter.search.trim()) {
      query = query.or(
        `part_code.ilike.%${filter.search.trim()}%,part_name.ilike.%${filter.search.trim()}%`,
        { foreignTable: 'products' },
      );
    }
    if (filter.customerId) {
      query = query.eq('sales_orders.customer_id', filter.customerId);
    }
    if (parsedSite && matchingSiteAddressIds) {
      query = query
        .eq('sales_orders.customer_id', parsedSite.customerId)
        .in('sales_orders.address_id', matchingSiteAddressIds);
    }

    const { data, error } = await query;
    if (error) throw error;

    // Filter rentang tanggal SO berdasarkan Asia/Jakarta date key
    const rawRows = (data || []).filter((row) => {
      const soDate = toJakartaDateKey(row.sales_orders?.created_at);
      if (filter.startDate && (!soDate || soDate < filter.startDate)) return false;
      if (filter.endDate && (!soDate || soDate > filter.endDate)) return false;
      return true;
    });

    const soItemIds = rawRows.map((r) => r.id);
    const purchasesBySoItem = new Map<string, ProductPurchaseInfo[]>();
    const chunkSize = 200;

    for (let i = 0; i < soItemIds.length; i += chunkSize) {
      const chunk = soItemIds.slice(i, i + chunkSize);
      const { data: purchaseItems, error: purchaseErr } = await supabase
        .from('purchase_items')
        .select(
          'so_item_id, qty, unit_price, total_price, purchases(id, purchase_date, vendors(name))',
        )
        .in('so_item_id', chunk);

      if (purchaseErr) throw purchaseErr;

      for (const pi of purchaseItems ?? []) {
        if (!pi.so_item_id) continue;
        const purchaseRel = unwrapOne(pi.purchases);
        if (!purchaseRel) continue;
        const vendorRel = unwrapOne(purchaseRel.vendors);

        const list = purchasesBySoItem.get(pi.so_item_id) ?? [];
        list.push({
          purchase_id: purchaseRel.id,
          vendor_name: vendorRel?.name ?? '-',
          unit_price: Number(pi.unit_price),
          qty: Number(pi.qty),
          total_price: Number(pi.total_price),
          purchase_date: purchaseRel.purchase_date,
        });
        purchasesBySoItem.set(pi.so_item_id, list);
      }
    }

    const merged: ProductHistoryRow[] = rawRows.map((row) => ({
      ...row,
      purchases: purchasesBySoItem.get(row.id) ?? [],
    }));

    return { success: true, data: merged };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── 7. REKAP TRANSAKSI LENGKAP (SO - DO - INVOICE - PEMBAYARAN - AGING) ────
export type TransactionReportRow = Tables<'view_finance_reports'> & {
  is_delivery_only: boolean;
  site_id: string | null;
  site_code: string | null;
  site_name: string | null;
  due_date: string | null;
  days_past_due: number;
  aging_bucket: string;
};

export async function fetchTransactionsReportAction(filter: {
  startDate: string;
  endDate: string;
  customerId?: string;
  siteId?: string;
}): Promise<ActionResult<TransactionReportRow[]>> {
  const supabase = await createClient();
  try {
    await requireUser();
    let query = supabase
      .from('view_finance_reports')
      .select('*')
      .gte('so_date', filter.startDate)
      .lte('so_date', filter.endDate)
      .order('so_date', { ascending: false });

    if (filter.customerId) {
      query = query.eq('customer_id', filter.customerId);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rawRows = data || [];
    const soIds = Array.from(
      new Set(
        rawRows
          .map((r) => r.so_id)
          .filter((v): v is string => Boolean(v)),
      ),
    );

    const dueDateBySo = new Map<string, string>();
    const siteBySo = new Map<
      string,
      {
        site_id: string | null;
        site_code: string | null;
        site_name: string | null;
        is_delivery_only: boolean;
        grand_total: number | null;
      }
    >();
    const chunkSize = 200;
    for (let i = 0; i < soIds.length; i += chunkSize) {
      const chunk = soIds.slice(i, i + chunkSize);
      const [{ data: invRows, error: invErr }, { data: soSiteRows, error: soSiteErr }] =
        await Promise.all([
          supabase
            .from('invoices')
            .select('so_id, due_date, status')
            .in('so_id', chunk)
            .neq('status', 'Cancelled'),
          supabase
            .from('sales_orders')
            .select(
              'id, customer_id, address_id, is_delivery_only, grand_total, customer_addresses(site_code, site_name, complete_address)',
            )
            .in('id', chunk),
        ]);
      if (invErr) throw invErr;
      if (soSiteErr) throw soSiteErr;

      for (const so of soSiteRows ?? []) {
        const sRel = unwrapOne(so.customer_addresses);
        const code = sRel?.site_code?.trim().toUpperCase() || null;
        siteBySo.set(so.id, {
          site_id: code && so.customer_id ? `${so.customer_id}::${code}` : null,
          site_code: code,
          site_name: code
            ? sRel?.site_name?.trim() || sRel?.complete_address || null
            : null,
          is_delivery_only: Boolean(so.is_delivery_only),
          grand_total: so.grand_total ?? null,
        });
      }

      for (const inv of invRows ?? []) {
        if (!inv.so_id || !inv.due_date || !isActiveInvoiceStatus(inv.status)) {
          continue;
        }
        const dueKey = toJakartaDateKey(inv.due_date);
        if (!dueKey) continue;
        const prev = dueDateBySo.get(inv.so_id);
        if (!prev || dueKey < prev) {
          dueDateBySo.set(inv.so_id, dueKey);
        }
      }
    }

    const filteredRows = filter.siteId
      ? rawRows.filter((r) => {
          const sInfo = r.so_id ? siteBySo.get(r.so_id) : undefined;
          return sInfo?.site_id === filter.siteId;
        })
      : rawRows;

    const todayISO = todayJakartaISO();
    const enriched: TransactionReportRow[] = filteredRows.map((item) => {
      const payLower = (item.payment_status ?? '').toLowerCase();
      const isCancelled = payLower.includes('cancel');
      const isPaid = payLower === 'paid';
      const dueDate = item.so_id ? (dueDateBySo.get(item.so_id) ?? null) : null;
      const siteInfo = item.so_id ? siteBySo.get(item.so_id) : undefined;
      const notBilled =
        !isCancelled &&
        isSoNotBilled(
          {
            is_delivery_only: siteInfo?.is_delivery_only,
            grand_total: siteInfo?.grand_total ?? item.total_order_value,
          },
          Boolean(item.invoice_number),
        );
      const balance =
        isPaid || isCancelled || notBilled
          ? 0
          : Math.max(
              0,
              Number(item.total_order_value ?? 0) -
                Number(item.total_paid_amount ?? 0),
            );

      let daysPastDue = 0;
      let agingBucket = 'Belum Terbit';
      if (isCancelled) {
        agingBucket = 'Dibatalkan';
      } else if (notBilled) {
        agingBucket = 'Tidak Ditagih';
      } else if (!item.invoice_number) {
        agingBucket = 'Belum Terbit';
      } else if (isPaid || balance <= 0) {
        agingBucket = 'Lunas';
      } else if (dueDate) {
        const diff = diffCalendarDays(todayISO, dueDate);
        daysPastDue = Math.max(0, diff);
        if (diff <= 0) agingBucket = 'Belum Jatuh Tempo';
        else if (diff <= 30) agingBucket = 'Telat 1-30 Hari';
        else if (diff <= 60) agingBucket = 'Telat 31-60 Hari';
        else agingBucket = 'Telat >60 Hari';
      }

      return {
        ...item,
        is_delivery_only: Boolean(siteInfo?.is_delivery_only),
        total_order_value: siteInfo?.is_delivery_only
          ? 0
          : item.total_order_value,
        payment_status: notBilled ? 'Tidak Ditagih' : item.payment_status,
        site_id: siteInfo?.site_id ?? null,
        site_code: siteInfo?.site_code ?? null,
        site_name: siteInfo?.site_name ?? null,
        due_date: dueDate,
        days_past_due: daysPastDue,
        aging_bucket: agingBucket,
      };
    });

    return { success: true, data: enriched };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
export type CustomerLedgerEntry = {
  id: string;
  date: string;
  type: 'invoice' | 'payment';
  doc_number: string;
  doc_id: string;
  site_code: string | null;
  description: string;
  debit: number;
  credit: number;
  balance: number;
};

export type CustomerLedgerResult = {
  customer: {
    id: string;
    company_name: string;
    tax_id: string | null;
    email: string | null;
    phone: string | null;
  };
  siteFilter?: { code: string; name: string } | null;
  startDate: string;
  endDate: string;
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  entries: CustomerLedgerEntry[];
};

export async function fetchCustomerLedgerAction(filter: {
  customerId: string;
  siteId?: string;
  startDate: string;
  endDate: string;
}): Promise<ActionResult<CustomerLedgerResult>> {
  const supabase = await createClient();
  try {
    await requireUser();

    if (!filter.customerId) {
      return { success: false, error: 'Silakan pilih pelanggan terlebih dahulu.' };
    }

    const start = filter.startDate || '1900-01-01';
    const end = filter.endDate || todayJakartaISO();

    const parsedSite = parseCompositeSiteKey(filter.siteId);
    let matchingAddrIds: string[] | null = null;
    let resolvedSiteFilter: { code: string; name: string } | null = null;

    if (parsedSite) {
      if (parsedSite.customerId !== filter.customerId) {
        matchingAddrIds = [];
        resolvedSiteFilter = {
          code: parsedSite.siteCode,
          name: parsedSite.siteCode,
        };
      } else {
        const { data: siteAddrs, error: siteAddrErr } = await supabase
          .from('customer_addresses')
          .select('id, site_code, site_name, complete_address')
          .eq('customer_id', filter.customerId)
          .not('site_code', 'is', null);
        if (siteAddrErr) throw siteAddrErr;

        const matched = (siteAddrs ?? []).filter(
          (a) => a.site_code?.trim().toUpperCase() === parsedSite.siteCode,
        );
        matchingAddrIds = matched.map((a) => a.id);
        resolvedSiteFilter =
          matched.length > 0
            ? {
                code: parsedSite.siteCode,
                name:
                  matched.find((a) => a.site_name?.trim())?.site_name!.trim() ||
                  matched[0].complete_address,
              }
            : { code: parsedSite.siteCode, name: parsedSite.siteCode };
      }
    }

    const emptyBySiteFilter =
      matchingAddrIds !== null && matchingAddrIds.length === 0;

    let invQuery = supabase
      .from('invoices')
      .select(
        matchingAddrIds && matchingAddrIds.length > 0
          ? 'id, invoice_number, so_id, grand_total, status, created_at, due_date, sales_orders!invoices_so_id_fkey!inner(so_number, address_id, customer_addresses(site_code, site_name, complete_address))'
          : 'id, invoice_number, so_id, grand_total, status, created_at, due_date, sales_orders!invoices_so_id_fkey(so_number, address_id, customer_addresses(site_code, site_name, complete_address))',
      )
      .eq('customer_id', filter.customerId)
      .neq('status', 'Cancelled')
      .limit(5000);
    if (matchingAddrIds && matchingAddrIds.length > 0) {
      invQuery = invQuery.in('sales_orders.address_id', matchingAddrIds);
    }

    const [custRes, invRes, payRes] = await Promise.all([
      supabase
        .from('customers')
        .select('id, company_name, tax_id, email, phone')
        .eq('id', filter.customerId)
        .single(),
      emptyBySiteFilter
        ? Promise.resolve({ data: [], error: null })
        : invQuery,
      emptyBySiteFilter
        ? Promise.resolve({ data: [], error: null })
        : supabase
            .from('payments')
            .select(
              'id, invoice_id, payment_date, amount_paid, payment_method, reference_number, invoices!inner(id, invoice_number, customer_id, so_id, status, sales_orders!invoices_so_id_fkey(address_id, customer_addresses(site_code, site_name, complete_address)))',
            )
            .eq('invoices.customer_id', filter.customerId)
            .limit(10000),
    ]);

    if (custRes.error || !custRes.data) {
      return { success: false, error: 'Data pelanggan tidak ditemukan.' };
    }
    if (invRes.error) throw invRes.error;
    if (payRes.error) throw payRes.error;

    const matchingAddrIdSet = matchingAddrIds ? new Set(matchingAddrIds) : null;

    let openingDebit = 0;
    let openingCredit = 0;

    type RawEvent = Omit<CustomerLedgerEntry, 'balance'> & { sortOrder: number };
    const periodEvents: RawEvent[] = [];

    for (const inv of invRes.data ?? []) {
      if (!isActiveInvoiceStatus(inv.status)) continue;
      const invDate = toJakartaDateKey(inv.created_at);
      if (!invDate) continue;
      const amt = Number(inv.grand_total ?? 0);
      const so = unwrapOne(inv.sales_orders);
      const siteAddr = so ? unwrapOne(so.customer_addresses) : null;

      if (invDate < start) {
        openingDebit += amt;
      } else if (invDate <= end) {
        periodEvents.push({
          id: `inv-${inv.id}`,
          date: invDate,
          type: 'invoice',
          doc_number: inv.invoice_number,
          doc_id: inv.id,
          site_code: siteAddr?.site_code?.trim().toUpperCase() || null,
          description: `Tagihan Invoice${so?.so_number ? ` (${so.so_number})` : ''} · JT ${toJakartaDateKey(inv.due_date, '-')}`,
          debit: amt,
          credit: 0,
          sortOrder: 0,
        });
      }
    }

    for (const p of payRes.data ?? []) {
      const inv = unwrapOne(p.invoices);
      if (!inv || !isActiveInvoiceStatus(inv.status)) continue;
      const invSo = unwrapOne(inv.sales_orders);
      if (
        matchingAddrIdSet &&
        (!invSo?.address_id || !matchingAddrIdSet.has(invSo.address_id))
      ) {
        continue;
      }
      const payDate = toJakartaDateKey(p.payment_date);
      if (!payDate) continue;
      const amt = Number(p.amount_paid ?? 0);
      const siteAddr = invSo ? unwrapOne(invSo.customer_addresses) : null;

      if (payDate < start) {
        openingCredit += amt;
      } else if (payDate <= end) {
        periodEvents.push({
          id: `pay-${p.id}`,
          date: payDate,
          type: 'payment',
          doc_number: inv.invoice_number,
          doc_id: inv.id,
          site_code: siteAddr?.site_code?.trim().toUpperCase() || null,
          description: `Pembayaran ${p.payment_method || '-'}${p.reference_number ? ` · Ref: ${p.reference_number}` : ''}`,
          debit: 0,
          credit: amt,
          sortOrder: 1,
        });
      }
    }

    periodEvents.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.doc_number.localeCompare(b.doc_number);
    });

    const openingBalance = openingDebit - openingCredit;
    let running = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;

    const entries: CustomerLedgerEntry[] = periodEvents.map((ev) => {
      running += ev.debit - ev.credit;
      totalDebit += ev.debit;
      totalCredit += ev.credit;
      return {
        id: ev.id,
        date: ev.date,
        type: ev.type,
        doc_number: ev.doc_number,
        doc_id: ev.doc_id,
        site_code: ev.site_code,
        description: ev.description,
        debit: ev.debit,
        credit: ev.credit,
        balance: running,
      };
    });

    return {
      success: true,
      data: {
        customer: custRes.data,
        siteFilter: resolvedSiteFilter,
        startDate: start,
        endDate: end,
        openingBalance,
        totalDebit,
        totalCredit,
        closingBalance: running,
        entries,
      },
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
