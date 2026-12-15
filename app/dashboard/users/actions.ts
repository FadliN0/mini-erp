'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabaseAdmin';
import { requireAtasan, requireRole } from '@/lib/auth-guards';
import { getErrorMessage } from '@/lib/errors';

export type ManagedUser = {
  id: string;
  username: string | null;
  full_name: string | null;
  role: string | null;
  is_banned: boolean;
  last_sign_in_at: string | null;
  created_at: string | null;
  has_signature: boolean;
};

type AuthUserWithMeta = {
  id: string;
  banned_until?: string | null;
  last_sign_in_at?: string | null;
  created_at?: string | null;
};

function isBannedUntilActive(bannedUntil?: string | null): boolean {
  if (!bannedUntil) return false;
  const untilMs = new Date(bannedUntil).getTime();
  return Number.isFinite(untilMs) && untilMs > Date.now();
}

export async function getUsers(): Promise<
  { success: true; data: ManagedUser[] } | { success: false; error: string }
> {
  try {
    await requireAtasan();
    const supabaseAdmin = createAdminClient();

    const [profilesRes, authRes] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, username, full_name, role, signature_path')
        .order('username', { ascending: true }),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

    if (profilesRes.error) throw profilesRes.error;

    const authMetaMap = new Map<
      string,
      { is_banned: boolean; last_sign_in_at: string | null; created_at: string | null }
    >();
    if (!authRes.error && authRes.data?.users) {
      for (const u of authRes.data.users as AuthUserWithMeta[]) {
        authMetaMap.set(u.id, {
          is_banned: isBannedUntilActive(u.banned_until),
          last_sign_in_at: u.last_sign_in_at ?? null,
          created_at: u.created_at ?? null,
        });
      }
    }

    const merged: ManagedUser[] = (profilesRes.data ?? []).map((p) => {
      const authMeta = authMetaMap.get(p.id);
      return {
        id: p.id,
        username: p.username,
        full_name: p.full_name,
        role: p.role,
        is_banned: authMeta?.is_banned ?? false,
        last_sign_in_at: authMeta?.last_sign_in_at ?? null,
        created_at: authMeta?.created_at ?? null,
        has_signature: Boolean(p.signature_path && p.signature_path.trim() !== ''),
      };
    });

    return { success: true, data: merged };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateUserPassword(userId: string, newPassword: string) {
  try {
    const currentUser = await requireAtasan();
    if (newPassword.length < 6) throw new Error('Password minimal 6 karakter');
    const supabaseAdmin = createAdminClient();

    // Proteksi: non-superadmin tidak bisa mengubah sandi akun superadmin
    const [{ data: actorProfile }, { data: targetProfile }] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', currentUser.id)
        .maybeSingle(),
      supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle(),
    ]);

    if (
      targetProfile?.role?.toLowerCase() === 'superadmin' &&
      actorProfile?.role?.toLowerCase() !== 'superadmin'
    ) {
      throw new Error(
        'Akses ditolak: hanya Superadmin yang dapat mengubah sandi akun Superadmin.',
      );
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: newPassword,
    });
    if (error) throw error;
    return { success: true, message: 'Password berhasil diubah!' };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateUserProfile(
  userId: string,
  payload: { fullName: string; role?: string },
): Promise<
  | { success: true; full_name: string; role: string; message: string }
  | { success: false; error: string }
> {
  try {
    const { user: currentUser, role: actorRole } = await requireRole([
      'atasan',
      'superadmin',
    ]);
    const cleanFullName = (payload.fullName ?? '').trim();

    if (!cleanFullName) {
      throw new Error('Nama lengkap wajib diisi.');
    }

    const supabaseAdmin = createAdminClient();
    const { data: targetProfile, error: targetErr } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    if (targetErr || !targetProfile) {
      throw new Error('Profil pengguna tidak ditemukan.');
    }

    const targetRole = (targetProfile.role ?? 'admin').toLowerCase();
    if (targetRole === 'superadmin' && actorRole !== 'superadmin') {
      throw new Error(
        'Akses ditolak: hanya Superadmin yang dapat mengubah akun Superadmin.',
      );
    }

    let nextRole = targetRole;
    if (actorRole === 'superadmin' && payload.role) {
      const cleanRole = payload.role.trim().toLowerCase();
      if (!['admin', 'atasan', 'superadmin'].includes(cleanRole)) {
        throw new Error('Role tidak valid.');
      }
      if (userId === currentUser.id && cleanRole !== 'superadmin') {
        throw new Error(
          'Anda tidak dapat menurunkan role Superadmin milik Anda sendiri.',
        );
      }
      nextRole = cleanRole;
    }

    const { error } = await supabaseAdmin
      .from('profiles')
      .update({
        full_name: cleanFullName,
        role: nextRole,
      })
      .eq('id', userId);

    if (error) throw error;

    revalidatePath('/dashboard/users');
    return {
      success: true,
      full_name: cleanFullName,
      role: nextRole,
      message:
        actorRole === 'superadmin'
          ? 'Nama lengkap & hak akses pengguna berhasil diperbarui.'
          : 'Nama lengkap pengguna berhasil diperbarui.',
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function toggleUserActiveStatus(
  userId: string,
  disable: boolean,
): Promise<
  | { success: true; is_banned: boolean; message: string }
  | { success: false; error: string }
> {
  try {
    const currentUser = await requireAtasan();

    if (!userId) {
      throw new Error('ID pengguna tidak valid.');
    }
    if (userId === currentUser.id && disable) {
      throw new Error('Anda tidak dapat menonaktifkan akun Anda sendiri.');
    }

    const supabaseAdmin = createAdminClient();

    // Proteksi agar akun superadmin tidak bisa dinonaktifkan oleh non-superadmin
    const [{ data: actorProfile }, { data: targetProfile }] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', currentUser.id)
        .maybeSingle(),
      supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle(),
    ]);

    if (
      targetProfile?.role?.toLowerCase() === 'superadmin' &&
      actorProfile?.role?.toLowerCase() !== 'superadmin'
    ) {
      throw new Error(
        'Akses ditolak: hanya Superadmin yang dapat mengubah status akun Superadmin.',
      );
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      ban_duration: disable ? '876000h' : 'none',
    });

    if (error) throw error;

    revalidatePath('/dashboard/users');
    return {
      success: true,
      is_banned: disable,
      message: disable
        ? 'Akun berhasil dinonaktifkan dan tidak dapat login lagi.'
        : 'Akun berhasil diaktifkan kembali.',
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
