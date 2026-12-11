'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
import { IS_PURCHASING_ENABLED } from '@/lib/feature-flags';

const PURCHASING_DISABLED_MSG = 'Modul Vendor & Pembelian sedang dinonaktifkan.';

type VendorActionResult =
  | { success: true; id?: string }
  | { success: false; error: string };

export type VendorPayload = {
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  npwp?: string | null;
  payment_terms?: string | null;
  notes?: string | null;
  is_active: boolean;
};

function cleanNullable(val?: string | null): string | null {
  const trimmed = (val ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

export async function createVendorAction(
  payload: VendorPayload,
): Promise<VendorActionResult> {
  const supabase = await createClient();
  try {
    if (!IS_PURCHASING_ENABLED) {
      return { success: false, error: PURCHASING_DISABLED_MSG };
    }
    await requireAdmin();

    const name = (payload.name ?? '').trim();
    if (!name) {
      return { success: false, error: 'Nama vendor wajib diisi.' };
    }

    const { data, error } = await supabase
      .from('vendors')
      .insert([
        {
          name,
          contact_person: cleanNullable(payload.contact_person),
          phone: cleanNullable(payload.phone),
          email: cleanNullable(payload.email),
          address: cleanNullable(payload.address),
          npwp: cleanNullable(payload.npwp),
          payment_terms: cleanNullable(payload.payment_terms),
          notes: cleanNullable(payload.notes),
          is_active: payload.is_active ?? true,
        },
      ])
      .select('id')
      .single();

    if (error) {
      if (error.code === '23505') {
        return {
          success: false,
          error: `Vendor dengan nama "${name}" sudah terdaftar.`,
        };
      }
      throw error;
    }

    revalidatePath('/dashboard/vendors');
    revalidatePath('/dashboard/purchases/tambah');
    return { success: true, id: data?.id };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateVendorAction(
  id: string,
  payload: VendorPayload,
): Promise<VendorActionResult> {
  const supabase = await createClient();
  try {
    if (!IS_PURCHASING_ENABLED) {
      return { success: false, error: PURCHASING_DISABLED_MSG };
    }
    await requireAdmin();

    const name = (payload.name ?? '').trim();
    if (!name) {
      return { success: false, error: 'Nama vendor wajib diisi.' };
    }

    const { error } = await supabase
      .from('vendors')
      .update({
        name,
        contact_person: cleanNullable(payload.contact_person),
        phone: cleanNullable(payload.phone),
        email: cleanNullable(payload.email),
        address: cleanNullable(payload.address),
        npwp: cleanNullable(payload.npwp),
        payment_terms: cleanNullable(payload.payment_terms),
        notes: cleanNullable(payload.notes),
        is_active: payload.is_active,
      })
      .eq('id', id);

    if (error) {
      if (error.code === '23505') {
        return {
          success: false,
          error: `Vendor dengan nama "${name}" sudah digunakan vendor lain.`,
        };
      }
      throw error;
    }

    revalidatePath('/dashboard/vendors');
    revalidatePath(`/dashboard/vendors/${id}`);
    revalidatePath('/dashboard/purchases/tambah');
    return { success: true, id };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function toggleVendorActiveAction(
  id: string,
  nextActive: boolean,
): Promise<VendorActionResult> {
  const supabase = await createClient();
  try {
    if (!IS_PURCHASING_ENABLED) {
      return { success: false, error: PURCHASING_DISABLED_MSG };
    }
    await requireAdmin();

    const { error } = await supabase
      .from('vendors')
      .update({ is_active: nextActive })
      .eq('id', id);

    if (error) throw error;

    revalidatePath('/dashboard/vendors');
    revalidatePath(`/dashboard/vendors/${id}`);
    revalidatePath('/dashboard/purchases/tambah');
    return { success: true, id };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
