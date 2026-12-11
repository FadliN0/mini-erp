import DashboardClient from './Dashboard';
import { createClient } from '@/lib/supabaseServer';
import {
  fetchMonitoringData,
  type MonitoringSummaryAlerts,
} from './monitoring/queries';

export const dynamic = 'force-dynamic'; // Selalu ambil data terbaru

export default async function DashboardHome() {
  const supabase = await createClient();
  
  // 1. Ambil Nama User (getUser memverifikasi token ke server Supabase Auth,
  //    tidak seperti getSession yang hanya membaca dari cookie)
  const { data: { user } } = await supabase.auth.getUser();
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
  if (userRole === 'atasan' || userRole === 'superadmin') {
    const mon = await fetchMonitoringData(supabase);
    monitoringAlerts = mon.alerts;
  }

  // 2. Persiapan Waktu (6 Bulan Terakhir)
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const sixMonthsAgo = new Date(currentYear, currentMonth - 5, 1).toISOString();

  // 3. Tarik Data dari Database (paralel: ringkasan transaksi + SO belum dikirim)
  const [{ data: allTrx, error }, { data: soRows }] = await Promise.all([
    supabase
      .from('v_transaction_lifecycle')
      .select('*')
      .or(`so_date.gte.${sixMonthsAgo},payment_status.neq.Paid,delivery_status.neq.Completed`)
      .order('so_date', { ascending: false }),
    supabase
      .from('sales_orders')
      .select('id, status, delivery_orders(id)'),
  ]);

  if (error) console.error('Error fetching dashboard data:', error);
  const data = allTrx || [];

  // 4. OFFLOADING COMPUTATION KE SERVER NODE.JS (Browser Pengguna Bebas Beban)
  let omset = 0;
  let piutang = 0;

  // Hitung SO yang belum dikirim sama sekali (konsisten dengan filter SO "Belum Dikirim")
  const pesanan = (soRows || []).filter((so) => {
    const statusLower = (so.status || '').toLowerCase();
    const isCancelled = statusLower === 'cancelled' || statusLower === 'canceled';
    const isCompleted = statusLower === 'completed';
    const doCount = (so.delivery_orders || []).length;
    return !isCancelled && !isCompleted && doCount === 0;
  }).length;

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];
  const chartMap = new Map();
  
  for (let i = 5; i >= 0; i--) {
    const d = new Date(currentYear, currentMonth - i, 1);
    chartMap.set(`${d.getFullYear()}-${d.getMonth()}`, {
      bulan: monthNames[d.getMonth()],
      total: 0
    });
  }

  data.forEach(trx => {
    const paid = Number(trx.total_paid_amount) || 0;
    const invTotal = Number(trx.invoice_total) || 0;
    const invStatus = (trx.invoice_status || '').toLowerCase();

    // Pastikan BUKAN Uninvoiced dan BUKAN Cancelled
    if (
      trx.invoice_date &&
      invStatus !== 'uninvoiced' &&
      invStatus !== 'cancelled' &&
      invStatus !== 'canceled'
    ) {
      const invDate = new Date(trx.invoice_date);
      
      // Omset Bulan Ini
      if (invDate.getMonth() === currentMonth && invDate.getFullYear() === currentYear) {
        omset += invTotal;
      }

      // Masukkan ke Grafik
      const key = `${invDate.getFullYear()}-${invDate.getMonth()}`;
      if (chartMap.has(key)) {
        const current = chartMap.get(key);
        chartMap.set(key, { ...current, total: current.total + invTotal });
      }

      // Hitung Piutang (Hanya dari invoice aktif yang belum lunas)
      if (invTotal > paid) {
        piutang += (invTotal - paid);
      }
    }
  });

  const kpi = { omsetBulanIni: omset, piutangBeredar: piutang, pesananAktif: pesanan };
  const recentTrx = data.slice(0, 5);
  const chartData = Array.from(chartMap.values());

  // 5. Kirim Data Matang ke Antarmuka (Client)
  return (
    <DashboardClient 
      userName={userName} 
      userRole={userRole}
      monitoringAlerts={monitoringAlerts}
      kpi={kpi} 
      recentTrx={recentTrx} 
      chartData={chartData} 
    />
  );
}
