'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import type { TablesUpdate } from '@/lib/database.types';
import {
  DUE_TERM_UNITS,
  PAYMENT_CATEGORIES,
  computeInvoiceDueDateISO,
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