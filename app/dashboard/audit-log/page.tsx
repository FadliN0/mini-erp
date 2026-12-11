import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { fetchAuditLogsAction } from './actions';
import AuditLogClient from './AuditLogClient';

export const dynamic = 'force-dynamic';

export default async function AuditLogPage() {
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

  if (profile?.role?.toLowerCase() !== 'superadmin') {
    redirect('/dashboard');
  }

  const res = await fetchAuditLogsAction({ limit: 150 });
  const initialLogs = res.success ? res.data : [];
  const initialError = res.success ? null : res.error;

  return (
    <AuditLogClient initialLogs={initialLogs} initialError={initialError} />
  );
}
