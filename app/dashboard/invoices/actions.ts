'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabaseServer';
import { requireAtasan } from '@/lib/auth-guards';
import { getErrorMessage } from '@/lib/errors';

export type BulkPaymentItemInput = {
  invoiceId: string;
  amountPaid: number;
};

export type BulkPaymentPayload = {
  paymentDate: string;
  paymentMethod: string;
  referenceNumber: string | null;
  items: BulkPaymentItemInput[];
};

export type BulkPaymentFailure = {
  invoiceId: string;
  invoiceNumber: string;
  companyName: string;
  reason: string;
};

export type BulkPaymentResult = {
  success: boolean;
  error?: string;
  succeededCount: number;
  failedCount: number;
  failures: BulkPaymentFailure[];
};

export async function recordBulkPaymentAction(
  payload: BulkPaymentPayload,
): Promise<BulkPaymentResult> {
  try {
    await requireAtasan();

    const cleanDate = payload.paymentDate?.trim();
    if (!cleanDate) {
      throw new Error('Tanggal pembayaran wajib diisi.');
    }

    const cleanMethod = payload.paymentMethod?.trim() || 'Transfer Bank';
    const cleanRef = payload.referenceNumber?.trim() || null;

    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('Tidak ada invoice yang dipilih untuk dibayar.');
    }

    const supabase = await createClient();
    const failures: BulkPaymentFailure[] = [];
    const succeededIds: string[] = [];
    const seenIds = new Set<string>();

    for (const item of payload.items) {
      const invoiceId = item.invoiceId?.trim();
      if (!invoiceId) {
        failures.push({
          invoiceId: '',
          invoiceNumber: '-',
          companyName: '-',
          reason: 'ID invoice kosong.',
        });
        continue;
      }

      if (seenIds.has(invoiceId)) {
        failures.push({
          invoiceId,
          invoiceNumber: invoiceId,
          companyName: '-',
          reason: 'Invoice duplikat dalam satu pengajuan.',
        });
        continue;
      }
      seenIds.add(invoiceId);

      try {
        const [{ data: inv, error: invErr }, { data: existingPayments, error: payFetchErr }] =
          await Promise.all([
            supabase
              .from('invoices')
              .select('id, invoice_number, grand_total, status, customers ( company_name )')
              .eq('id', invoiceId)
              .maybeSingle(),
            supabase
              .from('payments')
              .select('amount_paid')
              .eq('invoice_id', invoiceId),
          ]);

        const invoiceNumber = inv?.invoice_number || invoiceId;
        const companyName = inv?.customers?.company_name || '-';

        if (invErr || !inv) {
          failures.push({
            invoiceId,
            invoiceNumber,
            companyName,
            reason: 'Invoice tidak ditemukan.',
          });
          continue;
        }

        const statusLower = (inv.status || '').toLowerCase();
        if (statusLower === 'cancelled' || statusLower === 'canceled') {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: 'Tidak dapat mencatat pembayaran pada invoice yang dibatalkan.',
          });
          continue;
        }

        if (statusLower === 'paid') {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: 'Invoice sudah berstatus Lunas (Paid).',
          });
          continue;
        }

        if (payFetchErr) {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: `Gagal memeriksa riwayat pembayaran: ${payFetchErr.message}`,
          });
          continue;
        }

        const amount = Number(item.amountPaid);
        if (!Number.isFinite(amount) || amount <= 0) {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: 'Nominal pembayaran harus lebih dari 0.',
          });
          continue;
        }

        const currentPaid = (existingPayments || []).reduce(
          (sum, p) => sum + Number(p.amount_paid || 0),
          0,
        );
        const balanceDue = Math.max(0, Number(inv.grand_total || 0) - currentPaid);

        if (balanceDue <= 0) {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: 'Sisa tagihan sudah 0 (Lunas).',
          });
          continue;
        }

        if (amount > balanceDue) {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: `Nominal (Rp ${amount.toLocaleString('id-ID')}) melebihi sisa tagihan terkini (Maksimal: Rp ${balanceDue.toLocaleString('id-ID')}).`,
          });
          continue;
        }

        const { error: insertErr } = await supabase.from('payments').insert({
          invoice_id: inv.id,
          amount_paid: amount,
          payment_date: cleanDate,
          payment_method: cleanMethod,
          reference_number: cleanRef,
          payment_proof_url: null,
        });

        if (insertErr) {
          failures.push({
            invoiceId: inv.id,
            invoiceNumber,
            companyName,
            reason: insertErr.message,
          });
          continue;
        }

        // Sinkronkan kolom amount_paid di tabel invoices (status diperbarui trigger DB)
        await supabase
          .from('invoices')
          .update({ amount_paid: currentPaid + amount })
          .eq('id', inv.id);

        succeededIds.push(inv.id);
      } catch (itemError) {
        failures.push({
          invoiceId,
          invoiceNumber: invoiceId,
          companyName: '-',
          reason: getErrorMessage(itemError),
        });
      }
    }

    if (succeededIds.length > 0) {
      for (const id of succeededIds) {
        revalidatePath(`/dashboard/invoices/${id}`);
      }
      revalidatePath('/dashboard/invoices');
      revalidatePath('/dashboard/reports');
      revalidatePath('/dashboard');
    }

    return {
      success: true,
      succeededCount: succeededIds.length,
      failedCount: failures.length,
      failures,
    };
  } catch (error) {
    return {
      success: false,
      error: getErrorMessage(error),
      succeededCount: 0,
      failedCount: 0,
      failures: [],
    };
  }
}
