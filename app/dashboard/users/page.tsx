import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { getUsers } from './actions';
import UserClient from './UserClient';

export const dynamic = 'force-dynamic';

export default async function UsersPage() {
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
  const roleLower = profile?.role?.toLowerCase();
  if (roleLower !== 'atasan' && roleLower !== 'superadmin') {
    redirect('/dashboard');
  }

  const res = await getUsers();
  const users = res.success ? res.data : [];

  return (
    <UserClient
      initialUsers={users}
      currentUserId={user.id}
      currentUserRole={roleLower}
    />
  );
}
