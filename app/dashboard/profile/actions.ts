'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth-guards';
import { createClient } from '@/lib/supabaseServer';
import { createAdminClient } from '@/lib/supabaseAdmin';
import { getErrorMessage } from '@/lib/errors';

const MAX_SIGNATURE_BYTES = 500 * 1024;
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg']);

export async function saveSignaturePath(path: string): Promise<{
  success: boolean;
  signatureUrl?: string | null;
  message?: string;
  error?: string;
}> {
  try {
    const user = await requireUser();
    const cleanPath = path.trim();

    if (!cleanPath || cleanPath.includes('..') || !cleanPath.startsWith(`${user.id}/`)) {
      throw new Error('Path file tanda tangan tidak valid.');
    }

    const fileName = cleanPath.slice(user.id.length + 1);
    if (!/^\d+\.(png|jpe?g)$/i.test(fileName)) {
      throw new Error('Format nama file tanda tangan tidak valid. Gunakan PNG atau JPG.');
    }

    const supabase = await createClient();

    // Validasi metadata file di Storage (ukuran & tipe) bila dapat dibaca
    const { data: files } = await supabase.storage
      .from('signatures')
      .list(user.id, { search: fileName });

    const uploadedFile = files?.find((f) => f.name === fileName);
    if (uploadedFile?.metadata) {
      const size = Number(uploadedFile.metadata.size ?? 0);
      const mime = String(uploadedFile.metadata.mimetype ?? '');
      if (size > MAX_SIGNATURE_BYTES) {
        await supabase.storage.from('signatures').remove([cleanPath]);
        throw new Error('Ukuran file tanda tangan melebihi batas maksimal 500 KB.');
      }
      if (mime && !ALLOWED_MIMES.has(mime)) {
        await supabase.storage.from('signatures').remove([cleanPath]);
        throw new Error('Tipe file tidak didukung. Hanya file PNG atau JPG yang diperbolehkan.');
      }
    }

    const { error: rpcError } = await supabase.rpc('set_my_signature', {
      p_path: cleanPath,
    });

    if (rpcError) {
      throw new Error(rpcError.message);
    }

    const { data: signed } = await supabase.storage
      .from('signatures')
      .createSignedUrl(cleanPath, 3600);

    let signedUrl = signed?.signedUrl ?? null;
    if (!signedUrl) {
      try {
        const admin = createAdminClient();
        const { data: adminSigned } = await admin.storage
          .from('signatures')
          .createSignedUrl(cleanPath, 3600);
        signedUrl = adminSigned?.signedUrl ?? null;
      } catch {
        // Abaikan jika service role tidak tersedia
      }
    }

    revalidatePath('/dashboard/profile');

    return {
      success: true,
      signatureUrl: signedUrl,
      message: 'Tanda tangan berhasil disimpan.',
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function deleteSignature(): Promise<{
  success: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const user = await requireUser();
    const supabase = await createClient();

    const { data: currentProfile } = await supabase
      .from('profiles')
      .select('signature_path')
      .eq('id', user.id)
      .maybeSingle();

    const oldPath = currentProfile?.signature_path ?? null;

    const { error: rpcError } = await supabase.rpc('set_my_signature', {
      p_path: null,
    });

    if (rpcError) {
      throw new Error(rpcError.message);
    }

    // Best-effort hapus file lama dari storage HANYA jika tidak lagi dipakai snapshot Quotation
    if (oldPath && oldPath.startsWith(`${user.id}/`)) {
      try {
        const { data: referenced, error: refError } = await supabase
          .from('quotations')
          .select('id')
          .eq('signature_path', oldPath)
          .limit(1);

        if (!refError && (!referenced || referenced.length === 0)) {
          await supabase.storage.from('signatures').remove([oldPath]);
        }
      } catch {
        // Abaikan error hapus storage sesuai spesifikasi best-effort
      }
    }

    revalidatePath('/dashboard/profile');

    return {
      success: true,
      message: 'Tanda tangan berhasil dihapus.',
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
