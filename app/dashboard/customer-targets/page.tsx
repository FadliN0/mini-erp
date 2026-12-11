// app/dashboard/customer-targets/page.tsx
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { computeOmsetByCustomer, toMonthKey } from '@/lib/reporting';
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

  // 4 query mandiri → jalankan bersamaan (omset memakai tabel invoices via lib/reporting.ts)
  const [compTargetRes, customersRes, custTargetsRes, invoicesRes] =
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
        .from('invoices')
        .select('id, customer_id, grand_total, due_date, status, created_at')
        .neq('status', 'Cancelled')
        .limit(5000),
    ]);

  const compTarget = compTargetRes.data;
  const customers = customersRes.data;
  const custTargets = custTargetsRes.data;
  const monthKey = toMonthKey(currentYear, currentMonth);
  const omsetByCustomer = computeOmsetByCustomer(
    invoicesRes.data ?? [],
    monthKey,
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
      initialCustomerData={initialCustomerData}
    />
  );
}