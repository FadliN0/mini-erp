import DashboardClient from './Dashboard';
import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import {
  computeMonthlyCashIn,
  computeMonthlyOmset,
  computeReceivablesAsOf,
  computeYearlyOmset,
  isActiveInvoiceStatus,
  toJakartaDateKey,
  toMonthKey,
  unwrapOne,
} from '@/lib/reporting';
import {
  fetchMonitoringData,
  type MonitoringSummaryAlerts,
} from './monitoring/queries';
import type {
  CustomerCashInPoint,
  MonthlyTrendPoint,
} from '@/components/DashboardCharts';

export const dynamic = 'force-dynamic';

export default async function DashboardHome() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userName = user?.email?.split('@')[0] || 'Admin';

  let userRole: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  const canViewTargets = userRole === 'atasan' || userRole === 'superadmin';

  let monitoringAlerts: MonitoringSummaryAlerts | null = null;
  if (
    userRole === 'admin' ||
    userRole === 'atasan' ||
    userRole === 'superadmin'
  ) {
    const mon = await fetchMonitoringData(supabase);
    monitoringAlerts = mon.alerts;
  }

  const todayISO = todayJakartaISO();
  const [yearStr, monthStr] = todayISO.split('-');
  const currentYear = Number(yearStr);
  const currentMonth = Number(monthStr); // 1-12
  const currentMonthKey = `${yearStr}-${monthStr}`;
  const sixMonthsAgo = new Date(currentYear, currentMonth - 6, 1).toISOString();

  // Query seragam dari invoices & payments + 6 transaksi SO terbaru
  const [
    { data: allTrx, error },
    { data: soRows },
    { data: custLogoRows },
    { data: invoiceRows },
    { data: paymentRows },
    { data: companyTargetRows },
  ] = await Promise.all([
    supabase
      .from('v_transaction_lifecycle')
      .select('*')
      .or(
        `so_date.gte.${sixMonthsAgo},payment_status.neq.Paid,delivery_status.neq.Completed`,
      )
      .order('so_date', { ascending: false })
      .limit(20),
    supabase.from('sales_orders').select('id, status, created_at, delivery_orders(id)'),
    supabase.from('customers').select('id, company_name, logo_path'),
    supabase
      .from('invoices')
      .select(
        'id, invoice_number, customer_id, grand_total, due_date, status, created_at, payment_category, customers(id, company_name, logo_path)',
      )
      .neq('status', 'Cancelled')
      .limit(5000),
    supabase
      .from('payments')
      .select('id, invoice_id, amount_paid, payment_date')
      .limit(10000),
    canViewTargets
      ? supabase
          .from('company_targets')
          .select('month, target_amount')
          .eq('year', currentYear)
      : Promise.resolve({ data: [] as Array<{ month: number; target_amount: number | null }> }),
  ]);

  if (error) console.error('Error fetching dashboard data:', error);
  const data = allTrx || [];
  const invoices = invoiceRows ?? [];
  const payments = paymentRows ?? [];

  const customerLogos: Record<string, string | null> = {};
  for (const c of custLogoRows ?? []) {
    customerLogos[c.id] = c.logo_path ?? null;
  }

  // Hitung SO yang belum dikirim sama sekali (konsisten dengan filter SO "Belum Dikirim")
  const pesanan = (soRows || []).filter((so) => {
    const statusLower = (so.status || '').toLowerCase();
    const isCancelled =
      statusLower === 'cancelled' || statusLower === 'canceled';
    const isCompleted = statusLower === 'completed';
    const doCount = (so.delivery_orders || []).length;
    return !isCancelled && !isCompleted && doCount === 0;
  }).length;

  // Definisi angka bersama dari lib/reporting.ts (sama persis dengan Monitoring & KPI)
  const omsetBulanIni = computeMonthlyOmset(invoices, currentMonthKey);
  const omsetTahunIni = computeYearlyOmset(invoices, currentYear);
  const uangMasukBulanIni = computeMonthlyCashIn(payments, currentMonthKey);
  const receivables = computeReceivablesAsOf(invoices, payments, todayISO);

  const targetRows = canViewTargets ? (companyTargetRows ?? []) : [];
  const targetBulanIni = canViewTargets
    ? Number(targetRows.find((r) => r.month === currentMonth)?.target_amount ?? 0)
    : 0;
  const targetTahunIni = canViewTargets
    ? Number(targetRows.find((r) => r.month === 0)?.target_amount ?? 0)
    : 0;

  // Bangun 6 bulan terakhir untuk grafik tren & sparkline
  const monthNames = [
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
  const chartMap = new Map<string, MonthlyTrendPoint>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(currentYear, currentMonth - 1 - i, 1);
    const mKey = toMonthKey(d.getFullYear(), d.getMonth() + 1);
    chartMap.set(mKey, {
      bulan: monthNames[d.getMonth()],
      omset: 0,
      uangMasuk: 0,
      piutang: 0,
      soCount: 0,
    });
  }

  // Hitung SO count per bulan
  for (const so of soRows ?? []) {
    const s = (so.status ?? '').toLowerCase();
    if (s === 'cancelled' || s === 'canceled') continue;
    const soDate = toJakartaDateKey(so.created_at);
    if (!soDate) continue;
    const bucket = chartMap.get(soDate.slice(0, 7));
    if (bucket) bucket.soCount += 1;
  }

  // Index invoice -> customer untuk Top 8 Cash-In per Customer + hitung Omset 6 bulan
  const invCustomerMap = new Map<
    string,
    { customerId: string | null; customerName: string; logoPath: string | null }
  >();
  for (const inv of invoices) {
    if (!isActiveInvoiceStatus(inv.status)) continue;
    const cust = unwrapOne(inv.customers);
    const custId = inv.customer_id ?? cust?.id ?? null;
    const custName = cust?.company_name?.trim() || 'Tanpa Nama';
    const logoPath = cust?.logo_path ?? (custId ? customerLogos[custId] ?? null : null);
    invCustomerMap.set(inv.id, {
      customerId: custId,
      customerName: custName,
      logoPath,
    });

    const invDate = toJakartaDateKey(inv.created_at);
    if (invDate) {
      const bucket = chartMap.get(invDate.slice(0, 7));
      if (bucket) {
        bucket.omset += Number(inv.grand_total ?? 0);
      }
    }
  }

  // Hitung Uang Masuk per bulan & Top 8 Customer Cash-In (berdasarkan tanggal bayar)
  const customerCashMap = new Map<
    string,
    {
      customerId: string | null;
      customer: string;
      logoPath: string | null;
      amount: number;
    }
  >();

  for (const p of payments) {
    const amt = Number(p.amount_paid ?? 0);
    if (amt <= 0) continue;

    const payDate = toJakartaDateKey(p.payment_date);
    if (payDate) {
      const bucket = chartMap.get(payDate.slice(0, 7));
      if (bucket) bucket.uangMasuk += amt;
    }

    const custInfo = invCustomerMap.get(p.invoice_id);
    if (!custInfo) continue;
    const key = custInfo.customerId ?? custInfo.customerName;
    const existing = customerCashMap.get(key);
    if (existing) {
      existing.amount += amt;
    } else {
      customerCashMap.set(key, {
        customerId: custInfo.customerId,
        customer: custInfo.customerName,
        logoPath: custInfo.logoPath,
        amount: amt,
      });
    }
  }

  // Isi saldo piutang per bulan (kumulatif invoice aktif - cashIn atau dari sisa invoice terbit bulan itu)
  for (const entry of chartMap.values()) {
    entry.piutang = Math.max(0, entry.omset - entry.uangMasuk);
  }

  const cashInByCustomer: CustomerCashInPoint[] = Array.from(
    customerCashMap.values(),
  )
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);

  const kpi = {
    omsetBulanIni,
    targetBulanIni,
    omsetTahunIni: canViewTargets ? omsetTahunIni : 0,
    targetTahunIni,
    currentYear,
    currentMonth,
    uangMasukBulanIni,
    piutangBeredar: receivables.totals.total,
    pesananAktif: pesanan,
  };
  const recentTrx = data.slice(0, 6);
  const trendData = Array.from(chartMap.values());

  return (
    <DashboardClient
      userName={userName}
      userRole={userRole}
      todayISO={todayISO}
      monitoringAlerts={monitoringAlerts}
      kpi={kpi}
      recentTrx={recentTrx}
      customerLogos={customerLogos}
      trendData={trendData}
      cashInByCustomer={cashInByCustomer}
      agingTotals={receivables.totals}
    />
  );
}
