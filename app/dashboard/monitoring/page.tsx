import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { fetchMonitoringData } from './queries';
import MonitoringClient from './MonitoringClient';

export const dynamic = 'force-dynamic';

export default async function MonitoringPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; alert?: string }>;
}) {
  const { tab, alert } = await searchParams;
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

  const data = await fetchMonitoringData(supabase);

  return (
    <MonitoringClient
      data={data}
      initialTab={tab}
      initialAlertFilter={alert}
    />
  );
}
