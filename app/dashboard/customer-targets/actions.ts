"use server";
import { createClient } from '@/lib/supabaseServer';
import { requireAtasan } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';

// Fungsi 1: Simpan Target Perusahaan
export async function saveCompanyTargetAction(month: number, year: number, target_amount: number) {
  await requireAtasan();
  const supabase = await createClient();
  
  // Logika Upsert/Delete/Insert persis seperti kode lama Anda, tapi jalan di Server
  const { error: upsertErr } = await supabase
    .from('company_targets')
    .upsert({ month, year, target_amount }, { onConflict: 'month,year' });

  if (upsertErr) {
    await supabase.from('company_targets').delete().eq('month', month).eq('year', year);
    const { error: insertErr } = await supabase.from('company_targets').insert({ month, year, target_amount });
    if (insertErr) throw new Error(insertErr.message);
  }

  // Wajib! Memberitahu Next.js untuk memperbarui halaman terkait target
  revalidatePath('/dashboard/customer-targets');
  revalidatePath('/dashboard/monitoring');
  revalidatePath('/dashboard');
  return { success: true };
}

// Fungsi 1B: Simpan Target Tahunan Perusahaan (konvensi month = 0)
export async function saveCompanyAnnualTargetAction(
  year: number,
  target_amount: number,
) {
  await requireAtasan();
  const safeYear = Math.trunc(Number(year));
  if (!Number.isFinite(safeYear) || safeYear < 2000 || safeYear > 2100) {
    throw new Error('Tahun target tidak valid.');
  }
  if (!Number.isFinite(target_amount) || target_amount < 0) {
    throw new Error('Nominal target tahunan tidak valid.');
  }

  const supabase = await createClient();
  const { error: upsertErr } = await supabase
    .from('company_targets')
    .upsert({ month: 0, year: safeYear, target_amount }, { onConflict: 'month,year' });

  if (upsertErr) {
    await supabase
      .from('company_targets')
      .delete()
      .eq('month', 0)
      .eq('year', safeYear);
    const { error: insertErr } = await supabase
      .from('company_targets')
      .insert({ month: 0, year: safeYear, target_amount });
    if (insertErr) throw new Error(insertErr.message);
  }

  revalidatePath('/dashboard/customer-targets');
  revalidatePath('/dashboard/monitoring');
  revalidatePath('/dashboard');
  return { success: true };
}

// Fungsi 2: Simpan Target Pelanggan
export async function saveCustomerTargetAction(customerId: string, month: number, year: number, target_amount: number) {
  await requireAtasan();
  const supabase = await createClient();
  
  const { error: upsertErr } = await supabase
    .from('customer_targets')
    .upsert({ customer_id: customerId, month, year, target_amount }, { onConflict: 'customer_id,month,year' });

  if (upsertErr) {
    await supabase.from('customer_targets').delete().eq('customer_id', customerId).eq('month', month).eq('year', year);
    const { error: insertErr } = await supabase.from('customer_targets').insert({ customer_id: customerId, month, year, target_amount });
    if (insertErr) throw new Error(insertErr.message);
  }

  revalidatePath('/dashboard/customer-targets');
  return { success: true };
}

export async function getCustomerHistoryAction(custId: string) {
  await requireAtasan();
  const supabase = await createClient()

  // Gunakan tabel invoices non-Cancelled agar 100% konsisten dengan Realisasi Bulan Ini & Laporan Penjualan
  const { data, error } = await supabase
    .from('invoices')
    .select('created_at, status, grand_total')
    .eq('customer_id', custId)
    .neq('status', 'Cancelled')
    .order('created_at', { ascending: false })

  if (error) return { success: false, data: [] }

  const rows = (data ?? [])
    .filter((inv) => {
      const st = (inv.status ?? '').toLowerCase()
      return st !== 'cancelled' && st !== 'canceled'
    })
    .map((inv) => ({
      invoice_date: inv.created_at,
      payment_status: inv.status,
      total_order_value: Number(inv.grand_total ?? 0),
    }))

  return { success: true, data: rows }
}