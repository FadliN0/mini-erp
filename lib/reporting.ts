import { todayJakartaISO } from '@/lib/invoice-terms';
import { diffCalendarDays } from '@/lib/quotation-status';

/**
 * Helper definisi angka keuangan bersama untuk seluruh mini-ERP:
 *   - Omset      = Σ grand_total invoice non-Cancelled per tanggal terbit invoice
 *   - Uang Masuk = Σ amount_paid payments per tanggal bayar (payment_date)
 *   - Piutang    = Saldo invoice non-Cancelled per tanggal potong (as-of),
 *                  dihitung dari invoice (created_at <= asOf) dikurangi
 *                  payments (payment_date <= asOf).
 *
 * Dipakai bersama oleh Dashboard, Monitoring Eksekutif, Target & KPI, dan Pusat Laporan
 * agar angka di seluruh halaman selalu konsisten dan reproduksibel.
 */

export function isActiveInvoiceStatus(status: string | null | undefined): boolean {
  const s = (status ?? '').trim().toLowerCase();
  return s !== 'cancelled' && s !== 'canceled';
}

export function toJakartaDateKey(
  iso: string | null | undefined,
  fallback?: string,
): string {
  if (!iso) return fallback ?? '';
  const trimmed = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return fallback ?? '';
  return todayJakartaISO(d);
}

export function toMonthKey(year: number, month1To12: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}`;
}

export type ReportingSiteAddressLike = {
  id?: string;
  site_code?: string | null;
  site_name?: string | null;
  complete_address?: string | null;
};

export type ReportingInvoiceLike = {
  id: string;
  invoice_number?: string | null;
  customer_id?: string | null;
  grand_total: number | null;
  due_date: string | null;
  status: string | null;
  created_at: string | null;
  payment_category?: string | null;
  customers?:
    | { id?: string; company_name?: string | null; logo_path?: string | null }
    | Array<{ id?: string; company_name?: string | null; logo_path?: string | null }>
    | null;
  sales_orders?:
    | {
        address_id?: string | null;
        customer_addresses?:
          | ReportingSiteAddressLike
          | ReportingSiteAddressLike[]
          | null;
      }
    | Array<{
        address_id?: string | null;
        customer_addresses?:
          | ReportingSiteAddressLike
          | ReportingSiteAddressLike[]
          | null;
      }>
    | null;
};

export type ReportingPaymentLike = {
  id?: string;
  invoice_id: string;
  amount_paid: number | null;
  payment_date: string | null;
};

export function unwrapOne<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

/**
 * Omset bulan tertentu (YYYY-MM) berdasarkan tanggal terbit invoice.
 */
export function computeMonthlyOmset(
  invoices: ReportingInvoiceLike[],
  monthKey: string,
): number {
  let total = 0;
  for (const inv of invoices) {
    if (!isActiveInvoiceStatus(inv.status)) continue;
    const invDate = toJakartaDateKey(inv.created_at);
    if (invDate && invDate.startsWith(monthKey)) {
      total += Number(inv.grand_total ?? 0);
    }
  }
  return total;
}

/**
 * Omset tahunan (YTD / satu tahun kalender YYYY) berdasarkan tanggal terbit invoice.
 */
export function computeYearlyOmset(
  invoices: ReportingInvoiceLike[],
  year: number,
): number {
  return computeMonthlyOmset(invoices, `${year}-`);
}

/**
 * Omset per pelanggan untuk bulan tertentu (YYYY-MM) — dipakai Target & KPI.
 */
export function computeOmsetByCustomer(
  invoices: ReportingInvoiceLike[],
  monthKey: string,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const inv of invoices) {
    if (!isActiveInvoiceStatus(inv.status)) continue;
    if (!inv.customer_id) continue;
    const invDate = toJakartaDateKey(inv.created_at);
    if (!invDate || !invDate.startsWith(monthKey)) continue;
    map.set(
      inv.customer_id,
      (map.get(inv.customer_id) ?? 0) + Number(inv.grand_total ?? 0),
    );
  }
  return map;
}

/**
 * Uang masuk (Cash-In) bulan tertentu (YYYY-MM) berdasarkan payment_date.
 */
export function computeMonthlyCashIn(
  payments: ReportingPaymentLike[],
  monthKey: string,
): number {
  let total = 0;
  for (const p of payments) {
    const payDate = toJakartaDateKey(p.payment_date);
    if (payDate && payDate.startsWith(monthKey)) {
      total += Number(p.amount_paid ?? 0);
    }
  }
  return total;
}

export type AgingBucketTotals = {
  not_due: number;
  d1_30: number;
  d31_60: number;
  d60_plus: number;
  total: number;
};

export type AsOfReceivableInvoice = {
  invoice_id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  site_id: string | null;
  site_code: string | null;
  site_name: string | null;
  invoice_date: string;
  due_date: string;
  grand_total: number;
  paid_as_of: number;
  balance_as_of: number;
  days_past_due: number;
  bucket: 'not_due' | 'd1_30' | 'd31_60' | 'd60_plus';
  payment_category: string | null;
};

export type AsOfAgingCustomer = {
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  not_due: number;
  d1_30: number;
  d31_60: number;
  d60_plus: number;
  total: number;
  overdue_invoice_count: number;
};

export type AsOfAgingSite = {
  site_key: string;
  site_id: string | null;
  site_code: string;
  site_name: string;
  customer_id: string;
  customer_name: string;
  not_due: number;
  d1_30: number;
  d31_60: number;
  d60_plus: number;
  total: number;
  overdue_invoice_count: number;
};

export type AsOfReceivablesResult = {
  asOfDate: string;
  totals: AgingBucketTotals;
  totalOverdue: number;
  overdueInvoiceCount: number;
  byCustomer: AsOfAgingCustomer[];
  bySite: AsOfAgingSite[];
  invoices: AsOfReceivableInvoice[];
};

/**
 * Hitung Piutang & Aging per tanggal potong (asOfDate, YYYY-MM-DD).
 * Reproduksibel: hanya menghitung invoice dengan invoiceDate <= asOfDate
 * dan pembayaran dengan paymentDate <= asOfDate.
 */
export function computeReceivablesAsOf(
  invoices: ReportingInvoiceLike[],
  payments: ReportingPaymentLike[],
  asOfDate: string,
  customerFilterId?: string,
  siteFilterId?: string,
): AsOfReceivablesResult {
  const paidAsOfByInvoice = new Map<string, number>();
  for (const p of payments) {
    const payDate = toJakartaDateKey(p.payment_date);
    if (!payDate || payDate > asOfDate) continue;
    paidAsOfByInvoice.set(
      p.invoice_id,
      (paidAsOfByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount_paid ?? 0),
    );
  }

  const totals: AgingBucketTotals = {
    not_due: 0,
    d1_30: 0,
    d31_60: 0,
    d60_plus: 0,
    total: 0,
  };
  let totalOverdue = 0;
  let overdueInvoiceCount = 0;

  const customerMap = new Map<string, AsOfAgingCustomer>();
  const siteMap = new Map<string, AsOfAgingSite>();
  const siteHasExplicitName = new Set<string>();
  const openInvoices: AsOfReceivableInvoice[] = [];

  for (const inv of invoices) {
    if (!isActiveInvoiceStatus(inv.status)) continue;
    if (customerFilterId && inv.customer_id !== customerFilterId) continue;

    const cust = unwrapOne(inv.customers);
    const customerId = inv.customer_id ?? cust?.id ?? 'unknown';
    const customerName = cust?.company_name?.trim() || '-';
    const customerLogoPath = cust?.logo_path ?? null;

    const soRel = unwrapOne(inv.sales_orders);
    const soAddr = soRel ? unwrapOne(soRel.customer_addresses) : null;
    const rawSiteCode = soAddr?.site_code?.trim().toUpperCase() || null;
    const siteId = rawSiteCode ? `${customerId}::${rawSiteCode}` : null;
    const siteCode = rawSiteCode;
    const explicitSiteName = soAddr?.site_name?.trim() || null;
    const siteName = rawSiteCode
      ? explicitSiteName || soAddr?.complete_address?.trim() || null
      : null;

    if (siteFilterId && siteId !== siteFilterId) continue;

    const invDate = toJakartaDateKey(inv.created_at, asOfDate);
    if (!invDate || invDate > asOfDate) continue;

    const grandTotal = Number(inv.grand_total ?? 0);
    const paidAsOf = paidAsOfByInvoice.get(inv.id) ?? 0;
    const balance = Math.max(0, grandTotal - paidAsOf);
    if (balance <= 0) continue;

    const dueDate = toJakartaDateKey(inv.due_date, asOfDate) || asOfDate;
    const daysPastDue = diffCalendarDays(asOfDate, dueDate);

    let bucket: AsOfReceivableInvoice['bucket'] = 'not_due';
    if (daysPastDue <= 0) {
      bucket = 'not_due';
      totals.not_due += balance;
    } else if (daysPastDue <= 30) {
      bucket = 'd1_30';
      totals.d1_30 += balance;
      totalOverdue += balance;
      overdueInvoiceCount += 1;
    } else if (daysPastDue <= 60) {
      bucket = 'd31_60';
      totals.d31_60 += balance;
      totalOverdue += balance;
      overdueInvoiceCount += 1;
    } else {
      bucket = 'd60_plus';
      totals.d60_plus += balance;
      totalOverdue += balance;
      overdueInvoiceCount += 1;
    }
    totals.total += balance;

    const agg = customerMap.get(customerId) ?? {
      customer_id: customerId,
      customer_name: customerName,
      customer_logo_path: customerLogoPath,
      not_due: 0,
      d1_30: 0,
      d31_60: 0,
      d60_plus: 0,
      total: 0,
      overdue_invoice_count: 0,
    };
    agg[bucket] += balance;
    agg.total += balance;
    if (daysPastDue > 0) agg.overdue_invoice_count += 1;
    customerMap.set(customerId, agg);

    const siteKey = siteId ?? `${customerId}::no_site`;
    const siteAgg = siteMap.get(siteKey) ?? {
      site_key: siteKey,
      site_id: siteId,
      site_code: siteCode ?? '—',
      site_name: siteName ?? 'Tanpa Site',
      customer_id: customerId,
      customer_name: customerName,
      not_due: 0,
      d1_30: 0,
      d31_60: 0,
      d60_plus: 0,
      total: 0,
      overdue_invoice_count: 0,
    };
    if (explicitSiteName && !siteHasExplicitName.has(siteKey)) {
      siteAgg.site_name = explicitSiteName;
      siteHasExplicitName.add(siteKey);
    }
    siteAgg[bucket] += balance;
    siteAgg.total += balance;
    if (daysPastDue > 0) siteAgg.overdue_invoice_count += 1;
    siteMap.set(siteKey, siteAgg);

    openInvoices.push({
      invoice_id: inv.id,
      invoice_number: inv.invoice_number ?? '-',
      customer_id: customerId,
      customer_name: customerName,
      customer_logo_path: customerLogoPath,
      site_id: siteId,
      site_code: siteCode,
      site_name: siteName,
      invoice_date: invDate,
      due_date: dueDate,
      grand_total: grandTotal,
      paid_as_of: paidAsOf,
      balance_as_of: balance,
      days_past_due: daysPastDue,
      bucket,
      payment_category: inv.payment_category ?? null,
    });
  }

  const byCustomer = Array.from(customerMap.values()).sort(
    (a, b) => b.total - a.total,
  );
  const bySite = Array.from(siteMap.values()).sort(
    (a, b) => b.total - a.total,
  );
  openInvoices.sort((a, b) => b.days_past_due - a.days_past_due);

  return {
    asOfDate,
    totals,
    totalOverdue,
    overdueInvoiceCount,
    byCustomer,
    bySite,
    invoices: openInvoices,
  };
}
