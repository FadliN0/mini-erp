'use server';

import { createClient } from '@/lib/supabaseServer';
import {
  requireAdmin,
  requireRole,
  requireSuperAdmin,
} from '@/lib/auth-guards';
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
  ppn_rate?: number;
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

    // Penegakan server: produk nonaktif tidak boleh dipakai pada pembelian baru
    // (kecuali bila item tersebut memang sudah terikat langsung ke so_item_id historis)
    const standaloneProductIds = Array.from(
      new Set(
        normalizedItems
          .filter((it) => !it.so_item_id)
          .map((it) => it.product_id),
      ),
    );
    if (standaloneProductIds.length > 0) {
      const { data: prodRows, error: prodErr } = await supabase
        .from('products')
        .select('id, part_code, is_active')
        .in('id', standaloneProductIds);
      if (prodErr) throw prodErr;
      const inactiveProd = (prodRows ?? []).find((p) => !p.is_active);
      if (inactiveProd) {
        return {
          success: false,
          error: `Produk "${inactiveProd.part_code}" sedang nonaktif dan tidak dapat dipakai untuk pembelian baru.`,
        };
      }
    }

    const ppnRate = Number(payload.ppn_rate ?? 0);
    if (!Number.isFinite(ppnRate) || ppnRate < 0 || ppnRate > 100) {
      return { success: false, error: 'Tarif PPN harus antara 0% sampai 100%.' };
    }

    const subtotal = normalizedItems.reduce(
      (sum, item) => sum + item.total_price,
      0,
    );
    const ppnAmount = Math.round(subtotal * (ppnRate / 100));
    const grandTotal = subtotal + ppnAmount;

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
          subtotal,
          ppn_rate: ppnRate,
          ppn_amount: ppnAmount,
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
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard/monitoring');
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

export type UpdatePurchaseItemInput = {
  id?: string;
  product_id: string;
  so_item_id?: string | null;
  qty: number;
  unit_price: number;
};

export type UpdatePurchasePayload = {
  vendor_id: string;
  purchase_date: string;
  vendor_invoice_no?: string | null;
  notes?: string | null;
  ppn_rate: number;
  items: UpdatePurchaseItemInput[];
};

/**
 * Khusus Superadmin: Edit transaksi pembelian (vendor, tanggal, no. invoice vendor,
 * catatan, tarif PPN, serta rincian item: ubah harga/qty, tambah/hapus baris).
 */
export async function updatePurchaseSuperAdminAction(
  purchaseId: string,
  payload: UpdatePurchasePayload,
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const vendorId = (payload.vendor_id ?? '').trim();
    const purchaseDate = (payload.purchase_date ?? '').trim();
    const ppnRate = Number(payload.ppn_rate ?? 0);

    if (!vendorId) {
      return { success: false, error: 'Vendor wajib dipilih.' };
    }
    if (!isValidISODate(purchaseDate)) {
      return { success: false, error: 'Format tanggal pembelian tidak valid.' };
    }
    if (!Number.isFinite(ppnRate) || ppnRate < 0 || ppnRate > 100) {
      return { success: false, error: 'Tarif PPN harus antara 0% sampai 100%.' };
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return {
        success: false,
        error: 'Transaksi pembelian wajib memiliki minimal 1 item barang.',
      };
    }

    const [{ data: existing, error: fetchErr }, { data: existingItems, error: exItemsErr }] =
      await Promise.all([
        supabase
          .from('purchases')
          .select('id, vendor_id, so_id')
          .eq('id', purchaseId)
          .single(),
        supabase
          .from('purchase_items')
          .select('id')
          .eq('purchase_id', purchaseId),
      ]);

    if (fetchErr || !existing) {
      return { success: false, error: 'Transaksi pembelian tidak ditemukan.' };
    }
    if (exItemsErr) throw exItemsErr;

    const { data: vendorRow, error: vendorErr } = await supabase
      .from('vendors')
      .select('id')
      .eq('id', vendorId)
      .single();
    if (vendorErr || !vendorRow) {
      return { success: false, error: 'Vendor tidak ditemukan.' };
    }

    const normalizedItems: Array<{
      id?: string;
      product_id: string;
      so_item_id: string | null;
      qty: number;
      unit_price: number;
      total_price: number;
    }> = [];

    for (let i = 0; i < payload.items.length; i++) {
      const raw = payload.items[i];
      const productId = (raw.product_id ?? '').trim();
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
        id: raw.id?.trim() || undefined,
        product_id: productId,
        so_item_id: existing.so_id ? (raw.so_item_id ?? '').trim() || null : null,
        qty,
        unit_price: unitPrice,
        total_price: totalPrice,
      });
    }

    const subtotal = normalizedItems.reduce(
      (sum, item) => sum + item.total_price,
      0,
    );
    const ppnAmount = Math.round(subtotal * (ppnRate / 100));
    const grandTotal = subtotal + ppnAmount;

    const existingIdSet = new Set((existingItems ?? []).map((e) => e.id));
    const incomingIds = new Set(
      normalizedItems.map((i) => i.id).filter((v): v is string => Boolean(v)),
    );
    const toDeleteIds = Array.from(existingIdSet).filter(
      (id) => !incomingIds.has(id),
    );

    // 1. Hapus baris item yang dibuang
    if (toDeleteIds.length > 0) {
      const { error: delErr } = await supabase
        .from('purchase_items')
        .delete()
        .in('id', toDeleteIds)
        .eq('purchase_id', purchaseId);
      if (delErr) throw delErr;
    }

    // 2. Update item lama & siapkan item baru
    const toInsert: Array<{
      purchase_id: string;
      product_id: string;
      so_item_id: string | null;
      qty: number;
      unit_price: number;
      total_price: number;
    }> = [];

    for (const item of normalizedItems) {
      if (item.id && existingIdSet.has(item.id)) {
        const { error: updItemErr } = await supabase
          .from('purchase_items')
          .update({
            product_id: item.product_id,
            so_item_id: item.so_item_id,
            qty: item.qty,
            unit_price: item.unit_price,
            total_price: item.total_price,
          })
          .eq('id', item.id)
          .eq('purchase_id', purchaseId);
        if (updItemErr) throw updItemErr;
      } else {
        toInsert.push({
          purchase_id: purchaseId,
          product_id: item.product_id,
          so_item_id: item.so_item_id,
          qty: item.qty,
          unit_price: item.unit_price,
          total_price: item.total_price,
        });
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('purchase_items')
        .insert(toInsert);
      if (insErr) throw insErr;
    }

    // 3. Update header pembelian
    const { error: updHeaderErr } = await supabase
      .from('purchases')
      .update({
        vendor_id: vendorId,
        purchase_date: purchaseDate,
        vendor_invoice_no: (payload.vendor_invoice_no ?? '').trim() || null,
        notes: (payload.notes ?? '').trim() || null,
        subtotal,
        ppn_rate: ppnRate,
        ppn_amount: ppnAmount,
        grand_total: grandTotal,
      })
      .eq('id', purchaseId);

    if (updHeaderErr) throw updHeaderErr;

    revalidatePath(`/dashboard/purchases/${purchaseId}`);
    revalidatePath('/dashboard/purchases');
    revalidatePath('/dashboard/products');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard/monitoring');
    revalidatePath(`/dashboard/vendors/${existing.vendor_id}`);
    if (vendorId !== existing.vendor_id) {
      revalidatePath(`/dashboard/vendors/${vendorId}`);
    }
    if (existing.so_id) {
      revalidatePath(`/dashboard/sales-orders/${existing.so_id}`);
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Memastikan pembelian memiliki po_number (PO-HJP-YYYYMM-NNN).
 * - Pembelian baru sudah memiliki po_number sejak INSERT (via trigger DB).
 * - Pembelian lama tanpa po_number mendapat nomor sekali saat pertama kali Print PO,
 *   lalu tetap selamanya (idempotent).
 */
export async function ensurePurchasePoNumberAction(
  purchaseId: string,
): Promise<
  | { success: true; po_number: string }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireRole(['admin', 'atasan', 'superadmin']);
    if (!purchaseId?.trim()) {
      return { success: false, error: 'ID pembelian tidak valid.' };
    }

    const { data, error } = await supabase.rpc('ensure_purchase_po_number', {
      p_purchase_id: purchaseId,
    });
    if (error) throw error;

    const poNumber = typeof data === 'string' ? data : String(data ?? '');
    if (!poNumber) {
      throw new Error('Gagal menghasilkan nomor PO.');
    }

    revalidatePath(`/dashboard/purchases/${purchaseId}`);
    revalidatePath('/dashboard/purchases');
    return { success: true, po_number: poNumber };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
