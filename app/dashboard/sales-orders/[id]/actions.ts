'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin, requireSuperAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
import type { TablesUpdate } from '@/lib/database.types';
import {
  DUE_TERM_UNITS,
  PAYMENT_CATEGORIES,
  computeInvoiceDueDateISO,
  isValidISODate,
  isoDateToJakartaNoonUTC,
  todayJakartaISO,
  type DueTermUnit,
  type PaymentCategory,
} from '@/lib/invoice-terms';
import { resolveValidReferenceSo } from '@/lib/sales-order-reference';

export type CreateInvoiceModalPayload = {
  deliveryTerm: string | null;
  paymentCategory: PaymentCategory;
  dueTermValue: number;
  dueTermUnit: DueTermUnit;
  addressId: string;
  discountAmount: number;
};


export async function updateSalesOrderStatusAction(id: string, newStatus: string) {
  if (newStatus === 'Completed') {
    throw new Error(
      'Status Completed hanya bisa diubah otomatis oleh sistem ketika semua Surat Jalan (DO) sudah terkirim!'
    );
  }

  await requireAdmin();
  const supabase = await createClient();

  // Validasi server-side: cegah pembatalan jika sudah ada DO / Invoice
  if (newStatus === 'Cancelled') {
    const [{ count: doCount }, { count: invCount }] = await Promise.all([
      supabase.from('delivery_orders').select('id', { count: 'exact', head: true }).eq('so_id', id),
      supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('so_id', id),
    ]);
    if ((doCount || 0) > 0 || (invCount || 0) > 0) {
      throw new Error(
        'Tidak bisa membatalkan SO ini karena Surat Jalan (DO) atau Invoice sudah diterbitkan!'
      );
    }
  }

  const { error } = await supabase.from('sales_orders').update({ status: newStatus }).eq('id', id);
  if (error) throw new Error(error.message);

  revalidatePath(`/dashboard/sales-orders/${id}`);
  revalidatePath('/dashboard/sales-orders');
  return { success: true, status: newStatus };
}

/**
 * Terbitkan Invoice penagihan dari sebuah SO melalui input modal Fase C.
 * Nomor invoice & seluruh rincian item digenerate oleh stored procedure
 * 'generate_full_invoice_from_so' (signature RPC tetap utuh), lalu kolom
 * tambahan di-UPDATE pada baris invoice baru.
 */
export async function createInvoiceFromSoAction(
  id: string,
  payload: CreateInvoiceModalPayload,
) {
  await requireAdmin();

  if (!PAYMENT_CATEGORIES.includes(payload.paymentCategory)) {
    throw new Error('Kategori pembayaran tidak valid.');
  }
  if (!DUE_TERM_UNITS.includes(payload.dueTermUnit)) {
    throw new Error('Satuan term jatuh tempo tidak valid.');
  }
  const rawTermValue = Number(payload.dueTermValue);
  if (!Number.isFinite(rawTermValue) || rawTermValue < 0) {
    throw new Error('Term jatuh tempo harus berupa angka 0 atau lebih.');
  }
  const validTermValue = Math.floor(rawTermValue);

  const cleanAddressId = payload.addressId?.trim();
  if (!cleanAddressId) {
    throw new Error('Alamat billing wajib dipilih.');
  }

  const validDiscount = Math.max(0, Number(payload.discountAmount || 0));
  if (!Number.isFinite(validDiscount)) {
    throw new Error('Nominal diskon awal tidak valid.');
  }

  const supabase = await createClient();

  const { data: targetSo, error: targetSoErr } = await supabase
    .from('sales_orders')
    .select('id, is_delivery_only')
    .eq('id', id)
    .single();
  if (targetSoErr || !targetSo) {
    throw new Error('Sales Order tidak ditemukan.');
  }
  if (targetSo.is_delivery_only) {
    throw new Error(
      'SO Delivery-Only tidak dapat diterbitkan invoice karena sudah ditagih di SO referensi.',
    );
  }

  // Validasi awal diskon terhadap item SO sebelum menerbitkan invoice
  if (validDiscount > 0) {
    const { data: soItems, error: soItemsErr } = await supabase
      .from('sales_order_items')
      .select('total_price')
      .eq('so_id', id);
    if (soItemsErr) throw new Error(soItemsErr.message);

    const soSubTotal = (soItems || []).reduce(
      (sum, item) => sum + Number(item.total_price || 0),
      0,
    );
    if (validDiscount > soSubTotal) {
      throw new Error('Nominal diskon awal tidak boleh melebihi subtotal pesanan.');
    }
  }

  const formattedDueDate = computeInvoiceDueDateISO(
    todayJakartaISO(),
    validTermValue,
    payload.dueTermUnit,
  );

  const { data, error } = await supabase.rpc('generate_full_invoice_from_so', {
    p_so_id: id,
    p_due_date: formattedDueDate,
  });

  if (error) throw new Error(error.message || error.details);

  const result = data as {
    success?: boolean;
    invoice_id?: string;
    invoice_number?: string;
  } | null;

  let invoiceId = result?.invoice_id ?? null;
  if (!invoiceId) {
    const { data: latestInv, error: latestErr } = await supabase
      .from('invoices')
      .select('id')
      .eq('so_id', id)
      .neq('status', 'Cancelled')
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
    if (latestErr || !latestInv) {
      throw new Error('Invoice berhasil dibuat tetapi ID invoice tidak ditemukan.');
    }
    invoiceId = latestInv.id;
  }

  // Bersihkan baris invoice_items ber-qty 0 (bila ada item 0-terkirim dari SO short-close yang tertahan FK invoice batal lama)
  await supabase
    .from('invoice_items')
    .delete()
    .eq('invoice_id', invoiceId)
    .lte('qty_billed', 0);

  const updateFields: TablesUpdate<'invoices'> = {
    delivery_term: payload.deliveryTerm?.trim() || null,
    payment_category: payload.paymentCategory,
    due_term_value: validTermValue,
    due_term_unit: payload.dueTermUnit,
    address_id: cleanAddressId,
  };

  if (validDiscount > 0) {
    const { data: invItems, error: invItemsErr } = await supabase
      .from('invoice_items')
      .select('total_price')
      .eq('invoice_id', invoiceId);
    if (invItemsErr) throw new Error(invItemsErr.message);

    const serverSubTotal = (invItems || []).reduce(
      (sum, item) => sum + Number(item.total_price || 0),
      0,
    );
    if (validDiscount > serverSubTotal) {
      throw new Error('Nominal diskon tidak boleh melebihi subtotal invoice.');
    }
    updateFields.discount_amount = validDiscount;
    updateFields.grand_total = serverSubTotal - validDiscount;
  }

  const { error: updateErr } = await supabase
    .from('invoices')
    .update(updateFields)
    .eq('id', invoiceId);

  if (updateErr) throw new Error(updateErr.message);

  revalidatePath(`/dashboard/sales-orders/${id}`);
  revalidatePath('/dashboard/invoices');
  revalidatePath(`/dashboard/invoices/${invoiceId}`);
  revalidatePath('/dashboard/reports');
  revalidatePath('/dashboard');

  return {
    invoice_id: invoiceId,
    invoice_number: result?.invoice_number as string,
  };
}

/**
 * Khusus Superadmin: Koreksi tanggal Sales Order (created_at).
 */
export async function updateSalesOrderDateSuperAdminAction(
  soId: string,
  createdDate: string,
): Promise<{ success: true; created_at: string } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanDate = createdDate?.trim();
    if (!isValidISODate(cleanDate)) {
      throw new Error('Format tanggal Sales Order tidak valid.');
    }

    const createdAtIso = isoDateToJakartaNoonUTC(cleanDate);
    const { error } = await supabase
      .from('sales_orders')
      .update({ created_at: createdAtIso })
      .eq('id', soId);

    if (error) throw error;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return { success: true, created_at: createdAtIso };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export type SuperAdminSoItemInput = {
  id?: string; // Ada bila item lama, kosong bila item baru
  product_id: string;
  sub_code?: string | null;
  qty: number;
  unit_price: number;
  discount: number; // Persentase 0-100
};

/**
 * Khusus Superadmin: Tambah, ubah (ganti produk / qty / harga / diskon / subcode),
 * atau hapus item di level Sales Order.
 * Menegakkan batasan berjenjang berdasarkan dokumen turunan (DO & Invoice)
 * serta aturan khusus SO Delivery-Only.
 */
export async function updateSalesOrderItemsSuperAdminAction(
  soId: string,
  items: SuperAdminSoItemInput[],
): Promise<{ success: true; grand_total: number; status: string } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('Sales Order wajib memiliki minimal 1 item.');
    }

    // Validasi setiap baris payload
    const normalizedItems = items.map((item, idx) => {
      const productId = item.product_id?.trim();
      const subCode = item.sub_code?.trim() || null;
      const qty = Number(item.qty);
      const unitPrice = Number(item.unit_price);
      const discount = Number(item.discount || 0);

      if (!productId) {
        throw new Error(`Baris #${idx + 1}: produk wajib dipilih.`);
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error(`Baris #${idx + 1}: qty harus lebih dari 0.`);
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error(`Baris #${idx + 1}: harga satuan tidak valid.`);
      }
      if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        throw new Error(`Baris #${idx + 1}: diskon harus antara 0% sampai 100%.`);
      }

      const lineTotal = qty * unitPrice;
      const totalPrice = Math.round(lineTotal - lineTotal * (discount / 100));

      return {
        id: item.id?.trim() || undefined,
        product_id: productId,
        sub_code: subCode,
        qty,
        unit_price: unitPrice,
        discount,
        total_price: Math.max(0, totalPrice),
      };
    });

    // Ambil data SO, item existing, DO, Invoice aktif, master produk, dan subcode produk
    const uniqueProductIds = Array.from(
      new Set(normalizedItems.map((i) => i.product_id)),
    );

    const [
      { data: so, error: soErr },
      { data: existingItems, error: exErr },
      { data: productsData, error: prodErr },
      { data: subcodesData, error: subErr },
      { data: dos, error: doErr },
      { data: invoicesData, error: invErr },
    ] = await Promise.all([
      supabase
        .from('sales_orders')
        .select('id, status, is_delivery_only')
        .eq('id', soId)
        .single(),
      supabase
        .from('sales_order_items')
        .select('id, product_id, sub_code, qty, unit_price, discount, part_code, part_name, unit, remark')
        .eq('so_id', soId),
      supabase
        .from('products')
        .select('id, part_code, part_name, unit, remark')
        .in('id', uniqueProductIds),
      supabase
        .from('product_subcodes')
        .select('product_id, sub_code')
        .in('product_id', uniqueProductIds),
      supabase
        .from('delivery_orders')
        .select('id')
        .eq('so_id', soId),
      supabase
        .from('invoices')
        .select('id, status, canceled_at')
        .eq('so_id', soId),
    ]);

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    if (exErr) throw exErr;
    if (prodErr) throw prodErr;
    if (subErr) throw subErr;
    if (doErr) throw doErr;
    if (invErr) throw invErr;

    // ── GUARD TINGKAT 3: Sudah ada Invoice aktif (non-Cancelled) → terkunci total ──
    const hasActiveInvoice = (invoicesData ?? []).some((inv) => {
      const st = (inv.status ?? '').toLowerCase();
      return st !== 'cancelled' && st !== 'canceled' && !inv.canceled_at;
    });
    if (hasActiveInvoice) {
      throw new Error(
        'Item terkunci karena invoice sudah diterbitkan. Gunakan jalur dokumen koreksi (SO Delivery-Only) untuk pengiriman pengganti.',
      );
    }

    const doIds = (dos ?? []).map((d) => d.id);
    const isDeliveryOnly = Boolean(so.is_delivery_only);

    // ── GUARD TINGKAT 4: SO Delivery-Only setelah DO terbit → terkunci total ──
    if (isDeliveryOnly && doIds.length > 0) {
      throw new Error(
        'Item SO Delivery-Only terkunci karena Surat Jalan (DO) sudah diterbitkan.',
      );
    }

    const productMap = new Map(
      (productsData ?? []).map((p) => [p.id, p]),
    );
    const validSubcodesByProduct = new Map<string, Set<string>>();
    for (const sc of subcodesData ?? []) {
      const set = validSubcodesByProduct.get(sc.product_id) ?? new Set<string>();
      set.add(sc.sub_code);
      validSubcodesByProduct.set(sc.product_id, set);
    }

    for (const item of normalizedItems) {
      if (!productMap.has(item.product_id)) {
        throw new Error('Salah satu produk yang dipilih tidak ditemukan di master produk.');
      }
    }

    const existingList = existingItems ?? [];
    const existingMap = new Map(existingList.map((e) => [e.id, e]));

    // Cek relasi ke delivery_order_items
    const doItemsRes =
      doIds.length > 0
        ? await supabase
            .from('delivery_order_items')
            .select('so_item_id, qty_delivered')
            .in('do_id', doIds)
        : { data: [] as { so_item_id: string; qty_delivered: number }[], error: null };

    if (doItemsRes.error) throw doItemsRes.error;

    const deliveredByItem = new Map<string, number>();
    for (const di of doItemsRes.data ?? []) {
      deliveredByItem.set(
        di.so_item_id,
        (deliveredByItem.get(di.so_item_id) ?? 0) + Number(di.qty_delivered || 0),
      );
    }

    const incomingIds = new Set(
      normalizedItems.map((i) => i.id).filter((v): v is string => Boolean(v)),
    );
    const toDelete = existingList.filter((e) => !incomingIds.has(e.id));

    // Validasi item yang dihapus tidak boleh sudah terkirim di DO
    for (const delItem of toDelete) {
      const delQty = deliveredByItem.get(delItem.id) ?? 0;
      if (delQty > 0) {
        throw new Error(
          `Item "${delItem.part_name || delItem.part_code || delItem.id}" tidak dapat dihapus karena sudah dikirim (${delQty}) pada Surat Jalan (DO).`,
        );
      }
    }

    // ── GUARD TINGKAT 2: Sudah ada DO, belum ada Invoice ──
    // Item yang sudah terkirim (deliveredQty > 0): terkunci produk, subcode, harga, dan diskon;
    // qty tidak boleh kurang dari qty terkirim.
    for (const item of normalizedItems) {
      if (item.id && existingMap.has(item.id)) {
        const prev = existingMap.get(item.id)!;
        const delQty = deliveredByItem.get(item.id) ?? 0;
        const itemLabel = prev.part_code || prev.part_name || item.id;

        if (delQty > 0) {
          if (prev.product_id !== item.product_id) {
            throw new Error(
              `Produk pada item "${itemLabel}" terkunci karena sudah terkirim (${delQty}) pada Surat Jalan (DO).`,
            );
          }
          const prevSub = (prev.sub_code ?? '').trim() || null;
          if (prevSub !== item.sub_code) {
            throw new Error(
              `Subcode pada item "${itemLabel}" terkunci karena sudah terkirim (${delQty}) pada Surat Jalan (DO).`,
            );
          }
          if (
            Math.abs(Number(prev.unit_price ?? 0) - item.unit_price) > 0.001 ||
            Math.abs(Number(prev.discount ?? 0) - item.discount) > 0.001
          ) {
            throw new Error(
              `Harga/diskon pada item "${itemLabel}" terkunci karena sudah terkirim (${delQty}) pada Surat Jalan (DO).`,
            );
          }
          if (item.qty < delQty) {
            throw new Error(
              `Qty "${itemLabel}" (${item.qty}) tidak boleh lebih kecil dari qty yang sudah terkirim (${delQty}).`,
            );
          }
        }
      }

      // Validasi sub_code bila diisi dan produk baru / berubah / belum terkirim
      if (item.sub_code) {
        const prev = item.id ? existingMap.get(item.id) : undefined;
        const unchangedPrevSub =
          prev &&
          prev.product_id === item.product_id &&
          ((prev.sub_code ?? '').trim() || null) === item.sub_code;
        if (!unchangedPrevSub) {
          const allowed = validSubcodesByProduct.get(item.product_id);
          if (!allowed || !allowed.has(item.sub_code)) {
            const prod = productMap.get(item.product_id);
            throw new Error(
              `Subcode "${item.sub_code}" tidak terdaftar pada master produk ${prod?.part_code ?? ''}.`,
            );
          }
        }
      }
    }

    // 1. Lepas relasi purchase_items.so_item_id (nullable) lalu hapus item yang dibuang
    if (toDelete.length > 0) {
      const deleteIds = toDelete.map((d) => d.id);
      await supabase
        .from('purchase_items')
        .update({ so_item_id: null })
        .in('so_item_id', deleteIds);

      const { error: delErr } = await supabase
        .from('sales_order_items')
        .delete()
        .in('id', deleteIds)
        .eq('so_id', soId);

      if (delErr) throw delErr;
    }

    // 2. Update item lama & siapkan item baru
    const toInsert: Array<{
      so_id: string;
      product_id: string;
      sub_code: string | null;
      qty: number;
      unit_price: number;
      discount: number;
      total_price: number;
      part_code: string;
      part_name: string;
      unit: string;
      remark: string | null;
    }> = [];

    for (const item of normalizedItems) {
      const prod = productMap.get(item.product_id)!;
      const effectiveTotalPrice = isDeliveryOnly ? 0 : item.total_price;

      if (item.id && existingMap.has(item.id)) {
        const prev = existingMap.get(item.id)!;
        const productChanged = prev.product_id !== item.product_id;

        const updatePayload: TablesUpdate<'sales_order_items'> = {
          product_id: item.product_id,
          sub_code: item.sub_code,
          qty: item.qty,
          unit_price: item.unit_price,
          discount: item.discount,
          total_price: effectiveTotalPrice,
        };

        if (productChanged || !prev.part_code || !prev.part_name) {
          updatePayload.part_code = prod.part_code;
          updatePayload.part_name = prod.part_name;
          updatePayload.unit = prod.unit;
          updatePayload.remark = prod.remark;
        }

        const { error: updErr } = await supabase
          .from('sales_order_items')
          .update(updatePayload)
          .eq('id', item.id)
          .eq('so_id', soId);

        if (updErr) throw updErr;
      } else {
        toInsert.push({
          so_id: soId,
          product_id: item.product_id,
          sub_code: item.sub_code,
          qty: item.qty,
          unit_price: item.unit_price,
          discount: item.discount,
          total_price: effectiveTotalPrice,
          part_code: prod.part_code,
          part_name: prod.part_name,
          unit: prod.unit,
          remark: prod.remark,
        });
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('sales_order_items')
        .insert(toInsert);
      if (insErr) throw insErr;
    }

    // 3. Hitung ulang grand_total (dipaksa 0 untuk Delivery-Only) & sinkronkan status SO terhadap DO
    const { data: finalItems, error: finalErr } = await supabase
      .from('sales_order_items')
      .select('id, qty, total_price')
      .eq('so_id', soId);

    if (finalErr) throw finalErr;

    const newGrandTotal = isDeliveryOnly
      ? 0
      : (finalItems ?? []).reduce(
          (sum, row) => sum + Number(row.total_price || 0),
          0,
        );

    let nextStatus = so.status ?? 'Open';
    if (so.status !== 'Cancelled' && doIds.length > 0) {
      const allFulfilled =
        (finalItems ?? []).length > 0 &&
        (finalItems ?? []).every(
          (row) => (deliveredByItem.get(row.id) ?? 0) >= Number(row.qty || 0),
        );
      nextStatus = allFulfilled ? 'Completed' : 'Processing';
    }

    const soUpdatePayload: TablesUpdate<'sales_orders'> = {
      grand_total: newGrandTotal,
      status: nextStatus,
    };
    if (nextStatus !== 'Completed') {
      soUpdatePayload.short_closed_at = null;
      soUpdatePayload.short_closed_qty = null;
      soUpdatePayload.short_close_reason = null;
    }

    const { error: soUpdErr } = await supabase
      .from('sales_orders')
      .update(soUpdatePayload)
      .eq('id', soId);

    if (soUpdErr) throw soUpdErr;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/delivery-orders');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return { success: true, grand_total: newGrandTotal, status: nextStatus };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Tandai SO yang sudah terlanjur dibuat sebagai Delivery-Only
 * (pengiriman pengganti, tidak ditagih). Menolkan total_price & grand_total SO,
 * mempertahankan harga satuan referensi. Ditolak bila SO sudah punya invoice aktif.
 */
export async function markSalesOrderDeliveryOnlyAction(
  soId: string,
  payload: { referenceSoId: string; reason: string },
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanReason = (payload.reason ?? '').trim();
    if (!cleanReason) {
      throw new Error('Alasan Delivery-Only wajib diisi.');
    }

    const [{ data: so, error: soErr }, { data: invs, error: invErr }] =
      await Promise.all([
        supabase
          .from('sales_orders')
          .select('id, customer_id, status, is_delivery_only')
          .eq('id', soId)
          .single(),
        supabase
          .from('invoices')
          .select('id, status, canceled_at')
          .eq('so_id', soId),
      ]);

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    if (invErr) throw invErr;
    if ((so.status ?? '').toLowerCase() === 'cancelled') {
      throw new Error('Sales Order berstatus Cancelled tidak dapat ditandai.');
    }
    if (so.is_delivery_only) {
      throw new Error('Sales Order ini sudah berstatus Delivery-Only.');
    }

    const hasActiveInvoice = (invs ?? []).some((inv) => {
      const st = (inv.status ?? '').toLowerCase();
      return st !== 'cancelled' && st !== 'canceled' && !inv.canceled_at;
    });
    if (hasActiveInvoice) {
      throw new Error(
        'SO yang sudah memiliki Invoice aktif tidak dapat ditandai sebagai Delivery-Only.',
      );
    }

    const resolvedRef = await resolveValidReferenceSo(supabase, {
      referenceSoId: payload.referenceSoId ?? '',
      expectedCustomerId: so.customer_id,
      excludeSoId: soId,
    });

    const { error: itemsUpdErr } = await supabase
      .from('sales_order_items')
      .update({ total_price: 0 })
      .eq('so_id', soId);
    if (itemsUpdErr) throw itemsUpdErr;

    const { error: soUpdErr } = await supabase
      .from('sales_orders')
      .update({
        is_delivery_only: true,
        reference_so_id: resolvedRef.referenceSoId,
        reference_invoice_id: resolvedRef.referenceInvoiceId,
        delivery_only_reason: cleanReason,
        grand_total: 0,
      })
      .eq('id', soId);
    if (soUpdErr) throw soUpdErr;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/invoices/create');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Lepas tanda Delivery-Only pada SO (tetap diizinkan meskipun
 * sudah ada Surat Jalan / DO, selama SO tidak berstatus Cancelled dan belum punya Invoice aktif).
 * Menghitung ulang total_price & grand_total dari harga satuan existing; DO & pembelian existing tetap utuh.
 */
export async function unmarkSalesOrderDeliveryOnlyAction(
  soId: string,
  payload: { reason: string },
): Promise<{ success: true; grand_total: number } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanReason = (payload.reason ?? '').trim();
    if (!cleanReason) {
      throw new Error('Alasan pelepasan tanda Delivery-Only wajib diisi.');
    }

    const [{ data: so, error: soErr }, { data: invRows, error: invErr }, { data: soItems, error: itemsErr }] =
      await Promise.all([
        supabase
          .from('sales_orders')
          .select('id, status, is_delivery_only')
          .eq('id', soId)
          .single(),
        supabase
          .from('invoices')
          .select('id, status, canceled_at')
          .eq('so_id', soId),
        supabase
          .from('sales_order_items')
          .select('id, qty, unit_price, discount')
          .eq('so_id', soId),
      ]);

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    if (!so.is_delivery_only) {
      throw new Error('Sales Order ini bukan berstatus Delivery-Only.');
    }
    const statusLower = (so.status ?? '').toLowerCase();
    if (statusLower === 'cancelled' || statusLower === 'canceled') {
      throw new Error('Sales Order berstatus Cancelled tidak dapat diubah.');
    }
    if (invErr) throw invErr;
    const hasActiveInvoice = (invRows ?? []).some((inv) => {
      const st = (inv.status ?? '').toLowerCase();
      return st !== 'cancelled' && st !== 'canceled' && !inv.canceled_at;
    });
    if (hasActiveInvoice) {
      throw new Error('Sales Order ini sudah memiliki Invoice aktif.');
    }
    if (itemsErr) throw itemsErr;

    let newGrandTotal = 0;
    for (const item of soItems ?? []) {
      const qty = Number(item.qty ?? 0);
      const unitPrice = Number(item.unit_price ?? 0);
      const discount = Number(item.discount ?? 0);
      const lineTotal = Math.max(0, Math.round(qty * unitPrice * (1 - discount / 100)));
      newGrandTotal += lineTotal;

      const { error: lineUpdErr } = await supabase
        .from('sales_order_items')
        .update({ total_price: lineTotal })
        .eq('id', item.id)
        .eq('so_id', soId);
      if (lineUpdErr) throw lineUpdErr;
    }

    const { error: soUpdErr } = await supabase
      .from('sales_orders')
      .update({
        is_delivery_only: false,
        reference_so_id: null,
        reference_invoice_id: null,
        delivery_only_reason: `Dilepas: ${cleanReason}`,
        grand_total: newGrandTotal,
      })
      .eq('id', soId);
    if (soUpdErr) throw soUpdErr;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/delivery-orders');
    revalidatePath('/dashboard/invoices/create');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return { success: true, grand_total: newGrandTotal };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Admin & Superadmin: Short-Close sisa qty SO yang belum terkirim SEBELUM Invoice diterbitkan.
 * - Wajib sudah memiliki minimal 1 DO (total terkirim > 0) dan masih punya sisa kirim > 0.
 * - Ditolak bila SO sudah memiliki Invoice aktif (non-Cancelled) atau berstatus Cancelled.
 * - Menurunkan qty item SO menjadi qty yang sudah terkirim di DO (dan menghapus item 0-terkirim)
 *   agar penerbitan Invoice berikutnya hanya menagih barang yang benar-benar terkirim,
 *   mengubah status SO menjadi Completed, serta mencatat short_closed_at, short_closed_qty, dan alasan.
 */
export async function shortCloseSalesOrderAction(
  soId: string,
  payload: { reason: string },
): Promise<
  | {
      success: true;
      grand_total: number;
      short_closed_qty: number;
      short_closed_at: string;
    }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    const cleanReason = (payload.reason ?? '').trim();
    if (!cleanReason) {
      throw new Error('Alasan short-close wajib diisi.');
    }

    const [
      { data: so, error: soErr },
      { data: soItems, error: itemsErr },
      { data: doRows, error: doErr },
      { data: invRows, error: invErr },
    ] = await Promise.all([
      supabase
        .from('sales_orders')
        .select('id, status, is_delivery_only, short_closed_at')
        .eq('id', soId)
        .single(),
      supabase
        .from('sales_order_items')
        .select('id, qty, unit_price, discount, total_price, part_code, part_name')
        .eq('so_id', soId),
      supabase.from('delivery_orders').select('id').eq('so_id', soId),
      supabase
        .from('invoices')
        .select('id, status, canceled_at')
        .eq('so_id', soId),
    ]);

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    const statusLower = (so.status ?? '').toLowerCase();
    if (statusLower === 'cancelled' || statusLower === 'canceled') {
      throw new Error('Sales Order berstatus Cancelled tidak dapat di-short-close.');
    }
    if (so.short_closed_at) {
      throw new Error('Sales Order ini sudah di-short-close sebelumnya.');
    }
    if (itemsErr) throw itemsErr;
    if (doErr) throw doErr;
    if (invErr) throw invErr;

    const hasActiveInvoice = (invRows ?? []).some((inv) => {
      const st = (inv.status ?? '').toLowerCase();
      return st !== 'cancelled' && st !== 'canceled' && !inv.canceled_at;
    });
    if (hasActiveInvoice) {
      throw new Error(
        'Short-close tidak dapat dilakukan karena Invoice sudah diterbitkan.',
      );
    }

    const doIds = (doRows ?? []).map((d) => d.id);
    if (doIds.length === 0) {
      throw new Error(
        'Short-close hanya dapat dilakukan pada SO yang sudah memiliki pengiriman parsial (Surat Jalan / DO).',
      );
    }

    const { data: doItems, error: doItemsErr } = await supabase
      .from('delivery_order_items')
      .select('id, so_item_id, qty_delivered')
      .in('do_id', doIds);
    if (doItemsErr) throw doItemsErr;

    const deliveredByItem = new Map<string, number>();
    for (const di of doItems ?? []) {
      if (!di.so_item_id) continue;
      deliveredByItem.set(
        di.so_item_id,
        (deliveredByItem.get(di.so_item_id) ?? 0) + Number(di.qty_delivered ?? 0),
      );
    }

    const itemsList = soItems ?? [];
    if (itemsList.length === 0) {
      throw new Error('Sales Order tidak memiliki item.');
    }

    let totalDelivered = 0;
    let totalClosedQty = 0;
    const itemsToKeep: typeof itemsList = [];
    const itemsToRemove: typeof itemsList = [];

    for (const item of itemsList) {
      const orderedQty = Number(item.qty ?? 0);
      const deliveredQty = deliveredByItem.get(item.id) ?? 0;
      totalDelivered += deliveredQty;
      const closedForItem = Math.max(0, orderedQty - deliveredQty);
      totalClosedQty += closedForItem;

      if (deliveredQty > 0) {
        itemsToKeep.push(item);
      } else {
        itemsToRemove.push(item);
      }
    }

    if (totalDelivered <= 0 || itemsToKeep.length === 0) {
      throw new Error(
        'Belum ada barang yang terkirim pada Surat Jalan (DO). Gunakan pembatalan bila seluruh pesanan dibatalkan.',
      );
    }
    if (totalClosedQty <= 0) {
      throw new Error(
        'Seluruh qty item pada Sales Order ini sudah terkirim penuh, tidak ada sisa kirim untuk di-short-close.',
      );
    }

    const isDeliveryOnly = Boolean(so.is_delivery_only);

    // 1. Bersihkan item yang belum pernah terkirim sama sekali (deliveredQty === 0)
    if (itemsToRemove.length > 0) {
      const removeIds = itemsToRemove.map((it) => it.id);

      // Lepas relasi purchase_items.so_item_id (nullable)
      await supabase
        .from('purchase_items')
        .update({ so_item_id: null })
        .in('so_item_id', removeIds);

      // Bersihkan baris delivery_order_items ber-qty 0 bila ada
      await supabase
        .from('delivery_order_items')
        .delete()
        .in('so_item_id', removeIds)
        .lte('qty_delivered', 0);

      // Cek apakah ada invoice_items dari Invoice lama yang sudah Cancelled
      const { data: legacyInvItems } = await supabase
        .from('invoice_items')
        .select('so_item_id')
        .in('so_item_id', removeIds);
      const referencedByCancelledInv = new Set(
        (legacyInvItems ?? []).map((row) => row.so_item_id),
      );

      const safeDeleteIds = removeIds.filter((id) => !referencedByCancelledInv.has(id));
      const fallbackZeroIds = removeIds.filter((id) => referencedByCancelledInv.has(id));

      if (safeDeleteIds.length > 0) {
        const { error: delErr } = await supabase
          .from('sales_order_items')
          .delete()
          .in('id', safeDeleteIds)
          .eq('so_id', soId);
        if (delErr) throw delErr;
      }

      if (fallbackZeroIds.length > 0) {
        const { error: zeroErr } = await supabase
          .from('sales_order_items')
          .update({ qty: 0, total_price: 0 })
          .in('id', fallbackZeroIds)
          .eq('so_id', soId);
        if (zeroErr) throw zeroErr;
      }
    }

    // 2. Sesuaikan qty & total_price pada item yang sudah terkirim sebagian/penuh
    let newGrandTotal = 0;
    for (const item of itemsToKeep) {
      const orderedQty = Number(item.qty ?? 0);
      const deliveredQty = deliveredByItem.get(item.id) ?? 0;
      const finalQty = Math.min(orderedQty, deliveredQty);
      const unitPrice = Number(item.unit_price ?? 0);
      const discount = Number(item.discount ?? 0);
      const lineTotal = isDeliveryOnly
        ? 0
        : Math.max(0, Math.round(finalQty * unitPrice * (1 - discount / 100)));

      newGrandTotal += lineTotal;

      if (finalQty !== orderedQty || Number(item.total_price ?? 0) !== lineTotal) {
        const { error: updItemErr } = await supabase
          .from('sales_order_items')
          .update({
            qty: finalQty,
            total_price: lineTotal,
          })
          .eq('id', item.id)
          .eq('so_id', soId);
        if (updItemErr) throw updItemErr;
      }
    }

    const shortClosedAt = new Date().toISOString();
    const { error: soUpdErr } = await supabase
      .from('sales_orders')
      .update({
        grand_total: newGrandTotal,
        status: 'Completed',
        short_closed_at: shortClosedAt,
        short_closed_qty: totalClosedQty,
        short_close_reason: cleanReason,
      })
      .eq('id', soId);
    if (soUpdErr) throw soUpdErr;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/delivery-orders');
    revalidatePath('/dashboard/delivery-orders/create');
    revalidatePath('/dashboard/invoices/create');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return {
      success: true,
      grand_total: newGrandTotal,
      short_closed_qty: totalClosedQty,
      short_closed_at: shortClosedAt,
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Tutup sisa kirim (backorder) pada SO yang SUDAH memiliki Invoice aktif
 * tanpa membuat DO baru dan tanpa mengubah qty item, grand_total, maupun Invoice.
 * Cocok untuk kasus barang sisa sudah dikirim lewat SO pengganti (beda brand/Delivery-Only)
 * sementara Invoice di SO lama tetap berlaku penuh.
 */
export async function closeSalesOrderPostInvoiceAction(
  soId: string,
  payload: { reason: string },
): Promise<
  | {
      success: true;
      short_closed_qty: number;
      short_closed_at: string;
    }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanReason = (payload.reason ?? '').trim();
    if (!cleanReason) {
      throw new Error('Alasan penutupan sisa kirim wajib diisi.');
    }

    const [
      { data: so, error: soErr },
      { data: soItems, error: itemsErr },
      { data: doRows, error: doErr },
      { data: invRows, error: invErr },
    ] = await Promise.all([
      supabase
        .from('sales_orders')
        .select('id, status, short_closed_at')
        .eq('id', soId)
        .single(),
      supabase
        .from('sales_order_items')
        .select('id, qty')
        .eq('so_id', soId),
      supabase.from('delivery_orders').select('id').eq('so_id', soId),
      supabase
        .from('invoices')
        .select('id, status, canceled_at')
        .eq('so_id', soId),
    ]);

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    const statusLower = (so.status ?? '').toLowerCase();
    if (statusLower === 'cancelled' || statusLower === 'canceled') {
      throw new Error('Sales Order berstatus Cancelled tidak dapat ditutup.');
    }
    if (statusLower === 'completed') {
      throw new Error('Sales Order ini sudah berstatus Completed.');
    }
    if (so.short_closed_at) {
      throw new Error('Sisa kirim pada Sales Order ini sudah ditutup sebelumnya.');
    }
    if (itemsErr) throw itemsErr;
    if (doErr) throw doErr;
    if (invErr) throw invErr;

    const hasActiveInvoice = (invRows ?? []).some((inv) => {
      const st = (inv.status ?? '').toLowerCase();
      return st !== 'cancelled' && st !== 'canceled' && !inv.canceled_at;
    });
    if (!hasActiveInvoice) {
      throw new Error(
        'SO ini belum memiliki Invoice aktif. Gunakan fitur Short-Close Sisa (pra-invoice).',
      );
    }

    const doIds = (doRows ?? []).map((d) => d.id);
    if (doIds.length === 0) {
      throw new Error(
        'Penutupan pasca-invoice memerlukan minimal 1 Surat Jalan (DO) yang sudah terkirim.',
      );
    }

    const { data: doItems, error: doItemsErr } = await supabase
      .from('delivery_order_items')
      .select('so_item_id, qty_delivered')
      .in('do_id', doIds);
    if (doItemsErr) throw doItemsErr;

    const deliveredByItem = new Map<string, number>();
    for (const di of doItems ?? []) {
      if (!di.so_item_id) continue;
      deliveredByItem.set(
        di.so_item_id,
        (deliveredByItem.get(di.so_item_id) ?? 0) + Number(di.qty_delivered ?? 0),
      );
    }

    let totalDelivered = 0;
    let totalClosedQty = 0;
    for (const item of soItems ?? []) {
      const orderedQty = Number(item.qty ?? 0);
      const deliveredQty = deliveredByItem.get(item.id) ?? 0;
      totalDelivered += deliveredQty;
      totalClosedQty += Math.max(0, orderedQty - deliveredQty);
    }

    if (totalDelivered <= 0) {
      throw new Error('Belum ada barang yang terkirim pada Surat Jalan (DO).');
    }
    if (totalClosedQty <= 0) {
      throw new Error('Tidak ada sisa kirim untuk ditutup pada Sales Order ini.');
    }

    const shortClosedAt = new Date().toISOString();
    const { error: soUpdErr } = await supabase
      .from('sales_orders')
      .update({
        status: 'Completed',
        short_closed_at: shortClosedAt,
        short_closed_qty: totalClosedQty,
        short_close_reason: cleanReason,
      })
      .eq('id', soId);
    if (soUpdErr) throw soUpdErr;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/delivery-orders');
    revalidatePath('/dashboard/delivery-orders/create');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return {
      success: true,
      short_closed_qty: totalClosedQty,
      short_closed_at: shortClosedAt,
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Ubah SO referensi dan/atau alasan pada SO Delivery-Only.
 * Perubahan otomatis tercatat di document_audit_log lewat trigger tabel sales_orders.
 */
export async function updateSalesOrderDeliveryOnlyMetaAction(
  soId: string,
  payload: { referenceSoId: string; reason: string },
): Promise<{ success: true } | { success: false; error: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanReason = (payload.reason ?? '').trim();
    if (!cleanReason) {
      throw new Error('Alasan Delivery-Only wajib diisi.');
    }

    const { data: so, error: soErr } = await supabase
      .from('sales_orders')
      .select('id, customer_id, status, is_delivery_only')
      .eq('id', soId)
      .single();

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    if (!so.is_delivery_only) {
      throw new Error('Sales Order ini bukan berstatus Delivery-Only.');
    }
    if ((so.status ?? '').toLowerCase() === 'cancelled') {
      throw new Error('Sales Order berstatus Cancelled tidak dapat diubah.');
    }

    const resolvedRef = await resolveValidReferenceSo(supabase, {
      referenceSoId: payload.referenceSoId ?? '',
      expectedCustomerId: so.customer_id,
      excludeSoId: soId,
    });

    const { error: updErr } = await supabase
      .from('sales_orders')
      .update({
        reference_so_id: resolvedRef.referenceSoId,
        reference_invoice_id: resolvedRef.referenceInvoiceId,
        delivery_only_reason: cleanReason,
      })
      .eq('id', soId);

    if (updErr) throw updErr;

    revalidatePath(`/dashboard/sales-orders/${soId}`);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/delivery-orders');
    revalidatePath('/dashboard/monitoring');
    revalidatePath('/dashboard/reports');
    revalidatePath('/dashboard');

    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}