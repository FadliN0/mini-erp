import type { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import {
  diffCalendarDays,
  getQuotationLostInfo,
  getQuotationStaleInfo,
} from '@/lib/quotation-status';
import {
  computeMonthlyCashIn,
  computeMonthlyOmset,
  computeReceivablesAsOf,
  computeYearlyOmset,
  toJakartaDateKey,
  unwrapOne,
} from '@/lib/reporting';
import { isSoNotBilled } from '@/lib/sales-order-billing';

type ServerClient = Awaited<ReturnType<typeof createClient>>;

const one = unwrapOne;
const toJakartaDate = toJakartaDateKey;

export type BackorderItemRow = {
  so_item_id: string;
  part_code: string;
  part_name: string;
  unit: string;
  qty_so: number;
  qty_delivered: number;
  qty_remaining: number;
  qty_bought: number;
};

export type MonitoringOrderRow = {
  so_id: string;
  so_number: string;
  po_number: string;
  is_delivery_only: boolean;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  so_date: string; // YYYY-MM-DD
  so_grand_total: number;
  purchase_status: 'belum' | 'sebagian' | 'sudah';
  delivery_status: 'belum' | 'dalam' | 'selesai';
  invoice_status: 'belum' | 'terbit' | 'tidak_ditagih';
  payment_status:
    | 'belum_invoice'
    | 'tidak_ditagih'
    | 'belum'
    | 'partial'
    | 'lunas'
    | 'overdue';
  days_since_so: number;
  stage_age_days: number;
  stage_label: string;
  is_overdue: boolean;
  is_done_no_invoice: boolean;
  is_not_purchased: boolean;
  has_backorder: boolean;
  items: BackorderItemRow[];
};

export type MonitoringMarginRow = {
  so_id: string;
  so_number: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  month_key: string; // YYYY-MM
  so_date: string;
  has_invoice: boolean;
  has_purchase: boolean;
  sell_value: number;
  buy_value: number;
  margin_amount: number | null;
  margin_pct: number | null;
};

export type MarginCustomerAggregate = {
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  complete_count: number;
  incomplete_count: number;
  sell_total: number;
  buy_total: number;
  margin_total: number;
  margin_pct: number | null;
};

export type MarginMonthAggregate = {
  month_key: string; // YYYY-MM
  complete_count: number;
  incomplete_count: number;
  sell_total: number;
  buy_total: number;
  margin_total: number;
  margin_pct: number | null;
};

export type StaleQuotationRow = {
  id: string;
  quotation_number: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  grand_total: number;
  valid_until: string | null;
  days_overdue: number;
  basis: 'valid_until' | 'age_14d';
  created_by: string;
};

export type LostQuotationRow = {
  id: string;
  quotation_number: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  grand_total: number;
  basis_date: string | null;
  age_days: number;
  created_by: string;
};

export type AgingCustomerRow = {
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

export type UpcomingInvoiceRow = {
  id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  due_date: string;
  days_until_due: number;
  balance_due: number;
  payment_category: string | null;
};

export type MonitoringSummaryAlerts = {
  overdueInvoiceCount: number;
  overdueInvoiceTotal: number;
  oldNoDoCount14d: number;
  doneNoInvoiceCount: number;
  notPurchasedSoCount: number;
  staleQuotationCount: number;
  staleQuotationTotal: number;
  lostQuotationCount: number;
  lostQuotationTotal: number;
};

export type MonitoringData = {
  todayISO: string;
  currentMonthKey: string;
  kpi: {
    currentYear: number;
    currentMonth: number;
    omsetBulanIni: number;
    targetBulanIni: number;
    omsetTahunIni: number;
    targetTahunIni: number;
    cashInBulanIni: number;
    totalPiutang: number;
    totalOverdue: number;
    marginBulanIni: number | null;
    marginPctBulanIni: number | null;
    marginCompleteCountMonth: number;
    marginIncompleteCountMonth: number;
  };
  alerts: MonitoringSummaryAlerts;
  orders: MonitoringOrderRow[];
  margins: MonitoringMarginRow[];
  marginByCustomer: MarginCustomerAggregate[];
  marginByMonth: MarginMonthAggregate[];
  staleQuotations: StaleQuotationRow[];
  lostQuotations: LostQuotationRow[];
  agingByCustomer: AgingCustomerRow[];
  agingTotals: {
    not_due: number;
    d1_30: number;
    d31_60: number;
    d60_plus: number;
    total: number;
  };
  upcomingInvoices14d: UpcomingInvoiceRow[];
  truncationWarnings: string[];
};

export async function fetchMonitoringData(
  supabase: ServerClient,
): Promise<MonitoringData> {
  const todayISO = todayJakartaISO();
  const [yearStr, monthStr] = todayISO.split('-');
  const currentYear = Number(yearStr);
  const currentMonth = Number(monthStr);
  const currentMonthKey = `${yearStr}-${monthStr}`;

  const [
    soRes,
    doRes,
    invRes,
    payRes,
    purRes,
    qoRes,
    targetRes,
  ] = await Promise.all([
    supabase
      .from('sales_orders')
      .select(
        `id, so_number, po_number, status, grand_total, created_at, customer_id,
         is_delivery_only, reference_so_id, reference_invoice_id,
         customers(id, company_name, logo_path),
         sales_order_items(id, product_id, qty, part_code, part_name, unit, products(part_code, part_name, unit))`,
        { count: 'exact' },
      )
      .neq('status', 'Cancelled')
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('delivery_orders')
      .select(
        'id, so_id, delivery_date, status, created_at, delivery_order_items(so_item_id, qty_delivered)',
        { count: 'exact' },
      )
      .limit(2000),
    supabase
      .from('invoices')
      .select(
        'id, invoice_number, so_id, customer_id, grand_total, amount_paid, due_date, status, payment_category, created_at, customers(id, company_name, logo_path)',
        { count: 'exact' },
      )
      .neq('status', 'Cancelled')
      .order('due_date', { ascending: true })
      .limit(2000),
    supabase
      .from('payments')
      .select('id, invoice_id, amount_paid, payment_date', { count: 'exact' })
      .limit(5000),
    supabase
      .from('purchases')
      .select(
        'id, so_id, grand_total, purchase_date, purchase_items(so_item_id, product_id, qty)',
        { count: 'exact' },
      )
      .limit(2000),
    supabase
      .from('quotations')
      .select(
        'id, quotation_number, customer_id, valid_until, grand_total, status, created_by, created_at, updated_at, lost_reset_at, customers(id, company_name, logo_path)',
        { count: 'exact' },
      )
      .eq('status', 'Sent')
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('company_targets')
      .select('month, target_amount')
      .eq('year', currentYear),
  ]);

  const salesOrders = soRes.data ?? [];
  const deliveryOrders = doRes.data ?? [];
  const invoices = invRes.data ?? [];
  const payments = payRes.data ?? [];
  const purchases = purRes.data ?? [];
  const sentQuotations = qoRes.data ?? [];
  const targetRows = targetRes.data ?? [];
  const targetBulanIni = Number(
    targetRows.find((r) => r.month === currentMonth)?.target_amount ?? 0,
  );
  const targetTahunIni = Number(
    targetRows.find((r) => r.month === 0)?.target_amount ?? 0,
  );
  const omsetTahunIni = computeYearlyOmset(invoices, currentYear);

  // Deteksi eksplisit bila data melampaui batas muat agar tidak terjadi pemotongan senyap
  const truncationWarnings: string[] = [];
  const checkCap = (label: string, loaded: number, total: number | null) => {
    if (total !== null && total > loaded) {
      truncationWarnings.push(
        `${label}: menampilkan ${loaded.toLocaleString('id-ID')} dari ${total.toLocaleString('id-ID')} baris`,
      );
    }
  };
  checkCap('Sales Order', salesOrders.length, soRes.count);
  checkCap('Delivery Order', deliveryOrders.length, doRes.count);
  checkCap('Invoice', invoices.length, invRes.count);
  checkCap('Pembayaran', payments.length, payRes.count);
  checkCap('Pembelian', purchases.length, purRes.count);
  checkCap('Quotation Sent', sentQuotations.length, qoRes.count);

  // 1. Index pembayaran per invoice + Cash-In bulan ini (dari helper bersama)
  const paidByInvoice = new Map<string, number>();
  for (const p of payments) {
    const amt = Number(p.amount_paid ?? 0);
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + amt);
  }
  const cashInBulanIni = computeMonthlyCashIn(payments, currentMonthKey);

  // 2. Index DO per SO + qty terkirim per so_item_id
  const dosBySo = new Map<string, typeof deliveryOrders>();
  const deliveredBySoItem = new Map<string, number>();
  for (const d of deliveryOrders) {
    const list = dosBySo.get(d.so_id) ?? [];
    list.push(d);
    dosBySo.set(d.so_id, list);

    const doItems = Array.isArray(d.delivery_order_items)
      ? d.delivery_order_items
      : [];
    for (const di of doItems) {
      deliveredBySoItem.set(
        di.so_item_id,
        (deliveredBySoItem.get(di.so_item_id) ?? 0) + Number(di.qty_delivered ?? 0),
      );
    }
  }

  // 3. Index Pembelian per SO + qty dibeli per so_item_id & per (so_id, product_id)
  const purchasesBySo = new Map<string, typeof purchases>();
  const boughtBySoItem = new Map<string, number>();
  const boughtBySoProduct = new Map<string, number>();
  for (const pur of purchases) {
    if (!pur.so_id) continue;
    const list = purchasesBySo.get(pur.so_id) ?? [];
    list.push(pur);
    purchasesBySo.set(pur.so_id, list);

    const pItems = Array.isArray(pur.purchase_items) ? pur.purchase_items : [];
    for (const pi of pItems) {
      const qty = Number(pi.qty ?? 0);
      if (pi.so_item_id) {
        boughtBySoItem.set(
          pi.so_item_id,
          (boughtBySoItem.get(pi.so_item_id) ?? 0) + qty,
        );
      } else {
        const key = `${pur.so_id}:${pi.product_id}`;
        boughtBySoProduct.set(key, (boughtBySoProduct.get(key) ?? 0) + qty);
      }
    }
  }

  // 4. Index Invoice per SO + hitung Omzet bulan ini & Aging Piutang via helper bersama
  const invoicesBySo = new Map<string, typeof invoices>();
  for (const inv of invoices) {
    if (inv.so_id) {
      const list = invoicesBySo.get(inv.so_id) ?? [];
      list.push(inv);
      invoicesBySo.set(inv.so_id, list);
    }
  }

  const omsetBulanIni = computeMonthlyOmset(invoices, currentMonthKey);
  const asOfReceivables = computeReceivablesAsOf(invoices, payments, todayISO);
  const totalPiutang = asOfReceivables.totals.total;
  const totalOverdue = asOfReceivables.totalOverdue;
  const overdueInvoiceCount = asOfReceivables.overdueInvoiceCount;
  const agingByCustomer: AgingCustomerRow[] = asOfReceivables.byCustomer;
  const agingTotals = asOfReceivables.totals;

  const upcomingInvoices14d: UpcomingInvoiceRow[] = asOfReceivables.invoices
    .filter((inv) => inv.days_past_due <= 0 && Math.abs(inv.days_past_due) <= 14)
    .map((inv) => ({
      id: inv.invoice_id,
      invoice_number: inv.invoice_number,
      customer_id: inv.customer_id,
      customer_name: inv.customer_name,
      customer_logo_path: inv.customer_logo_path,
      due_date: inv.due_date,
      days_until_due: Math.abs(inv.days_past_due),
      balance_due: inv.balance_as_of,
      payment_category: inv.payment_category,
    }))
    .sort((a, b) => a.days_until_due - b.days_until_due);

  // 5. Bangun Monitoring Pesanan (5 tahap + Backorder) & Margin per Pesanan
  const orders: MonitoringOrderRow[] = [];
  const margins: MonitoringMarginRow[] = [];
  const marginCustomerMap = new Map<string, MarginCustomerAggregate>();
  const marginMonthMap = new Map<string, MarginMonthAggregate>();

  let oldNoDoCount14d = 0;
  let doneNoInvoiceCount = 0;
  let notPurchasedSoCount = 0;

  let sellCompleteMonth = 0;
  let buyCompleteMonth = 0;
  let marginCompleteCountMonth = 0;
  let marginIncompleteCountMonth = 0;

  // Alokasi biaya & penyatuan grup pembelian antara SO Delivery-Only dan SO referensinya
  const soIdSet = new Set(salesOrders.map((s) => s.id));
  const extraBuyByRefSo = new Map<string, number>();
  const extraPurchaseCountByRefSo = new Map<string, number>();
  const childDoSosByRefSo = new Map<string, string[]>();
  for (const so of salesOrders) {
    if (!so.is_delivery_only || !so.reference_so_id) continue;
    const childList = childDoSosByRefSo.get(so.reference_so_id) ?? [];
    childList.push(so.id);
    childDoSosByRefSo.set(so.reference_so_id, childList);

    if (!soIdSet.has(so.reference_so_id)) continue;
    const refSoPurs = purchasesBySo.get(so.id) ?? [];
    if (refSoPurs.length === 0) continue;
    const sumBuy = refSoPurs.reduce(
      (sum, p) => sum + Number(p.grand_total ?? 0),
      0,
    );
    extraBuyByRefSo.set(
      so.reference_so_id,
      (extraBuyByRefSo.get(so.reference_so_id) ?? 0) + sumBuy,
    );
    extraPurchaseCountByRefSo.set(
      so.reference_so_id,
      (extraPurchaseCountByRefSo.get(so.reference_so_id) ?? 0) +
        refSoPurs.length,
    );
  }

  for (const so of salesOrders) {
    const cust = one(so.customers);
    const customerName = cust?.company_name ?? '-';
    const customerLogoPath = cust?.logo_path ?? null;
    const soDate = toJakartaDate(so.created_at, todayISO);
    const daysSinceSo = Math.max(0, diffCalendarDays(todayISO, soDate));

    // Grup SO pembelian: SO Delivery-Only & SO referensinya dibaca sebagai 1 kesatuan
    const purchaseGroupRootId =
      so.is_delivery_only && so.reference_so_id ? so.reference_so_id : so.id;
    const purchaseGroupIds = Array.from(
      new Set([
        so.id,
        purchaseGroupRootId,
        ...(childDoSosByRefSo.get(purchaseGroupRootId) ?? []),
      ]),
    );

    const soItemsRaw = Array.isArray(so.sales_order_items)
      ? so.sales_order_items
      : [];

    const backorderItems: BackorderItemRow[] = soItemsRaw.map((it) => {
      const prod = one(it.products);
      const qtySo = Number(it.qty ?? 0);
      const qtyDelivered = deliveredBySoItem.get(it.id) ?? 0;
      const qtyBoughtExact = boughtBySoItem.get(it.id) ?? 0;
      const qtyBoughtGroup = purchaseGroupIds.reduce(
        (sum, gid) => sum + (boughtBySoProduct.get(`${gid}:${it.product_id}`) ?? 0),
        0,
      );
      const qtyBoughtFallback =
        qtyBoughtExact > 0 ? qtyBoughtExact : qtyBoughtGroup;

      return {
        so_item_id: it.id,
        part_code: it.part_code || prod?.part_code || '-',
        part_name: it.part_name || prod?.part_name || '-',
        unit: it.unit || prod?.unit || 'PCS',
        qty_so: qtySo,
        qty_delivered: qtyDelivered,
        qty_remaining: Math.max(0, qtySo - qtyDelivered),
        qty_bought: qtyBoughtFallback,
      };
    });

    const soPurchases = purchasesBySo.get(so.id) ?? [];
    const groupPurchaseCount = purchaseGroupIds.reduce(
      (sum, gid) => sum + (purchasesBySo.get(gid)?.length ?? 0),
      0,
    );
    const soDOs = dosBySo.get(so.id) ?? [];
    const soInvoices = invoicesBySo.get(so.id) ?? [];

    // Status Pembelian (memperhitungkan grup SO referensi + Delivery-Only)
    let purchaseStatus: 'belum' | 'sebagian' | 'sudah' = 'belum';
    if (groupPurchaseCount > 0) {
      const allItemsBought =
        backorderItems.length > 0 &&
        backorderItems.every((it) => it.qty_bought >= it.qty_so);
      purchaseStatus = allItemsBought ? 'sudah' : 'sebagian';
    }

    // Status Pengiriman
    let deliveryStatus: 'belum' | 'dalam' | 'selesai' = 'belum';
    if (so.status === 'Completed') {
      deliveryStatus = 'selesai';
    } else if (soDOs.length > 0) {
      const allDelivered =
        backorderItems.length > 0 &&
        backorderItems.every((it) => it.qty_remaining <= 0);
      deliveryStatus = allDelivered ? 'selesai' : 'dalam';
    }

    // Status Invoice & Pembayaran
    const hasActiveInvoice = soInvoices.length > 0;
    const notBilled = isSoNotBilled(so, hasActiveInvoice);
    const invoiceStatus: MonitoringOrderRow['invoice_status'] = notBilled
      ? 'tidak_ditagih'
      : hasActiveInvoice
        ? 'terbit'
        : 'belum';

    let sellValue = 0;
    let totalPaidSo = 0;
    let maxOverdueDaysSo = 0;
    let latestInvoiceDate = soDate;

    if (!notBilled) {
      for (const inv of soInvoices) {
        const gt = Number(inv.grand_total ?? 0);
        const paid = paidByInvoice.get(inv.id) ?? Number(inv.amount_paid ?? 0);
        sellValue += gt;
        totalPaidSo += paid;

        const invDate = toJakartaDate(inv.created_at, soDate);
        if (invDate > latestInvoiceDate) latestInvoiceDate = invDate;

        if (gt > paid) {
          const dueDate = toJakartaDate(inv.due_date, todayISO);
          const past = diffCalendarDays(todayISO, dueDate);
          if (past > maxOverdueDaysSo) maxOverdueDaysSo = past;
        }
      }
    }

    let paymentStatus: MonitoringOrderRow['payment_status'] = 'belum_invoice';
    if (notBilled) {
      paymentStatus = 'tidak_ditagih';
    } else if (hasActiveInvoice) {
      if (sellValue > 0 && totalPaidSo >= sellValue) {
        paymentStatus = 'lunas';
      } else if (maxOverdueDaysSo > 0) {
        paymentStatus = 'overdue';
      } else if (totalPaidSo > 0) {
        paymentStatus = 'partial';
      } else {
        paymentStatus = 'belum';
      }
    }

    // Tanggal DO terbaru
    let latestDoDate = soDate;
    for (const d of soDOs) {
      const dDate = toJakartaDate(d.delivery_date || d.created_at, soDate);
      if (dDate > latestDoDate) latestDoDate = dDate;
    }

    // Umur tahap saat ini
    let stageAgeDays = 0;
    let stageLabel = 'Selesai';
    if (notBilled) {
      if (deliveryStatus === 'selesai') {
        stageLabel = 'Selesai (Tidak Ditagih)';
      } else if (deliveryStatus === 'dalam') {
        stageAgeDays = Math.max(0, diffCalendarDays(todayISO, latestDoDate));
        stageLabel = `Kirim parsial (${stageAgeDays} hr)`;
      } else {
        stageAgeDays = daysSinceSo;
        stageLabel =
          purchaseStatus === 'belum'
            ? `Belum dibeli & belum DO (${stageAgeDays} hr)`
            : `Menunggu barang / DO (${stageAgeDays} hr)`;
      }
    } else if (paymentStatus === 'overdue') {
      stageAgeDays = maxOverdueDaysSo;
      stageLabel = `Telat bayar ${stageAgeDays} hr`;
    } else if (deliveryStatus === 'selesai' && invoiceStatus === 'belum') {
      stageAgeDays = Math.max(0, diffCalendarDays(todayISO, latestDoDate));
      stageLabel = `DO selesai, belum invoice (${stageAgeDays} hr)`;
    } else if (deliveryStatus === 'belum') {
      stageAgeDays = daysSinceSo;
      stageLabel =
        purchaseStatus === 'belum'
          ? `Belum dibeli & belum DO (${stageAgeDays} hr)`
          : `Menunggu barang / DO (${stageAgeDays} hr)`;
    } else if (deliveryStatus === 'dalam') {
      stageAgeDays = Math.max(0, diffCalendarDays(todayISO, latestDoDate));
      stageLabel = `Kirim parsial (${stageAgeDays} hr)`;
    } else if (paymentStatus === 'belum' || paymentStatus === 'partial') {
      stageAgeDays = Math.max(0, diffCalendarDays(todayISO, latestInvoiceDate));
      stageLabel = `Menunggu bayar (${stageAgeDays} hr)`;
    }

    const isOverdue = !notBilled && paymentStatus === 'overdue';
    const isDoneNoInvoice =
      !notBilled && deliveryStatus === 'selesai' && invoiceStatus === 'belum';
    const isNotPurchased =
      purchaseStatus === 'belum' && deliveryStatus !== 'selesai';
    const hasBackorder = backorderItems.some((it) => it.qty_remaining > 0);

    if (deliveryStatus === 'belum' && daysSinceSo > 14) oldNoDoCount14d += 1;
    if (isDoneNoInvoice) doneNoInvoiceCount += 1;
    if (isNotPurchased) notPurchasedSoCount += 1;

    orders.push({
      so_id: so.id,
      so_number: so.so_number,
      po_number: so.po_number,
      is_delivery_only: Boolean(so.is_delivery_only),
      customer_id: so.customer_id,
      customer_name: customerName,
      customer_logo_path: customerLogoPath,
      so_date: soDate,
      so_grand_total: so.is_delivery_only ? 0 : Number(so.grand_total ?? 0),
      purchase_status: purchaseStatus,
      delivery_status: deliveryStatus,
      invoice_status: invoiceStatus,
      payment_status: paymentStatus,
      days_since_so: daysSinceSo,
      stage_age_days: stageAgeDays,
      stage_label: stageLabel,
      is_overdue: isOverdue,
      is_done_no_invoice: isDoneNoInvoice,
      is_not_purchased: isNotPurchased,
      has_backorder: hasBackorder,
      items: backorderItems,
    });

    // Margin per Pesanan
    // Untuk SO Delivery-Only: revenue tidak dihitung; pembelian dibebankan ke SO referensinya
    // (bila referensi kosong & ada pembelian, tandai data beli belum lengkap tanpa menggeser margin SO lain).
    const ownBuyValue = soPurchases.reduce(
      (sum, p) => sum + Number(p.grand_total ?? 0),
      0,
    );
    if (so.is_delivery_only) {
      const refLinked = Boolean(so.reference_so_id && soIdSet.has(so.reference_so_id));
      if (!refLinked && soPurchases.length > 0) {
        margins.push({
          so_id: so.id,
          so_number: so.so_number,
          customer_id: so.customer_id,
          customer_name: customerName,
          customer_logo_path: customerLogoPath,
          month_key: soDate.slice(0, 7),
          so_date: soDate,
          has_invoice: false,
          has_purchase: true,
          sell_value: 0,
          buy_value: ownBuyValue,
          margin_amount: null,
          margin_pct: null,
        });
      }
      continue;
    }

    const buyValue = ownBuyValue + (extraBuyByRefSo.get(so.id) ?? 0);
    const hasInvoice = soInvoices.length > 0;
    const hasPurchase =
      soPurchases.length > 0 || (extraPurchaseCountByRefSo.get(so.id) ?? 0) > 0;
    const isMarginComplete = hasInvoice && hasPurchase;
    const marginAmount = isMarginComplete ? sellValue - buyValue : null;
    const marginPct =
      isMarginComplete && sellValue > 0
        ? ((sellValue - buyValue) / sellValue) * 100
        : null;

    const monthKey = (hasInvoice ? latestInvoiceDate : soDate).slice(0, 7);

    margins.push({
      so_id: so.id,
      so_number: so.so_number,
      customer_id: so.customer_id,
      customer_name: customerName,
      customer_logo_path: customerLogoPath,
      month_key: monthKey,
      so_date: soDate,
      has_invoice: hasInvoice,
      has_purchase: hasPurchase,
      sell_value: sellValue,
      buy_value: buyValue,
      margin_amount: marginAmount,
      margin_pct: marginPct,
    });

    if (monthKey === currentMonthKey && hasInvoice) {
      if (isMarginComplete) {
        sellCompleteMonth += sellValue;
        buyCompleteMonth += buyValue;
        marginCompleteCountMonth += 1;
      } else {
        marginIncompleteCountMonth += 1;
      }
    }

    // Agregat Margin per Customer (hanya menghitung SO yang sudah punya invoice)
    if (hasInvoice) {
      const cAgg = marginCustomerMap.get(so.customer_id) ?? {
        customer_id: so.customer_id,
        customer_name: customerName,
        customer_logo_path: customerLogoPath,
        complete_count: 0,
        incomplete_count: 0,
        sell_total: 0,
        buy_total: 0,
        margin_total: 0,
        margin_pct: null,
      };
      if (isMarginComplete) {
        cAgg.complete_count += 1;
        cAgg.sell_total += sellValue;
        cAgg.buy_total += buyValue;
        cAgg.margin_total = cAgg.sell_total - cAgg.buy_total;
        cAgg.margin_pct =
          cAgg.sell_total > 0
            ? (cAgg.margin_total / cAgg.sell_total) * 100
            : null;
      } else {
        cAgg.incomplete_count += 1;
      }
      marginCustomerMap.set(so.customer_id, cAgg);

      const mAgg = marginMonthMap.get(monthKey) ?? {
        month_key: monthKey,
        complete_count: 0,
        incomplete_count: 0,
        sell_total: 0,
        buy_total: 0,
        margin_total: 0,
        margin_pct: null,
      };
      if (isMarginComplete) {
        mAgg.complete_count += 1;
        mAgg.sell_total += sellValue;
        mAgg.buy_total += buyValue;
        mAgg.margin_total = mAgg.sell_total - mAgg.buy_total;
        mAgg.margin_pct =
          mAgg.sell_total > 0
            ? (mAgg.margin_total / mAgg.sell_total) * 100
            : null;
      } else {
        mAgg.incomplete_count += 1;
      }
      marginMonthMap.set(monthKey, mAgg);
    }
  }

  const marginByCustomer = Array.from(marginCustomerMap.values()).sort(
    (a, b) => b.sell_total - a.sell_total,
  );
  const marginByMonth = Array.from(marginMonthMap.values()).sort((a, b) =>
    b.month_key.localeCompare(a.month_key),
  );

  // 6. Quotation Expired & Quotation Lost (>30 hari)
  const staleQuotations: StaleQuotationRow[] = [];
  let staleQuotationTotal = 0;
  const lostQuotations: LostQuotationRow[] = [];
  let lostQuotationTotal = 0;

  for (const q of sentQuotations) {
    const cust = one(q.customers);
    const gt = Number(q.grand_total ?? 0);
    const lostInfo = getQuotationLostInfo(q, todayISO);
    if (lostInfo.isLost) {
      lostQuotationTotal += gt;
      lostQuotations.push({
        id: q.id,
        quotation_number: q.quotation_number,
        customer_id: q.customer_id,
        customer_name: cust?.company_name ?? '-',
        customer_logo_path: cust?.logo_path ?? null,
        grand_total: gt,
        basis_date: lostInfo.basisDate,
        age_days: lostInfo.ageDays,
        created_by: q.created_by?.trim() || 'Fatin',
      });
      continue;
    }

    const info = getQuotationStaleInfo(q, todayISO);
    if (!info.isStale || !info.basis) continue;
    staleQuotationTotal += gt;
    staleQuotations.push({
      id: q.id,
      quotation_number: q.quotation_number,
      customer_id: q.customer_id,
      customer_name: cust?.company_name ?? '-',
      customer_logo_path: cust?.logo_path ?? null,
      grand_total: gt,
      valid_until: q.valid_until,
      days_overdue: info.daysOverdue,
      basis: info.basis,
      created_by: q.created_by?.trim() || 'Fatin',
    });
  }
  staleQuotations.sort((a, b) => b.days_overdue - a.days_overdue);
  lostQuotations.sort((a, b) => b.age_days - a.age_days);

  const marginBulanIni =
    marginCompleteCountMonth > 0 ? sellCompleteMonth - buyCompleteMonth : null;
  const marginPctBulanIni =
    marginBulanIni !== null && sellCompleteMonth > 0
      ? (marginBulanIni / sellCompleteMonth) * 100
      : null;

  return {
    todayISO,
    currentMonthKey,
    kpi: {
      currentYear,
      currentMonth,
      omsetBulanIni,
      targetBulanIni,
      omsetTahunIni,
      targetTahunIni,
      cashInBulanIni,
      totalPiutang,
      totalOverdue,
      marginBulanIni,
      marginPctBulanIni,
      marginCompleteCountMonth,
      marginIncompleteCountMonth,
    },
    alerts: {
      overdueInvoiceCount,
      overdueInvoiceTotal: totalOverdue,
      oldNoDoCount14d,
      doneNoInvoiceCount,
      notPurchasedSoCount,
      staleQuotationCount: staleQuotations.length,
      staleQuotationTotal,
      lostQuotationCount: lostQuotations.length,
      lostQuotationTotal,
    },
    orders,
    margins,
    marginByCustomer,
    marginByMonth,
    staleQuotations,
    lostQuotations,
    agingByCustomer,
    agingTotals,
    upcomingInvoices14d,
    truncationWarnings,
  };
}
