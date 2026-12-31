'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireRole, requireAtasan, requireAdmin, requireSuperAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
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

type ActionResult = { success: boolean; error?: string };

function revalidateInvoiceRelatedPaths(invoiceId: string, soId?: string | null) {
  revalidatePath(`/dashboard/invoices/${invoiceId}`);
  revalidatePath('/dashboard/invoices');
  if (soId) revalidatePath(`/dashboard/sales-orders/${soId}`);
  revalidatePath('/dashboard/monitoring');
  revalidatePath('/dashboard/customer-targets');
  revalidatePath('/dashboard/reports');
  revalidatePath('/dashboard');
}

export async function saveInvoiceEditsAction(
  invoiceId: string,
  payload: {
    discountAmount: number;
    grandTotal?: number; // Opsional, kita hitung ulang di server agar aman
    dueDateNote: string;
    itemNotes: Array<{ id: string; item_note: string }>;
  },
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    // 1. Cek autentikasi & status invoice saat ini
    const { data: inv, error: fetchErr } = await supabase
      .from('invoices')
      .select('status')
      .eq('id', invoiceId)
      .single();

    if (fetchErr || !inv) throw new Error('Invoice tidak ditemukan.');
    if (inv.status === 'Paid' || inv.status === 'Cancelled') {
      throw new Error('Invoice yang sudah lunas atau dibatalkan tidak dapat diubah.');
    }

    // 2. Hitung ulang Subtotal resmi dari database (invoice_items)
    const { data: items, error: itemsErr } = await supabase
      .from('invoice_items')
      .select('total_price')
      .eq('invoice_id', invoiceId);

    if (itemsErr) throw itemsErr;

    const serverSubTotal = (items || []).reduce(
      (sum, item) => sum + Number(item.total_price || 0),
      0,
    );

    const validDiscount = Math.max(0, Number(payload.discountAmount || 0));
    if (validDiscount > serverSubTotal) {
      throw new Error('Nominal diskon tidak boleh melebihi subtotal invoice.');
    }

    const serverGrandTotal = serverSubTotal - validDiscount;

    // 3. Cek total pembayaran yang sudah masuk untuk menyesuaikan status
    const { data: payments } = await supabase
      .from('payments')
      .select('amount_paid')
      .eq('invoice_id', invoiceId);

    const totalPaid = (payments || []).reduce(
      (sum, p) => sum + Number(p.amount_paid || 0),
      0,
    );

    let newStatus = 'Unpaid';
    if (totalPaid >= serverGrandTotal && serverGrandTotal > 0) {
      newStatus = 'Paid';
    } else if (totalPaid > 0) {
      newStatus = 'Partial';
    }

    // 4. Update header invoice dengan nilai yang sudah tervalidasi
    const { error: invErr } = await supabase
      .from('invoices')
      .update({
        discount_amount: validDiscount,
        grand_total: serverGrandTotal,
        due_date_note: payload.dueDateNote,
        amount_paid: totalPaid,
        status: newStatus,
      })
      .eq('id', invoiceId);

    if (invErr) throw invErr;

    // 5. Update catatan per item (pastikan hanya item milik invoice ini)
    if (payload.itemNotes && payload.itemNotes.length > 0) {
      const results = await Promise.all(
        payload.itemNotes.map((note) =>
          supabase
            .from('invoice_items')
            .update({ item_note: note.item_note })
            .eq('id', note.id)
            .eq('invoice_id', invoiceId), // Pengaman tambahan agar tidak salah update invoice lain
        ),
      );

      const failed = results.find((res) => res.error);
      if (failed?.error) {
        return {
          success: false,
          error: 'Diskon tersimpan, tetapi sebagian catatan item gagal diperbarui.',
        };
      }
    }

    revalidateInvoiceRelatedPaths(invoiceId);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function recordPaymentAction(
  invoiceId: string,
  payload: {
    amountPaid: number;
    paymentDate: string;
    referenceNumber: string | null;
    paymentProofUrl?: string | null;
  },
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAtasan();

    if (!payload.amountPaid || payload.amountPaid <= 0) {
      throw new Error('Nominal pembayaran harus lebih dari 0.');
    }

    // 2. Validasi sisa tagihan di sisi Server (Mencegah kelebihan bayar / double submit)
    const [{ data: inv }, { data: existingPayments }] = await Promise.all([
      supabase
        .from('invoices')
        .select('grand_total, status')
        .eq('id', invoiceId)
        .single(),
      supabase
        .from('payments')
        .select('amount_paid')
        .eq('invoice_id', invoiceId),
    ]);

    if (!inv) throw new Error('Invoice tidak ditemukan.');
    if (inv.status === 'Cancelled') {
      throw new Error('Tidak dapat mencatat pembayaran pada invoice yang dibatalkan.');
    }

    const currentPaid = (existingPayments || []).reduce(
      (sum, p) => sum + Number(p.amount_paid || 0),
      0,
    );
    const balanceDue = Number(inv.grand_total || 0) - currentPaid;

    if (payload.amountPaid > balanceDue) {
      throw new Error(
        `Nominal melebihi sisa tagihan (Maksimal: Rp ${balanceDue.toLocaleString('id-ID')}).`,
      );
    }

    // 3. Insert ke tabel payments (Trigger DB akan mengupdate status invoice)
    const { error } = await supabase.from('payments').insert({
      invoice_id: invoiceId,
      amount_paid: payload.amountPaid,
      payment_date: payload.paymentDate,
      payment_method: 'Transfer Bank',
      reference_number: payload.referenceNumber,
      payment_proof_url: payload.paymentProofUrl || null,
    });
    if (error) throw error;

    // 4. Sinkronkan kolom amount_paid di tabel invoices
    await supabase
      .from('invoices')
      .update({ amount_paid: currentPaid + payload.amountPaid })
      .eq('id', invoiceId);

    revalidateInvoiceRelatedPaths(invoiceId);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function cancelInvoiceAction(
  invoiceId: string,
  reason: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireRole(['admin', 'atasan', 'superadmin']);
    if (!reason || !reason.trim()) {
      throw new Error('Alasan pembatalan wajib diisi.');
    }

    const [{ data: inv, error: invErr }, { count: paymentCount, error: payErr }] =
      await Promise.all([
        supabase
          .from('invoices')
          .select('id, status, amount_paid')
          .eq('id', invoiceId)
          .single(),
        supabase
          .from('payments')
          .select('id', { count: 'exact', head: true })
          .eq('invoice_id', invoiceId),
      ]);

    if (invErr || !inv) {
      throw new Error('Invoice tidak ditemukan.');
    }
    if (payErr) throw payErr;

    if ((paymentCount ?? 0) > 0 || Number(inv.amount_paid ?? 0) > 0) {
      throw new Error(
        'Invoice yang sudah memiliki catatan pembayaran tidak dapat dibatalkan. Hapus seluruh pembayaran terlebih dahulu.',
      );
    }

    const { error } = await supabase.rpc('cancel_invoice', {
      p_invoice_id: invoiceId,
      p_reason: reason.trim(),
    });
    if (error) throw error;

    revalidateInvoiceRelatedPaths(invoiceId);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateInvoiceAddressAction(
  invoiceID: string,
  newAddressID: string,
) {
  try {
    await requireAdmin();
    const supabase = await createClient();
    // Update address_id di table invoices
    const { error } = await supabase
      .from('invoices')
      .update({ address_id: newAddressID })
      .eq('id', invoiceID);

    if (error) throw new Error(error.message);
    revalidateInvoiceRelatedPaths(invoiceID);
    return { success: true };
  } catch (error) {
    console.error('Gagal update alamat invoice:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateInvoiceTermsAction(
  invoiceId: string,
  payload: {
    deliveryTerm: string | null;
    paymentCategory: PaymentCategory;
    dueTermValue: number;
    dueTermUnit: DueTermUnit;
  },
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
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

    const { data: inv, error: fetchErr } = await supabase
      .from('invoices')
      .select('status, created_at')
      .eq('id', invoiceId)
      .single();

    if (fetchErr || !inv) throw new Error('Invoice tidak ditemukan.');
    if (inv.status === 'Paid' || inv.status === 'Cancelled') {
      throw new Error('Invoice yang sudah lunas atau dibatalkan tidak dapat diubah.');
    }

    const issueDateISO = inv.created_at
      ? todayJakartaISO(new Date(inv.created_at))
      : todayJakartaISO();
    const computedDueDate = computeInvoiceDueDateISO(
      issueDateISO,
      validTermValue,
      payload.dueTermUnit,
    );

    const { error: updErr } = await supabase
      .from('invoices')
      .update({
        delivery_term: payload.deliveryTerm?.trim() || null,
        payment_category: payload.paymentCategory,
        due_term_value: validTermValue,
        due_term_unit: payload.dueTermUnit,
        due_date: computedDueDate,
      })
      .eq('id', invoiceId);

    if (updErr) throw new Error(updErr.message);

    revalidateInvoiceRelatedPaths(invoiceId);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function deletePaymentSuperAdminAction(
  invoiceId: string,
  paymentId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const { data: inv, error: invErr } = await supabase
      .from('invoices')
      .select('id, so_id, grand_total, status')
      .eq('id', invoiceId)
      .single();

    if (invErr || !inv) throw new Error('Invoice tidak ditemukan.');

    const { error: delErr } = await supabase
      .from('payments')
      .delete()
      .eq('id', paymentId)
      .eq('invoice_id', invoiceId);

    if (delErr) throw delErr;

    // Hitung ulang total terbayar dan status invoice secara akurat di server
    const { data: remainingPayments, error: remErr } = await supabase
      .from('payments')
      .select('amount_paid')
      .eq('invoice_id', invoiceId);

    if (remErr) throw remErr;

    const newTotalPaid = (remainingPayments ?? []).reduce(
      (sum, p) => sum + Number(p.amount_paid || 0),
      0,
    );
    const grandTotal = Number(inv.grand_total || 0);

    let nextStatus = inv.status ?? 'Unpaid';
    if (inv.status !== 'Cancelled') {
      if (newTotalPaid >= grandTotal && grandTotal > 0) {
        nextStatus = 'Paid';
      } else if (newTotalPaid > 0) {
        nextStatus = 'Partial';
      } else {
        nextStatus = 'Unpaid';
      }
    }

    const { error: syncErr } = await supabase
      .from('invoices')
      .update({
        amount_paid: newTotalPaid,
        status: nextStatus,
      })
      .eq('id', invoiceId);

    if (syncErr) throw syncErr;

    revalidateInvoiceRelatedPaths(invoiceId, inv.so_id);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Buka kembali (Reopen) Invoice berstatus Cancelled.
 * Guard mencegah duplicate invoice aktif untuk SO yang sama, lalu hitung ulang status dari payments.
 */
export async function reopenInvoiceSuperAdminAction(
  invoiceId: string,
): Promise<{ success: boolean; newStatus?: string; error?: string }> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const { data: inv, error: invErr } = await supabase
      .from('invoices')
      .select('id, so_id, grand_total, status')
      .eq('id', invoiceId)
      .single();

    if (invErr || !inv) throw new Error('Invoice tidak ditemukan.');

    const currentStatus = (inv.status ?? '').toLowerCase();
    if (currentStatus !== 'cancelled' && currentStatus !== 'canceled') {
      throw new Error('Hanya invoice berstatus Dibatalkan (Cancelled) yang dapat dibuka kembali.');
    }

    // Cegah duplikasi invoice aktif pada SO yang sama
    if (inv.so_id) {
      const { data: activeOther } = await supabase
        .from('invoices')
        .select('id, invoice_number')
        .eq('so_id', inv.so_id)
        .neq('id', invoiceId)
        .neq('status', 'Cancelled')
        .limit(1)
        .maybeSingle();

      if (activeOther) {
        throw new Error(
          `Tidak dapat membuka kembali invoice ini karena SO terkait sudah memiliki invoice aktif (${activeOther.invoice_number}).`,
        );
      }
    }

    const { data: payments, error: payErr } = await supabase
      .from('payments')
      .select('amount_paid')
      .eq('invoice_id', invoiceId);

    if (payErr) throw payErr;

    const totalPaid = (payments ?? []).reduce(
      (sum, p) => sum + Number(p.amount_paid || 0),
      0,
    );
    const grandTotal = Number(inv.grand_total || 0);

    let nextStatus = 'Unpaid';
    if (totalPaid >= grandTotal && grandTotal > 0) {
      nextStatus = 'Paid';
    } else if (totalPaid > 0) {
      nextStatus = 'Partial';
    }

    const { error: updErr } = await supabase
      .from('invoices')
      .update({
        status: nextStatus,
        amount_paid: totalPaid,
        cancel_reason: null,
        canceled_at: null,
      })
      .eq('id', invoiceId);

    if (updErr) throw updErr;

    revalidateInvoiceRelatedPaths(invoiceId, inv.so_id);
    return { success: true, newStatus: nextStatus };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Koreksi tanggal terbit (created_at) & jatuh tempo (due_date) Invoice.
 */
export async function updateInvoiceDatesSuperAdminAction(
  invoiceId: string,
  payload: {
    invoiceDate: string;
    dueDate: string;
  },
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanIssueDate = payload.invoiceDate?.trim();
    const cleanDueDate = payload.dueDate?.trim();

    if (!isValidISODate(cleanIssueDate)) {
      throw new Error('Format tanggal terbit invoice tidak valid.');
    }
    if (!isValidISODate(cleanDueDate)) {
      throw new Error('Format tanggal jatuh tempo tidak valid.');
    }

    const { data: inv, error: fetchErr } = await supabase
      .from('invoices')
      .select('id, so_id')
      .eq('id', invoiceId)
      .single();

    if (fetchErr || !inv) throw new Error('Invoice tidak ditemukan.');

    const { error: updErr } = await supabase
      .from('invoices')
      .update({
        created_at: isoDateToJakartaNoonUTC(cleanIssueDate),
        due_date: cleanDueDate,
      })
      .eq('id', invoiceId);

    if (updErr) throw updErr;

    revalidateInvoiceRelatedPaths(invoiceId, inv.so_id);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
