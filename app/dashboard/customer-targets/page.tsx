// app/dashboard/customer-targets/page.tsx
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import TargetManagementClient from './TargetClient';

export const dynamic = 'force-dynamic';

export default async function TargetManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const role = profile?.role?.toLowerCase() ?? '';
  if (role !== 'atasan' && role !== 'superadmin') {
    redirect('/dashboard');
  }

  const { month, year } = await searchParams;
  const now = new Date();
  const parsedMonth = month ? parseInt(month, 10) : now.getMonth() + 1;
  const parsedYear = year ? parseInt(year, 10) : now.getFullYear();

  const currentMonth =
    Number.isFinite(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
      ? parsedMonth
      : now.getMonth() + 1;
  const currentYear =
    Number.isFinite(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : now.getFullYear();

  // 4 query mandiri → jalankan bersamaan
  const [compTargetRes, customersRes, custTargetsRes, allSalesRes] =
    await Promise.all([
      supabase
        .from('company_targets')
        .select('*')
        .eq('month', currentMonth)
        .eq('year', currentYear)
        .maybeSingle(),
      supabase
        .from('customers')
        .select('id, company_name, is_active')
        .order('company_name'),
      supabase
        .from('customer_targets')
        .select('*')
        .eq('month', currentMonth)
        .eq('year', currentYear),
      supabase
        .from('v_transaction_lifecycle')
        .select('customer_id, invoice_date, payment_status, total_order_value'),
    ]);

  // Ambil .data dari tiap respons
  const compTarget = compTargetRes.data;
  const customers = customersRes.data;
  const custTargets = custTargetsRes.data;
  const allSales = allSalesRes.data;

  // --- Sisanya SAMA PERSIS seperti kodemu ---
  const filteredSales =
    allSales?.filter((trx) => {
      if (trx.payment_status === 'Uninvoiced') return false;
      if (!trx.invoice_date) return false;
      const d = new Date(trx.invoice_date);
      return d.getMonth() + 1 === currentMonth && d.getFullYear() === currentYear;
    }) || [];

  const initialCustomerData =
    (customers ?? []).flatMap((cust) => {
      const targetRow = custTargets?.find((t) => t.customer_id === cust.id);
      const targetAmount = Number(targetRow?.target_amount || 0);
      const actual = filteredSales
        .filter((s) => s.customer_id === cust.id)
        .reduce((sum, item) => sum + Number(item.total_order_value || 0), 0);
      if (!cust.is_active && targetAmount <= 0 && actual <= 0) {
        return [];
      }
      return [
        {
          customer_id: cust.id,
          company_name: cust.company_name,
          target_amount: targetAmount,
          target_id: targetRow?.id,
          achieved_amount: actual,
          achievement_percentage:
            targetAmount > 0 ? (actual / targetAmount) * 100 : 0,
        },
      ];
    });

  return (
    <TargetManagementClient
      initialMonth={currentMonth}
      initialYear={currentYear}
      initialCompanyTarget={Number(compTarget?.target_amount || 0)}
      initialCustomerData={initialCustomerData}
    />
  );
}