import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { createAdminClient } from '@/lib/supabaseAdmin';
import ProfileClient from './ProfileClient';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, username, role, signature_path')
    .eq('id', user.id)
    .maybeSingle();

  let signatureUrl: string | null = null;
  if (profile?.signature_path) {
    const { data: signed } = await supabase.storage
      .from('signatures')
      .createSignedUrl(profile.signature_path, 3600);
    signatureUrl = signed?.signedUrl ?? null;

    if (!signatureUrl) {
      try {
        const admin = createAdminClient();
        const { data: adminSigned } = await admin.storage
          .from('signatures')
          .createSignedUrl(profile.signature_path, 3600);
        signatureUrl = adminSigned?.signedUrl ?? null;
      } catch {
        // Biarkan null bila service role tidak tersedia
      }
    }
  }

  return (
    <ProfileClient
      userId={user.id}
      fullName={profile?.full_name ?? null}
      username={profile?.username ?? null}
      role={profile?.role ?? null}
      initialSignaturePath={profile?.signature_path ?? null}
      initialSignatureUrl={signatureUrl}
    />
  );
}
