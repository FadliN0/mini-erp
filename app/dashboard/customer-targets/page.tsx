// app/dashboard/customer-targets/page.tsx
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import {
  computeOmsetByCustomer,
  computeYearlyOmset,
  toMonthKey,
} from '@/lib/reporting';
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

  // 4 query mandiri -> jalankan bersamaan (omset memakai tabel invoices via lib/reporting.ts)
  const [compTargetsYearRes, customersRes, custTargetsRes, invoicesRes] =
    await Promise.all([
      supabase
        .from('company_targets')
        .select('*')
        .eq('year', currentYear),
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
        .from('invoices')
        .select('id, customer_id, grand_total, due_date, status, created_at')
        .neq('status', 'Cancelled')
        .limit(5000),
    ]);

  const compTargetsYear = compTargetsYearRes.data ?? [];
  const compTarget = compTargetsYear.find((t) => t.month === currentMonth);
  const annualTargetRow = compTargetsYear.find((t) => t.month === 0);
  const monthlyRows = compTargetsYear.filter(
    (t) => t.month >= 1 && t.month <= 12 && Number(t.target_amount || 0) > 0,
  );
  const totalMonthlyTargetsInYear = monthlyRows.reduce(
    (sum, t) => sum + Number(t.target_amount || 0),
    0,
  );
  const filledMonthsCount = monthlyRows.length;

  const customers = customersRes.data;
  const custTargets = custTargetsRes.data;
  const monthKey = toMonthKey(currentYear, currentMonth);
  const omsetByCustomer = computeOmsetByCustomer(
    invoicesRes.data ?? [],
    monthKey,
  );
  const companyActualYear = computeYearlyOmset(
    invoicesRes.data ?? [],
    currentYear,
  );

  const initialCustomerData =
    (customers ?? []).flatMap((cust) => {
      const targetRow = custTargets?.find((t) => t.customer_id === cust.id);
      const targetAmount = Number(targetRow?.target_amount || 0);
      const actual = omsetByCustomer.get(cust.id) ?? 0;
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
      initialAnnualTarget={Number(annualTargetRow?.target_amount || 0)}
      initialAnnualActual={companyActualYear}
      totalMonthlyTargetsInYear={totalMonthlyTargetsInYear}
      filledMonthsCount={filledMonthsCount}
      initialCustomerData={initialCustomerData}
    />
  );
}