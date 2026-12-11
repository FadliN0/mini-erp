'use server';

import { requireRole } from '@/lib/auth-guards';
import { createAdminClient } from '@/lib/supabaseAdmin';
import { usernameToEmail } from '@/lib/auth-utils';
import { getErrorMessage } from '@/lib/errors';

const ATASAN_ALLOWED_ROLES = new Set(['admin', 'atasan']);
const SUPERADMIN_ALLOWED_ROLES = new Set(['admin', 'atasan', 'superadmin']);

export async function createStaffAccount(
  username: string,
  password: string,
  role: string,
  fullName: string,
) {
  try {
    const { role: actorRole } = await requireRole(['atasan', 'superadmin']);
    const cleanUsername = username.trim().toLowerCase();
    const cleanFullName = fullName.trim();
    const cleanRole = role.trim().toLowerCase();

    const allowedRoles =
      actorRole === 'superadmin'
        ? SUPERADMIN_ALLOWED_ROLES
        : ATASAN_ALLOWED_ROLES;

    if (!cleanUsername) throw new Error('Username wajib diisi.');
    if (!cleanFullName) {
      throw new Error(
        'Nama lengkap wajib diisi (dipakai untuk tanda tangan dokumen).',
      );
    }
    if (!allowedRoles.has(cleanRole)) {
      throw new Error(
        actorRole === 'superadmin'
          ? 'Role tidak valid. Pilih admin, atasan, atau superadmin.'
          : 'Role tidak valid. Pilih admin atau atasan.',
      );
    }
    if (password.length < 6) throw new Error('Password minimal 6 karakter.');

    const email = usernameToEmail(cleanUsername);

    const supabaseAdmin = createAdminClient();

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (authError) {
      if (
        authError.message.includes('already exists') ||
        authError.message.includes('already been registered')
      ) {
        throw new Error('Username sudah dipakai.');
      }
      throw new Error('Gagal membuat akun autentikasi.');
    }
    if (authData.user) {
      const { error: profileError } = await supabaseAdmin
        .from('profiles')
        .upsert({
          id: authData.user.id,
          username: cleanUsername,
          full_name: cleanFullName,
          role: cleanRole,
        });
      if (profileError) {
        await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
        throw new Error('Gagal menyimpan profil pengguna.');
      }
    }
    return { success: true, message: 'Akun berhasil dibuat.' };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
