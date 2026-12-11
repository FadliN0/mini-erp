import type { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import { diffCalendarDays, getQuotationStaleInfo } from '@/lib/quotation-status';

type ServerClient = Awaited<ReturnType<typeof createClient>>;

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

function toJakartaDate(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return iso.trim();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return todayJakartaISO(d);
}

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
  customer_id: string;
  customer_name: string;
  customer_logo_path: string | null;
  so_date: string; // YYYY-MM-DD
  so_grand_total: number;
  purchase_status: 'belum' | 'sebagian' | 'sudah';
  delivery_status: 'belum' | 'dalam' | 'selesai';
  invoice_status: 'belum' | 'terbit';
  payment_status: 'belum_invoice' | 'belum' | 'partial' | 'lunas' | 'overdue';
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
};

export type MonitoringData = {
  todayISO: string;
  currentMonthKey: string;
  kpi: {
    omsetBulanIni: number;
    targetBulanIni: number;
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
        'id, quotation_number, customer_id, valid_until, grand_total, status, created_by, created_at, updated_at, customers(id, company_name, logo_path)',
        { count: 'exact' },
      )
      .eq('status', 'Sent')
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('company_targets')
      .select('target_amount')
      .eq('month', currentMonth)
      .eq('year', currentYear)
      .maybeSingle(),
  ]);

  const salesOrders = soRes.data ?? [];
  const deliveryOrders = doRes.data ?? [];
  const invoices = invRes.data ?? [];
  const payments = payRes.data ?? [];
  const purchases = purRes.data ?? [];
  const sentQuotations = qoRes.data ?? [];
  const targetBulanIni = Number(targetRes.data?.target_amount ?? 0);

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

  // 1. Index pembayaran per invoice + Cash-In bulan ini
  const paidByInvoice = new Map<string, number>();
  let cashInBulanIni = 0;
  for (const p of payments) {
    const amt = Number(p.amount_paid ?? 0);
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + amt);
    if (p.payment_date && p.payment_date.startsWith(currentMonthKey)) {
      cashInBulanIni += amt;
    }
  }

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

  // 4. Index Invoice per SO + hitung Omzet bulan ini, Aging Piutang, dan Jatuh Tempo 14 hari
  const invoicesBySo = new Map<string, typeof invoices>();
  let omsetBulanIni = 0;
  let totalPiutang = 0;
  let totalOverdue = 0;
  let overdueInvoiceCount = 0;

  const agingMap = new Map<string, AgingCustomerRow>();
  const agingTotals = {
    not_due: 0,
    d1_30: 0,
    d31_60: 0,
    d60_plus: 0,
    total: 0,
  };
  const upcomingInvoices14d: UpcomingInvoiceRow[] = [];

  for (const inv of invoices) {
    if (inv.so_id) {
      const list = invoicesBySo.get(inv.so_id) ?? [];
      list.push(inv);
      invoicesBySo.set(inv.so_id, list);
    }

    const invDate = toJakartaDate(inv.created_at, todayISO);
    const invTotal = Number(inv.grand_total ?? 0);
    if (invDate.startsWith(currentMonthKey)) {
      omsetBulanIni += invTotal;
    }

    const paid = paidByInvoice.get(inv.id) ?? Number(inv.amount_paid ?? 0);
    const balance = Math.max(0, invTotal - paid);
    if (balance <= 0) continue;

    totalPiutang += balance;

    const cust = one(inv.customers);
    const customerId = inv.customer_id;
    const customerName = cust?.company_name ?? '-';
    const customerLogoPath = cust?.logo_path ?? null;

    const dueDate = toJakartaDate(inv.due_date, todayISO);
    const daysPastDue = diffCalendarDays(todayISO, dueDate);

    const bucket = agingMap.get(customerId) ?? {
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

    if (daysPastDue <= 0) {
      bucket.not_due += balance;
      agingTotals.not_due += balance;
      const daysUntilDue = Math.abs(daysPastDue);
      if (daysUntilDue <= 14) {
        upcomingInvoices14d.push({
          id: inv.id,
          invoice_number: inv.invoice_number,
          customer_id: customerId,
          customer_name: customerName,
          customer_logo_path: customerLogoPath,
          due_date: dueDate,
          days_until_due: daysUntilDue,
          balance_due: balance,
          payment_category: inv.payment_category,
        });
      }
    } else {
      totalOverdue += balance;
      overdueInvoiceCount += 1;
      bucket.overdue_invoice_count += 1;
      if (daysPastDue <= 30) {
        bucket.d1_30 += balance;
        agingTotals.d1_30 += balance;
      } else if (daysPastDue <= 60) {
        bucket.d31_60 += balance;
        agingTotals.d31_60 += balance;
      } else {
        bucket.d60_plus += balance;
        agingTotals.d60_plus += balance;
      }
    }
    bucket.total += balance;
    agingTotals.total += balance;
    agingMap.set(customerId, bucket);
  }

  const agingByCustomer = Array.from(agingMap.values()).sort(
    (a, b) => b.total - a.total,
  );
  upcomingInvoices14d.sort((a, b) => a.days_until_due - b.days_until_due);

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

  for (const so of salesOrders) {
    const cust = one(so.customers);
    const customerName = cust?.company_name ?? '-';
    const customerLogoPath = cust?.logo_path ?? null;
    const soDate = toJakartaDate(so.created_at, todayISO);
    const daysSinceSo = Math.max(0, diffCalendarDays(todayISO, soDate));

    const soItemsRaw = Array.isArray(so.sales_order_items)
      ? so.sales_order_items
      : [];

    const backorderItems: BackorderItemRow[] = soItemsRaw.map((it) => {
      const prod = one(it.products);
      const qtySo = Number(it.qty ?? 0);
      const qtyDelivered = deliveredBySoItem.get(it.id) ?? 0;
      const qtyBoughtExact = boughtBySoItem.get(it.id) ?? 0;
      const qtyBoughtFallback =
        qtyBoughtExact > 0
          ? qtyBoughtExact
          : boughtBySoProduct.get(`${so.id}:${it.product_id}`) ?? 0;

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
    const soDOs = dosBySo.get(so.id) ?? [];
    const soInvoices = invoicesBySo.get(so.id) ?? [];

    // Status Pembelian
    let purchaseStatus: 'belum' | 'sebagian' | 'sudah' = 'belum';
    if (soPurchases.length > 0) {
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
    const invoiceStatus: 'belum' | 'terbit' =
      soInvoices.length > 0 ? 'terbit' : 'belum';

    let sellValue = 0;
    let totalPaidSo = 0;
    let maxOverdueDaysSo = 0;
    let latestInvoiceDate = soDate;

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

    let paymentStatus: 'belum_invoice' | 'belum' | 'partial' | 'lunas' | 'overdue' =
      'belum_invoice';
    if (soInvoices.length > 0) {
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
    if (paymentStatus === 'overdue') {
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

    const isOverdue = paymentStatus === 'overdue';
    const isDoneNoInvoice =
      deliveryStatus === 'selesai' && invoiceStatus === 'belum';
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
      customer_id: so.customer_id,
      customer_name: customerName,
      customer_logo_path: customerLogoPath,
      so_date: soDate,
      so_grand_total: Number(so.grand_total ?? 0),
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
    const buyValue = soPurchases.reduce(
      (sum, p) => sum + Number(p.grand_total ?? 0),
      0,
    );
    const hasInvoice = soInvoices.length > 0;
    const hasPurchase = soPurchases.length > 0;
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

  // 6. Quotation Basi
  const staleQuotations: StaleQuotationRow[] = [];
  let staleQuotationTotal = 0;

  for (const q of sentQuotations) {
    const info = getQuotationStaleInfo(q, todayISO);
    if (!info.isStale || !info.basis) continue;
    const cust = one(q.customers);
    const gt = Number(q.grand_total ?? 0);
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
      omsetBulanIni,
      targetBulanIni,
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
    },
    orders,
    margins,
    marginByCustomer,
    marginByMonth,
    staleQuotations,
    agingByCustomer,
    agingTotals,
    upcomingInvoices14d,
    truncationWarnings,
  };
}
