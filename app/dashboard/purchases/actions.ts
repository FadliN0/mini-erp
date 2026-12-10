'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin, requireSuperAdmin } from '@/lib/auth-guards';
import { isValidISODate } from '@/lib/invoice-terms';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
import { getSoPurchasedMap, type SoPurchasedMap } from './queries';

export type PurchaseItemInput = {
  product_id: string;
  so_item_id?: string | null;
  qty: number;
  unit_price: number;
};

export type CreatePurchasePayload = {
  vendor_id: string;
  so_id?: string | null;
  purchase_date: string;
  vendor_invoice_no?: string | null;
  notes?: string | null;
  items: PurchaseItemInput[];
};

type SoPurchasedResult =
  | { success: true; data: SoPurchasedMap }
  | { success: false; error: string };

// Dipakai form pembelian untuk soft guard sisa qty per item SO
export async function fetchSoPurchasedQtyAction(
  soId: string,
): Promise<SoPurchasedResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    if (!soId) return { success: true, data: {} };
    const data = await getSoPurchasedMap(supabase, soId);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

type CreatePurchaseResult =
  | { success: true; id: string }
  | { success: false; error: string };

export async function createPurchaseAction(
  payload: CreatePurchasePayload,
): Promise<CreatePurchaseResult> {
  const supabase = await createClient();
  try {
    const user = await requireAdmin();

    const vendorId = (payload.vendor_id ?? '').trim();
    const soId = (payload.so_id ?? '').trim() || null;
    const purchaseDate = (payload.purchase_date ?? '').trim();

    if (!vendorId) {
      return { success: false, error: 'Vendor wajib dipilih.' };
    }
    if (!purchaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      return { success: false, error: 'Tanggal pembelian tidak valid.' };
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return {
        success: false,
        error: 'Tambahkan minimal 1 item barang pembelian.',
      };
    }

    // Pastikan vendor ada dan aktif
    const { data: vendor, error: vendorErr } = await supabase
      .from('vendors')
      .select('id, is_active')
      .eq('id', vendorId)
      .single();

    if (vendorErr || !vendor) {
      return { success: false, error: 'Vendor tidak ditemukan.' };
    }
    if (!vendor.is_active) {
      return {
        success: false,
        error:
          'Vendor ini sedang nonaktif dan tidak dapat dipakai untuk pembelian baru.',
      };
    }

    // Jika terhubung ke SO, pastikan SO valid ada di database
    // (TIDAK ada validasi pemblokir bila qty dibeli melebihi qty SO)
    if (soId) {
      const { data: soRow, error: soErr } = await supabase
        .from('sales_orders')
        .select('id')
        .eq('id', soId)
        .single();
      if (soErr || !soRow) {
        return { success: false, error: 'Sales Order (SO) tidak ditemukan.' };
      }
    }

    // Validasi & hitung ulang total tiap item + grand_total di server
    const normalizedItems: {
      product_id: string;
      so_item_id: string | null;
      qty: number;
      unit_price: number;
      total_price: number;
    }[] = [];

    for (let i = 0; i < payload.items.length; i++) {
      const raw = payload.items[i];
      const productId = (raw.product_id ?? '').trim();
      const soItemId = soId ? (raw.so_item_id ?? '').trim() || null : null;
      const qty = Number(raw.qty);
      const unitPrice = Number(raw.unit_price);

      if (!productId) {
        return {
          success: false,
          error: `Baris item #${i + 1}: produk wajib dipilih.`,
        };
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        return {
          success: false,
          error: `Baris item #${i + 1}: qty harus lebih dari 0.`,
        };
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return {
          success: false,
          error: `Baris item #${i + 1}: harga beli satuan tidak valid.`,
        };
      }

      const totalPrice = Math.round(qty * unitPrice * 100) / 100;
      normalizedItems.push({
        product_id: productId,
        so_item_id: soItemId,
        qty,
        unit_price: unitPrice,
        total_price: totalPrice,
      });
    }

    const grandTotal = normalizedItems.reduce(
      (sum, item) => sum + item.total_price,
      0,
    );

    // Ambil nama profil pencatat: COALESCE(full_name, username)
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, username')
      .eq('id', user.id)
      .single();

    const recordedBy =
      profile?.full_name?.trim() ||
      profile?.username?.trim() ||
      user.email ||
      'Admin';

    const vendorInvoiceNo = (payload.vendor_invoice_no ?? '').trim() || null;
    const notes = (payload.notes ?? '').trim() || null;

    // 1. Insert header pembelian
    const { data: createdHeader, error: headerError } = await supabase
      .from('purchases')
      .insert([
        {
          vendor_id: vendorId,
          so_id: soId,
          purchase_date: purchaseDate,
          vendor_invoice_no: vendorInvoiceNo,
          grand_total: grandTotal,
          notes,
          recorded_by: recordedBy,
        },
      ])
      .select('id')
      .single();

    if (headerError || !createdHeader) {
      throw headerError ?? new Error('Gagal membuat header pembelian.');
    }

    // 2. Insert seluruh item pembelian; bila gagal, hapus header (kompensasi manual)
    const itemsToInsert = normalizedItems.map((item) => ({
      purchase_id: createdHeader.id,
      product_id: item.product_id,
      so_item_id: item.so_item_id,
      qty: item.qty,
      unit_price: item.unit_price,
      total_price: item.total_price,
    }));

    const { error: itemsError } = await supabase
      .from('purchase_items')
      .insert(itemsToInsert);

    if (itemsError) {
      await supabase.from('purchases').delete().eq('id', createdHeader.id);
      throw itemsError;
    }

    revalidatePath('/dashboard/purchases');
    revalidatePath('/dashboard/products');
    revalidatePath(`/dashboard/vendors/${vendorId}`);
    if (soId) {
      revalidatePath(`/dashboard/sales-orders/${soId}`);
    }

    return { success: true, id: createdHeader.id };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function deletePurchaseSuperAdminAction(
  purchaseId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const { data: existing, error: fetchErr } = await supabase
      .from('purchases')
      .select('id, vendor_id, so_id')
      .eq('id', purchaseId)
      .single();

    if (fetchErr || !existing) {
      return { success: false, error: 'Transaksi pembelian tidak ditemukan.' };
    }

    const { error: delErr } = await supabase
      .from('purchases')
      .delete()
      .eq('id', purchaseId);

    if (delErr) throw delErr;

    revalidatePath('/dashboard/purchases');
    revalidatePath('/dashboard/products');
    revalidatePath('/dashboard/reports');
    revalidatePath(`/dashboard/vendors/${existing.vendor_id}`);
    if (existing.so_id) {
      revalidatePath(`/dashboard/sales-orders/${existing.so_id}`);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updatePurchaseDateSuperAdminAction(
  purchaseId: string,
  purchaseDate: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanDate = purchaseDate?.trim();
    if (!isValidISODate(cleanDate)) {
      return { success: false, error: 'Format tanggal pembelian tidak valid.' };
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('purchases')
      .select('id, vendor_id, so_id')
      .eq('id', purchaseId)
      .single();

    if (fetchErr || !existing) {
      return { success: false, error: 'Transaksi pembelian tidak ditemukan.' };
    }

    const { error: updErr } = await supabase
      .from('purchases')
      .update({ purchase_date: cleanDate })
      .eq('id', purchaseId);

    if (updErr) throw updErr;

    revalidatePath(`/dashboard/purchases/${purchaseId}`);
    revalidatePath('/dashboard/purchases');
    revalidatePath('/dashboard/products');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard/monitoring');
    revalidatePath(`/dashboard/vendors/${existing.vendor_id}`);
    if (existing.so_id) {
      revalidatePath(`/dashboard/sales-orders/${existing.so_id}`);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
