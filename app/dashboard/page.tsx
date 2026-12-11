import DashboardClient from './Dashboard';
import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import { diffCalendarDays } from '@/lib/quotation-status';
import {
  fetchMonitoringData,
  type MonitoringSummaryAlerts,
} from './monitoring/queries';
import type {
  AgingSummary,
  CustomerCashInPoint,
  MonthlyTrendPoint,
} from '@/components/DashboardCharts';

export const dynamic = 'force-dynamic'; // Selalu ambil data terbaru

function toDateOnly(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return iso.trim();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return todayJakartaISO(d);
}

export default async function DashboardHome() {
  const supabase = await createClient();

  // 1. Ambil Nama User (getUser memverifikasi token ke server Supabase Auth)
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

  let monitoringAlerts: MonitoringSummaryAlerts | null = null;
  let monitoringCashInMonth: number | null = null;
  let monitoringAgingTotals: AgingSummary | null = null;
  if (userRole === 'atasan' || userRole === 'superadmin') {
    const mon = await fetchMonitoringData(supabase);
    monitoringAlerts = mon.alerts;
    monitoringCashInMonth = mon.kpi.cashInBulanIni;
    monitoringAgingTotals = mon.agingTotals;
  }

  // 2. Persiapan Waktu (6 Bulan Terakhir)
  const now = new Date();
  const todayISO = todayJakartaISO(now);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const sixMonthsAgo = new Date(currentYear, currentMonth - 5, 1).toISOString();

  // 3. Tarik Data dari Database
  const [{ data: allTrx, error }, { data: soRows }, { data: custLogoRows }] =
    await Promise.all([
      supabase
        .from('v_transaction_lifecycle')
        .select('*')
        .or(
          `so_date.gte.${sixMonthsAgo},payment_status.neq.Paid,delivery_status.neq.Completed`,
        )
        .order('so_date', { ascending: false }),
      supabase.from('sales_orders').select('id, status, delivery_orders(id)'),
      supabase.from('customers').select('id, company_name, logo_path'),
    ]);

  const customerLogos: Record<string, string | null> = {};
  const customerIdByName = new Map<string, string>();
  for (const c of custLogoRows ?? []) {
    customerLogos[c.id] = c.logo_path ?? null;
    if (c.company_name) {
      customerIdByName.set(c.company_name.trim(), c.id);
    }
  }

  if (error) console.error('Error fetching dashboard data:', error);
  const data = allTrx || [];

  // 4. Hitung KPI, Tren 6 Bulan, Top 8 Customer Cash-In, dan Aging Piutang di Server
  let omset = 0;
  let piutang = 0;
  let uangMasukDariTrxBulanIni = 0;

  // Hitung SO yang belum dikirim sama sekali (konsisten dengan filter SO "Belum Dikirim")
  const pesanan = (soRows || []).filter((so) => {
    const statusLower = (so.status || '').toLowerCase();
    const isCancelled =
      statusLower === 'cancelled' || statusLower === 'canceled';
    const isCompleted = statusLower === 'completed';
    const doCount = (so.delivery_orders || []).length;
    return !isCancelled && !isCompleted && doCount === 0;
  }).length;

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
    const d = new Date(currentYear, currentMonth - i, 1);
    chartMap.set(`${d.getFullYear()}-${d.getMonth()}`, {
      bulan: monthNames[d.getMonth()],
      omset: 0,
      uangMasuk: 0,
      piutang: 0,
      soCount: 0,
    });
  }

  const customerCashMap = new Map<
    string,
    { customerId: string | null; customer: string; amount: number }
  >();
  const computedAging: AgingSummary = {
    not_due: 0,
    d1_30: 0,
    d31_60: 0,
    d60_plus: 0,
    total: 0,
  };

  data.forEach((trx) => {
    const paid = Number(trx.total_paid_amount) || 0;
    const invTotal = Number(trx.invoice_total) || 0;
    const invStatus = (trx.invoice_status || '').toLowerCase();

    // Hitung jumlah SO per bulan untuk sparkline pesanan
    if (trx.so_date) {
      const soDate = new Date(trx.so_date);
      const soKey = `${soDate.getFullYear()}-${soDate.getMonth()}`;
      const bucket = chartMap.get(soKey);
      if (bucket) {
        bucket.soCount += 1;
      }
    }

    // Pastikan BUKAN Uninvoiced dan BUKAN Cancelled
    if (
      trx.invoice_date &&
      invStatus !== 'uninvoiced' &&
      invStatus !== 'cancelled' &&
      invStatus !== 'canceled'
    ) {
      const invDate = new Date(trx.invoice_date);
      const balance = Math.max(0, invTotal - paid);

      // Omset & Uang Masuk Bulan Ini
      if (
        invDate.getMonth() === currentMonth &&
        invDate.getFullYear() === currentYear
      ) {
        omset += invTotal;
        uangMasukDariTrxBulanIni += paid;
      }

      // Masukkan ke Grafik Tren 6 Bulan (Omset vs Uang Masuk)
      const key = `${invDate.getFullYear()}-${invDate.getMonth()}`;
      const current = chartMap.get(key);
      if (current) {
        current.omset += invTotal;
        current.uangMasuk += paid;
        current.piutang += balance;
      }

      // Uang Masuk per Customer (Top 8)
      if (paid > 0) {
        const custName = (trx.company_name || 'Tanpa Nama').trim();
        const custId = trx.customer_id ?? customerIdByName.get(custName) ?? null;
        const mapKey = custId ?? custName;
        const existingCash = customerCashMap.get(mapKey);
        if (existingCash) {
          existingCash.amount += paid;
        } else {
          customerCashMap.set(mapKey, {
            customerId: custId,
            customer: custName,
            amount: paid,
          });
        }
      }

      // Hitung Piutang & Aging (Hanya dari invoice aktif yang belum lunas)
      if (balance > 0) {
        piutang += balance;
        const dueDate = toDateOnly(trx.due_date, todayISO);
        const daysPastDue = diffCalendarDays(todayISO, dueDate);

        if (daysPastDue <= 0) {
          computedAging.not_due += balance;
        } else if (daysPastDue <= 30) {
          computedAging.d1_30 += balance;
        } else if (daysPastDue <= 60) {
          computedAging.d31_60 += balance;
        } else {
          computedAging.d60_plus += balance;
        }
        computedAging.total += balance;
      }
    }
  });

  const cashInByCustomer: CustomerCashInPoint[] = Array.from(
    customerCashMap.values(),
  )
    .map((entry) => ({
      customerId: entry.customerId,
      customer: entry.customer,
      logoPath: entry.customerId ? (customerLogos[entry.customerId] ?? null) : null,
      amount: entry.amount,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);

  const kpi = {
    omsetBulanIni: omset,
    uangMasukBulanIni: monitoringCashInMonth ?? uangMasukDariTrxBulanIni,
    piutangBeredar: piutang,
    pesananAktif: pesanan,
  };
  const recentTrx = data.slice(0, 6);
  const trendData = Array.from(chartMap.values());
  const agingTotals = monitoringAgingTotals ?? computedAging;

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
      agingTotals={agingTotals}
    />
  );
}
