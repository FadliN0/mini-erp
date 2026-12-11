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
  qty: number;
  unit_price: number;
  discount: number; // Persentase 0-100
};

/**
 * Khusus Superadmin: Tambah, ubah (ganti produk / qty / harga / diskon),
 * atau hapus item di level Sales Order.
 * Menjaga integritas DO, Invoice, dan sinkronisasi grand_total + status SO.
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
        qty,
        unit_price: unitPrice,
        discount,
        total_price: Math.max(0, totalPrice),
      };
    });

    // Ambil data SO, item existing, DO terkait, dan master produk yang dibutuhkan
    const uniqueProductIds = Array.from(
      new Set(normalizedItems.map((i) => i.product_id)),
    );

    const [{ data: so, error: soErr }, { data: existingItems, error: exErr }, { data: productsData, error: prodErr }, { data: dos }] =
      await Promise.all([
        supabase
          .from('sales_orders')
          .select('id, status')
          .eq('id', soId)
          .single(),
        supabase
          .from('sales_order_items')
          .select('id, product_id, part_code, part_name, unit, remark')
          .eq('so_id', soId),
        supabase
          .from('products')
          .select('id, part_code, part_name, unit, remark')
          .in('id', uniqueProductIds),
        supabase
          .from('delivery_orders')
          .select('id')
          .eq('so_id', soId),
      ]);

    if (soErr || !so) throw new Error('Sales Order tidak ditemukan.');
    if (exErr) throw exErr;
    if (prodErr) throw prodErr;

    const productMap = new Map(
      (productsData ?? []).map((p) => [p.id, p]),
    );
    for (const item of normalizedItems) {
      if (!productMap.has(item.product_id)) {
        throw new Error('Salah satu produk yang dipilih tidak ditemukan di master produk.');
      }
    }

    const existingList = existingItems ?? [];
    const existingMap = new Map(existingList.map((e) => [e.id, e]));
    const existingIds = existingList.map((e) => e.id);
    const doIds = (dos ?? []).map((d) => d.id);

    // Cek relasi ke delivery_order_items & invoice_items
    const [doItemsRes, invItemsRes] = await Promise.all([
      doIds.length > 0
        ? supabase
            .from('delivery_order_items')
            .select('so_item_id, qty_delivered')
            .in('do_id', doIds)
        : Promise.resolve({ data: [] as { so_item_id: string; qty_delivered: number }[], error: null }),
      existingIds.length > 0
        ? supabase
            .from('invoice_items')
            .select('so_item_id')
            .in('so_item_id', existingIds)
        : Promise.resolve({ data: [] as { so_item_id: string }[], error: null }),
    ]);

    if (doItemsRes.error) throw doItemsRes.error;
    if (invItemsRes.error) throw invItemsRes.error;

    const deliveredByItem = new Map<string, number>();
    for (const di of doItemsRes.data ?? []) {
      deliveredByItem.set(
        di.so_item_id,
        (deliveredByItem.get(di.so_item_id) ?? 0) + Number(di.qty_delivered || 0),
      );
    }
    const invoicedItemSet = new Set(
      (invItemsRes.data ?? []).map((ii) => ii.so_item_id),
    );

    const incomingIds = new Set(
      normalizedItems.map((i) => i.id).filter((v): v is string => Boolean(v)),
    );
    const toDelete = existingList.filter((e) => !incomingIds.has(e.id));

    // Validasi item yang dihapus tidak boleh terikat DO / Invoice
    for (const delItem of toDelete) {
      const delQty = deliveredByItem.get(delItem.id) ?? 0;
      if (delQty > 0) {
        throw new Error(
          `Item "${delItem.part_name || delItem.part_code || delItem.id}" tidak dapat dihapus karena sudah dikirim (${delQty}) pada Surat Jalan (DO). Hapus DO terkait terlebih dahulu.`,
        );
      }
      if (invoicedItemSet.has(delItem.id)) {
        throw new Error(
          `Item "${delItem.part_name || delItem.part_code || delItem.id}" tidak dapat dihapus karena sudah terhubung ke Invoice. Anda masih bisa mengubah qty/produknya.`,
        );
      }
    }

    // Validasi qty item yang dipertahankan tidak boleh < qty yang sudah dikirim
    for (const item of normalizedItems) {
      if (item.id && existingMap.has(item.id)) {
        const delQty = deliveredByItem.get(item.id) ?? 0;
        if (item.qty < delQty) {
          const prod = productMap.get(item.product_id);
          throw new Error(
            `Qty "${prod?.part_name ?? prod?.part_code ?? item.id}" (${item.qty}) tidak boleh lebih kecil dari qty yang sudah terkirim (${delQty}).`,
          );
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
      if (item.id && existingMap.has(item.id)) {
        const prev = existingMap.get(item.id)!;
        const productChanged = prev.product_id !== item.product_id;

        const updatePayload: TablesUpdate<'sales_order_items'> = {
          product_id: item.product_id,
          qty: item.qty,
          unit_price: item.unit_price,
          discount: item.discount,
          total_price: item.total_price,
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
          qty: item.qty,
          unit_price: item.unit_price,
          discount: item.discount,
          total_price: item.total_price,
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

    // 3. Hitung ulang grand_total & sinkronkan status SO terhadap DO yang ada
    const { data: finalItems, error: finalErr } = await supabase
      .from('sales_order_items')
      .select('id, qty, total_price')
      .eq('so_id', soId);

    if (finalErr) throw finalErr;

    const newGrandTotal = (finalItems ?? []).reduce(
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

    const { error: soUpdErr } = await supabase
      .from('sales_orders')
      .update({
        grand_total: newGrandTotal,
        status: nextStatus,
      })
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