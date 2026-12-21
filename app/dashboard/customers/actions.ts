'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin, requireRole } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
import { isValidISODate } from '@/lib/invoice-terms';
import { CUSTOMER_LOGO_BUCKET } from '@/lib/customer-logo';

export type CustomerAddressInput = {
  id?: string;
  address_type: string;
  pic_name: string;
  pic_phone: string;
  complete_address: string;
  is_default: boolean;
  site_code?: string | null;
  site_name?: string | null;
  is_active?: boolean;
};

export type CustomerFormPayload = {
  id?: string;
  company_name: string;
  tax_id?: string | null;
  email: string;
  phone: string;
  requires_invoice_on_do: boolean;
  logo_path?: string | null;
  addresses: CustomerAddressInput[];
};

function cleanNullable(val?: string | null): string | null {
  const trimmed = (val ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

function cleanSiteCode(val?: string | null): string | null {
  const trimmed = (val ?? '').trim().toUpperCase();
  return trimmed === '' ? null : trimmed;
}

function validateLogoPath(path?: string | null): string | null {
  const clean = cleanNullable(path);
  if (!clean) return null;
  if (clean.includes('..') || clean.startsWith('/')) {
    throw new Error('Path file logo tidak valid.');
  }
  if (!/\.(png|jpe?g|webp|svg)$/i.test(clean)) {
    throw new Error('Format logo tidak didukung. Gunakan PNG, JPG, WebP, atau SVG.');
  }
  return clean;
}

function revalidateCustomerPaths(customerId?: string) {
  revalidatePath('/dashboard/customers');
  if (customerId) {
    revalidatePath(`/dashboard/customers/${customerId}`);
  }
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/monitoring');
  revalidatePath('/dashboard/reports');
  revalidatePath('/dashboard/customer-targets');
  revalidatePath('/dashboard/quotations/create');
}

// ─── TAMBAH PELANGGAN BARU ────────────────────────────────────────────────────
export async function addCustomer(formData: CustomerFormPayload) {
  await requireAdmin();
  const supabase = await createClient();

  const companyName = (formData.company_name ?? '').trim().toUpperCase();
  if (!companyName) {
    throw new Error('Nama perusahaan wajib diisi.');
  }
  const safeLogoPath = validateLogoPath(formData.logo_path);

  const { data: newCustomer, error: custError } = await supabase
    .from('customers')
    .insert([
      {
        company_name: companyName,
        tax_id: cleanNullable(formData.tax_id),
        email: cleanNullable(formData.email),
        phone: cleanNullable(formData.phone),
        requires_invoice_on_do: Boolean(formData.requires_invoice_on_do),
        logo_path: safeLogoPath,
        is_active: true,
      },
    ])
    .select('id')
    .single();

  if (custError) throw new Error(custError.message);

  if (formData.addresses.length > 0) {
    const { error: addrError } = await supabase.from('customer_addresses').insert(
      formData.addresses.map((addr) => ({
        customer_id: newCustomer.id,
        address_type: addr.address_type,
        pic_name: addr.pic_name,
        pic_phone: cleanNullable(addr.pic_phone),
        complete_address: addr.complete_address,
        is_default: Boolean(addr.is_default),
        site_code: cleanSiteCode(addr.site_code),
        site_name: cleanNullable(addr.site_name),
        is_active: addr.is_active ?? true,
      })),
    );
    if (addrError) {
      throw new Error(addrError.message);
    }
  }

  revalidateCustomerPaths(newCustomer.id);
  return { id: newCustomer.id };
}

// ─── EDIT PELANGGAN ───────────────────────────────────────────────────────────
export async function updateCustomer(
  formData: CustomerFormPayload & { id: string },
) {
  await requireAdmin();
  const supabase = await createClient();

  const companyName = (formData.company_name ?? '').trim().toUpperCase();
  if (!companyName) {
    throw new Error('Nama perusahaan wajib diisi.');
  }

  // Ambil logo lama agar bila diganti/dihapus, file lama bisa dibersihkan best-effort
  const { data: currentCust } = await supabase
    .from('customers')
    .select('logo_path')
    .eq('id', formData.id)
    .maybeSingle();

  const nextLogoPath =
    formData.logo_path === undefined
      ? currentCust?.logo_path ?? null
      : validateLogoPath(formData.logo_path);

  const { error: custError } = await supabase
    .from('customers')
    .update({
      company_name: companyName,
      tax_id: cleanNullable(formData.tax_id),
      email: cleanNullable(formData.email),
      phone: cleanNullable(formData.phone),
      requires_invoice_on_do: Boolean(formData.requires_invoice_on_do),
      logo_path: nextLogoPath,
    })
    .eq('id', formData.id);

  if (custError) throw new Error(custError.message);

  // Best-effort hapus logo lama dari Storage bila sudah diganti/dihapus
  const oldLogoPath = currentCust?.logo_path ?? null;
  if (oldLogoPath && oldLogoPath !== nextLogoPath) {
    try {
      await supabase.storage.from(CUSTOMER_LOGO_BUCKET).remove([oldLogoPath]);
    } catch {
      // Abaikan kegagalan pembersihan file lama
    }
  }

  // Sinkronkan alamat pelanggan
  const { data: existing } = await supabase
    .from('customer_addresses')
    .select('id')
    .eq('customer_id', formData.id);

  const keptIds = new Set(
    formData.addresses.filter((a) => a.id).map((a) => a.id as string),
  );
  const toDelete = (existing ?? [])
    .filter((row) => !keptIds.has(row.id))
    .map((row) => row.id);

  if (toDelete.length > 0) {
    const { error } = await supabase
      .from('customer_addresses')
      .delete()
      .in('id', toDelete);
    if (error) {
      if ((error as { code?: string }).code === '23503') {
        throw new Error(
          'Alamat sudah dipakai pada dokumen transaksi dan tidak dapat dihapus. Silakan batalkan penghapusan lalu nonaktifkan alamat tersebut.',
        );
      }
      throw new Error(error.message);
    }
  }

  const toUpdate = formData.addresses.filter((a) => a.id);
  const toInsert = formData.addresses.filter((a) => !a.id);

  if (toUpdate.length > 0) {
    const { error } = await supabase.from('customer_addresses').upsert(
      toUpdate.map((addr) => ({
        id: addr.id as string,
        customer_id: formData.id,
        address_type: addr.address_type,
        pic_name: addr.pic_name,
        pic_phone: cleanNullable(addr.pic_phone),
        complete_address: addr.complete_address,
        is_default: Boolean(addr.is_default),
        site_code: cleanSiteCode(addr.site_code),
        site_name: cleanNullable(addr.site_name),
        is_active: addr.is_active ?? true,
      })),
    );
    if (error) {
      throw new Error(error.message);
    }
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from('customer_addresses').insert(
      toInsert.map((addr) => ({
        customer_id: formData.id,
        address_type: addr.address_type,
        pic_name: addr.pic_name,
        pic_phone: cleanNullable(addr.pic_phone),
        complete_address: addr.complete_address,
        is_default: Boolean(addr.is_default),
        site_code: cleanSiteCode(addr.site_code),
        site_name: cleanNullable(addr.site_name),
        is_active: addr.is_active ?? true,
      })),
    );
    if (error) {
      throw new Error(error.message);
    }
  }

  revalidateCustomerPaths(formData.id);
}

// ─── NONAKTIFKAN / AKTIFKAN PELANGGAN (POLA VENDOR) ───────────────────────────
export async function toggleCustomerActiveAction(
  customerId: string,
  nextActive: boolean,
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    const { error } = await supabase
      .from('customers')
      .update({ is_active: nextActive })
      .eq('id', customerId);

    if (error) throw error;

    revalidateCustomerPaths(customerId);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── LOG AKTIVITAS PELANGGAN (CRM RINGAN — FOLLOW-UP PENAGIHAN / KONTAK) ──────
export type AddCustomerActivityPayload = {
  customer_id: string;
  activity_date: string;
  pic_contacted?: string | null;
  notes: string;
  follow_up?: string | null;
};

export async function addCustomerActivityAction(
  payload: AddCustomerActivityPayload,
): Promise<{ success: true; id: string } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    const { user } = await requireRole(['admin', 'atasan', 'superadmin']);

    const customerId = (payload.customer_id ?? '').trim();
    const activityDate = (payload.activity_date ?? '').trim();
    const notes = (payload.notes ?? '').trim();

    if (!customerId) {
      return { success: false, error: 'Pelanggan tidak valid.' };
    }
    if (!isValidISODate(activityDate)) {
      return { success: false, error: 'Format tanggal aktivitas tidak valid.' };
    }
    if (!notes) {
      return { success: false, error: 'Isi catatan aktivitas wajib diisi.' };
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, username')
      .eq('id', user.id)
      .maybeSingle();

    const createdBy =
      profile?.full_name?.trim() ||
      profile?.username?.trim() ||
      user.email ||
      'Pengguna';

    const { data, error } = await supabase
      .from('customer_activities')
      .insert([
        {
          customer_id: customerId,
          activity_date: activityDate,
          pic_contacted: cleanNullable(payload.pic_contacted),
          notes,
          follow_up: cleanNullable(payload.follow_up),
          created_by: createdBy,
          created_by_id: user.id,
        },
      ])
      .select('id')
      .single();

    if (error || !data) throw error ?? new Error('Gagal menyimpan aktivitas.');

    revalidatePath(`/dashboard/customers/${customerId}`);
    return { success: true, id: data.id };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function deleteCustomerActivityAction(
  activityId: string,
  customerId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    const { user, role } = await requireRole(['admin', 'atasan', 'superadmin']);

    const { data: row, error: fetchErr } = await supabase
      .from('customer_activities')
      .select('id, created_by_id, customer_id')
      .eq('id', activityId)
      .eq('customer_id', customerId)
      .single();

    if (fetchErr || !row) {
      return { success: false, error: 'Catatan aktivitas tidak ditemukan.' };
    }

    const canDelete =
      role === 'superadmin' ||
      role === 'atasan' ||
      row.created_by_id === user.id;

    if (!canDelete) {
      return {
        success: false,
        error: 'Anda hanya dapat menghapus catatan aktivitas yang Anda buat sendiri.',
      };
    }

    const { error } = await supabase
      .from('customer_activities')
      .delete()
      .eq('id', activityId);

    if (error) throw error;

    revalidatePath(`/dashboard/customers/${customerId}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// ─── EDIT KODE SITE LANGSUNG PADA ALAMAT CUSTOMER (MODUL 4) ───────────────────
export async function updateCustomerAddressSiteAction(payload: {
  id: string;
  customer_id: string;
  site_code?: string | null;
  site_name?: string | null;
  is_active?: boolean;
}): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    const cleanCode = cleanSiteCode(payload.site_code);
    const cleanName = cleanNullable(payload.site_name);

    const { error } = await supabase
      .from('customer_addresses')
      .update({
        site_code: cleanCode,
        site_name: cleanName,
        ...(payload.is_active !== undefined
          ? { is_active: payload.is_active }
          : {}),
      })
      .eq('id', payload.id)
      .eq('customer_id', payload.customer_id);

    if (error) {
      throw error;
    }

    revalidateCustomerPaths(payload.customer_id);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
