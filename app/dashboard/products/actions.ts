'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from "@/lib/errors";

type ActionResult = { success: boolean; error?: string };

type ProductPayload = {
  part_code: string;
  part_name: string;
  unit: string;
  price: number;
  remark: string;
};

export async function createProductAction(
  payload: ProductPayload,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const { error } = await supabase.from('products').insert([payload]);
    if (error) throw error;
    revalidatePath('/dashboard/products');
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateProductAction(
  id: string,
  payload: ProductPayload,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const { error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', id);
    if (error) throw error;
    revalidatePath('/dashboard/products');
    revalidatePath(`/dashboard/products/${id}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function toggleProductActiveAction(
  id: string,
  nextActive: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const { error } = await supabase
      .from('products')
      .update({ is_active: nextActive })
      .eq('id', id);
    if (error) throw error;
    revalidatePath('/dashboard/products');
    revalidatePath(`/dashboard/products/${id}`);
    revalidatePath('/dashboard/quotations/create');
    revalidatePath('/dashboard/purchases/tambah');
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function deleteProductAction(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) throw error;
    revalidatePath('/dashboard/products');
    return { success: true };
  } catch {
    return {
      success: false,
      error:
        'Gagal menghapus. Produk ini mungkin sedang digunakan di dokumen transaksi.',
    };
  }
}

export async function addProductSubcodeAction(
  productId: string,
  subCode: string,
): Promise<
  | { success: true; data: { id: string; product_id: string; sub_code: string; created_at: string } }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const cleaned = subCode.trim();
    if (!cleaned) {
      throw new Error('Subcode wajib diisi.');
    }

    const { data, error } = await supabase
      .from('product_subcodes')
      .insert([{ product_id: productId, sub_code: cleaned }])
      .select('id, product_id, sub_code, created_at')
      .single();

    if (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new Error(`Subcode "${cleaned}" sudah terdaftar pada produk ini.`);
      }
      throw error;
    }

    revalidatePath('/dashboard/products');
    revalidatePath(`/dashboard/products/${productId}`);
    revalidatePath('/dashboard/quotations/create');
    return { success: true, data };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function deleteProductSubcodeAction(
  subcodeId: string,
  productId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const { error } = await supabase
      .from('product_subcodes')
      .delete()
      .eq('id', subcodeId)
      .eq('product_id', productId);

    if (error) throw error;

    revalidatePath('/dashboard/products');
    revalidatePath(`/dashboard/products/${productId}`);
    revalidatePath('/dashboard/quotations/create');
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export type SmartPasteItem = {
  part_code: string;
  part_name: string;
  unit: string;
  price: number;
  remark: string;
};

export type ExistingProductSnapshot = {
  id: string;
  part_code: string;
  part_name: string;
  unit: string;
  price: number;
  remark: string;
};

export type SmartPasteReviewRow = {
  productId: string;
  db: ExistingProductSnapshot;
  paste: SmartPasteItem;
  diffs: {
    part_name: boolean;
    price: boolean;
    remark: boolean;
    unit: boolean;
  };
};

export type SmartPastePreviewResult =
  | {
      success: true;
      newItems: SmartPasteItem[];
      identicalCount: number;
      reviewItems: SmartPasteReviewRow[];
    }
  | { success: false; error: string };

export type SmartPasteUpdateItem = {
  id: string;
  part_name: string;
  unit: string;
  price: number;
  remark: string;
};

export type SmartPasteApplyResult =
  | {
      success: true;
      insertedCount: number;
      updatedCount: number;
      skippedCount: number;
    }
  | { success: false; error: string };

function normalizeCodeKey(code: string): string {
  return code.trim().toUpperCase();
}

export async function previewSmartPasteAction(
  items: SmartPasteItem[],
): Promise<SmartPastePreviewResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    if (!Array.isArray(items) || items.length === 0) {
      return {
        success: false,
        error: 'Tidak ada data produk valid untuk dipratinjau.',
      };
    }

    const cleanedItems: SmartPasteItem[] = items.map((item) => ({
      part_code: (item.part_code ?? '').trim(),
      part_name: (item.part_name ?? '').trim(),
      unit: (item.unit ?? '').trim() || 'PCS',
      price: Number(item.price) || 0,
      remark: (item.remark ?? '').trim(),
    }));

    if (cleanedItems.some((item) => !item.part_code || !item.part_name)) {
      return {
        success: false,
        error: 'Setiap baris wajib memiliki Part Code dan Nama Part.',
      };
    }

    // Tolak bila ada part_code ganda dalam satu paste yang sama
    const seenKeys = new Set<string>();
    const dupCodes = new Set<string>();
    for (const item of cleanedItems) {
      const key = normalizeCodeKey(item.part_code);
      if (seenKeys.has(key)) {
        dupCodes.add(item.part_code);
      }
      seenKeys.add(key);
    }
    if (dupCodes.size > 0) {
      return {
        success: false,
        error: `Terdapat Part Code ganda dalam data paste: ${Array.from(dupCodes).join(', ')}. Perbaiki data paste terlebih dahulu.`,
      };
    }

    // Ambil master produk yang cocok dari database (exact + variasi huruf besar/kecil)
    const codeVariants = Array.from(
      new Set(
        cleanedItems.flatMap((item) => [
          item.part_code,
          item.part_code.toUpperCase(),
          item.part_code.toLowerCase(),
        ]),
      ),
    );

    const existingByKey = new Map<string, ExistingProductSnapshot>();
    const chunkSize = 150;

    for (let i = 0; i < codeVariants.length; i += chunkSize) {
      const chunk = codeVariants.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from('products')
        .select('id, part_code, part_name, unit, price, remark')
        .in('part_code', chunk);
      if (error) throw error;

      for (const row of data ?? []) {
        const snapshot: ExistingProductSnapshot = {
          id: row.id,
          part_code: (row.part_code ?? '').trim(),
          part_name: (row.part_name ?? '').trim(),
          unit: (row.unit ?? '').trim(),
          price: Number(row.price ?? 0),
          remark: (row.remark ?? '').trim(),
        };
        const key = normalizeCodeKey(snapshot.part_code);
        // Prioritaskan kecocokan persis bila ada
        if (!existingByKey.has(key) || snapshot.part_code === row.part_code) {
          existingByKey.set(key, snapshot);
        }
      }
    }

    // Fallback case-insensitive untuk kode yang belum terpetakan (mis. mixed-case di DB)
    const unmatchedSafeCodes = cleanedItems
      .map((item) => item.part_code)
      .filter(
        (code) =>
          !existingByKey.has(normalizeCodeKey(code)) &&
          /^[A-Za-z0-9._\-/ ]+$/.test(code),
      );

    for (let i = 0; i < unmatchedSafeCodes.length; i += 25) {
      const chunk = unmatchedSafeCodes.slice(i, i + 25);
      const orFilter = chunk
        .map((code) => {
          const escaped = code.replace(/[%_]/g, '\\$&');
          return `part_code.ilike."${escaped}"`;
        })
        .join(',');

      const { data, error } = await supabase
        .from('products')
        .select('id, part_code, part_name, unit, price, remark')
        .or(orFilter);
      if (error) throw error;

      for (const row of data ?? []) {
        const snapshot: ExistingProductSnapshot = {
          id: row.id,
          part_code: (row.part_code ?? '').trim(),
          part_name: (row.part_name ?? '').trim(),
          unit: (row.unit ?? '').trim(),
          price: Number(row.price ?? 0),
          remark: (row.remark ?? '').trim(),
        };
        const key = normalizeCodeKey(snapshot.part_code);
        if (!existingByKey.has(key)) {
          existingByKey.set(key, snapshot);
        }
      }
    }

    const newItems: SmartPasteItem[] = [];
    const reviewItems: SmartPasteReviewRow[] = [];
    let identicalCount = 0;

    for (const item of cleanedItems) {
      const existing = existingByKey.get(normalizeCodeKey(item.part_code));
      if (!existing) {
        newItems.push(item);
        continue;
      }

      const diffs = {
        part_name: existing.part_name !== item.part_name,
        price: Number(existing.price) !== Number(item.price),
        remark: existing.remark !== item.remark,
        unit: existing.unit !== item.unit,
      };

      const hasAnyDiff =
        diffs.part_name || diffs.price || diffs.remark || diffs.unit;

      if (!hasAnyDiff) {
        identicalCount += 1;
      } else {
        reviewItems.push({
          productId: existing.id,
          db: existing,
          paste: item,
          diffs,
        });
      }
    }

    return {
      success: true,
      newItems,
      identicalCount,
      reviewItems,
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function applySmartPasteAction(payload: {
  newItems: SmartPasteItem[];
  updates: SmartPasteUpdateItem[];
  skippedCount: number;
}): Promise<SmartPasteApplyResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    const cleanNewItems: ProductPayload[] = (payload.newItems ?? []).map(
      (item) => ({
        part_code: (item.part_code ?? '').trim(),
        part_name: (item.part_name ?? '').trim(),
        unit: (item.unit ?? '').trim() || 'PCS',
        price: Number(item.price) || 0,
        remark: (item.remark ?? '').trim(),
      }),
    );

    const cleanUpdates: SmartPasteUpdateItem[] = (payload.updates ?? []).map(
      (item) => ({
        id: (item.id ?? '').trim(),
        part_name: (item.part_name ?? '').trim(),
        unit: (item.unit ?? '').trim() || 'PCS',
        price: Number(item.price) || 0,
        remark: (item.remark ?? '').trim(),
      }),
    );

    if (cleanNewItems.some((item) => !item.part_code || !item.part_name)) {
      return {
        success: false,
        error: 'Data item baru tidak lengkap (Part Code dan Nama Part wajib diisi).',
      };
    }

    if (cleanUpdates.some((item) => !item.id || !item.part_name)) {
      return {
        success: false,
        error: 'Data item yang akan diperbarui tidak valid.',
      };
    }

    // Pastikan tidak ada part_code ganda di daftar item baru maupun id ganda di daftar update
    const seenNewKeys = new Set<string>();
    for (const item of cleanNewItems) {
      const key = normalizeCodeKey(item.part_code);
      if (seenNewKeys.has(key)) {
        return {
          success: false,
          error: `Part Code ganda terdeteksi pada item baru: ${item.part_code}.`,
        };
      }
      seenNewKeys.add(key);
    }

    const seenUpdateIds = new Set<string>();
    for (const item of cleanUpdates) {
      if (seenUpdateIds.has(item.id)) {
        return {
          success: false,
          error: 'Terdapat produk yang sama lebih dari satu kali pada daftar pembaruan.',
        };
      }
      seenUpdateIds.add(item.id);
    }

    // 1. Insert HANYA item baru (tanpa upsert agar tidak pernah menimpa item lama)
    if (cleanNewItems.length > 0) {
      const { error: insertError } = await supabase
        .from('products')
        .insert(cleanNewItems);
      if (insertError) {
        if (insertError.code === '23505') {
          return {
            success: false,
            error:
              'Gagal menyimpan item baru: salah satu Part Code baru saja terdaftar di database. Silakan klik Pratinjau ulang.',
          };
        }
        throw insertError;
      }
    }

    // 2. Update HANYA item review yang secara eksplisit dipilih "Perbarui" (berdasarkan id)
    for (const item of cleanUpdates) {
      const { error: updateError } = await supabase
        .from('products')
        .update({
          part_name: item.part_name,
          unit: item.unit,
          price: item.price,
          remark: item.remark,
        })
        .eq('id', item.id);
      if (updateError) throw updateError;
    }

    if (cleanNewItems.length > 0 || cleanUpdates.length > 0) {
      revalidatePath('/dashboard/products');
    }

    return {
      success: true,
      insertedCount: cleanNewItems.length,
      updatedCount: cleanUpdates.length,
      skippedCount: Math.max(0, Number(payload.skippedCount) || 0),
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}