'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin, requireRole, requireSuperAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/errors';
import type { QuotationItemPayload } from '@/lib/quotation-items';
import {
  getQuotationLostInfo,
  isQuotationCancelled,
} from '@/lib/quotation-status';
import { isValidISODate, isoDateToJakartaNoonUTC } from '@/lib/invoice-terms';
import { resolveValidReferenceSo } from '@/lib/sales-order-reference';

type ActionResult = { success: boolean; error?: string };

function revalidateQuotationPaths(id: string) {
  revalidatePath(`/dashboard/quotations/${id}`);
  revalidatePath('/dashboard/quotations');
  revalidatePath('/dashboard/monitoring');
  revalidatePath('/dashboard');
}

export async function updateQuotationStatusAction(
  id: string,
  newStatus: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    const { data: current, error: fetchErr } = await supabase
      .from('quotations')
      .select('status, created_at, lost_reset_at')
      .eq('id', id)
      .single();
    if (fetchErr || !current) throw new Error('Quotation tidak ditemukan.');
    if (isQuotationCancelled(current.status)) {
      throw new Error(
        'Quotation berstatus Batal tidak dapat diubah statusnya. Gunakan "Aktifkan Kembali" terlebih dahulu.',
      );
    }
    if (newStatus === 'Approved' && getQuotationLostInfo(current).isLost) {
      throw new Error(
        'Quotation berlabel Lost (>30 hari) tidak dapat disetujui sebelum dibuka kembali. Klik "Buka Kembali" terlebih dahulu.',
      );
    }

    const { error } = await supabase
      .from('quotations')
      .update({ status: newStatus })
      .eq('id', id);
    if (error) throw error;
    revalidateQuotationPaths(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Tandai Batal (Cancelled) — guard admin, atasan, dan superadmin.
 * Hanya berlaku untuk QO berstatus Draft atau Sent (dan belum punya SO).
 */
export async function cancelQuotationAction(
  id: string,
  reason?: string | null,
): Promise<
  | { success: true; cancel_reason: string | null; cancelled_at: string }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireRole(['admin', 'atasan', 'superadmin']);

    const [{ data: qo, error: qoErr }, { data: existingSO }] = await Promise.all(
      [
        supabase.from('quotations').select('status').eq('id', id).single(),
        supabase
          .from('sales_orders')
          .select('id')
          .eq('quotation_id', id)
          .maybeSingle(),
      ],
    );

    if (qoErr || !qo) throw new Error('Quotation tidak ditemukan.');
    if (existingSO) {
      throw new Error(
        'Quotation tidak dapat dibatalkan karena sudah memiliki Sales Order.',
      );
    }
    if (qo.status !== 'Draft' && qo.status !== 'Sent') {
      throw new Error(
        'Hanya Quotation berstatus Draft atau Sent yang dapat ditandai Batal.',
      );
    }

    const cleanReason = (reason ?? '').trim() || null;
    const cancelledAt = new Date().toISOString();

    const { error } = await supabase
      .from('quotations')
      .update({
        status: 'Cancelled',
        cancel_reason: cleanReason,
        cancelled_at: cancelledAt,
      })
      .eq('id', id);

    if (error) throw error;

    revalidateQuotationPaths(id);
    return {
      success: true,
      cancel_reason: cleanReason,
      cancelled_at: cancelledAt,
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Aktifkan Kembali QO berstatus Cancelled -> kembali ke Draft.
 * Guard: admin, atasan, dan superadmin.
 */
export async function reactivateQuotationAction(
  id: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireRole(['admin', 'atasan', 'superadmin']);

    const { data: qo, error: qoErr } = await supabase
      .from('quotations')
      .select('status')
      .eq('id', id)
      .single();

    if (qoErr || !qo) throw new Error('Quotation tidak ditemukan.');
    if (!isQuotationCancelled(qo.status)) {
      throw new Error('Hanya Quotation berstatus Batal yang dapat diaktifkan kembali.');
    }

    const { error } = await supabase
      .from('quotations')
      .update({
        status: 'Draft',
        cancel_reason: null,
        cancelled_at: null,
      })
      .eq('id', id);

    if (error) throw error;

    revalidateQuotationPaths(id);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Buka Kembali QO berlabel Lost (>30 hari) — mengisi lost_reset_at = now(),
 * status tetap 'Sent', label Lost hilang, dan hitungan 30 hari dimulai ulang.
 * Guard khusus superadmin.
 */
export async function reopenLostQuotationAction(
  id: string,
): Promise<
  | { success: true; lost_reset_at: string }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const { data: qo, error: qoErr } = await supabase
      .from('quotations')
      .select('status, created_at, lost_reset_at')
      .eq('id', id)
      .single();

    if (qoErr || !qo) throw new Error('Quotation tidak ditemukan.');
    if (!getQuotationLostInfo(qo).isLost) {
      throw new Error(
        'Quotation ini tidak berlabel Lost atau sudah dibuka kembali.',
      );
    }

    const resetAt = new Date().toISOString();
    const { error } = await supabase
      .from('quotations')
      .update({ lost_reset_at: resetAt })
      .eq('id', id);

    if (error) throw error;

    revalidateQuotationPaths(id);
    return { success: true, lost_reset_at: resetAt };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

// Bentuk hasil RPC generate_sales_order saat sukses.
type GenerateSOResult = {
  success?: boolean;
  so_id?: string;
  so_number?: string;
};

type GenerateSOPayload = {
  quotationId: string;
  poNumber: string;
  customerId: string;
  addressId: string;
  grandTotal: number;
  items: QuotationItemPayload[];
  isDeliveryOnly?: boolean;
  referenceSoId?: string | null;
  deliveryOnlyReason?: string | null;
};

export async function generateSalesOrderAction(
  payload: GenerateSOPayload,
): Promise<{ success: boolean; data?: GenerateSOResult; error?: string }> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    // Tolak konversi ke SO bila Quotation berstatus Cancelled atau berlabel Lost (signature RPC tidak diubah)
    const { data: qo, error: qoErr } = await supabase
      .from('quotations')
      .select('status, created_at, lost_reset_at')
      .eq('id', payload.quotationId)
      .single();

    if (qoErr || !qo) throw new Error('Quotation tidak ditemukan.');
    if (isQuotationCancelled(qo.status)) {
      throw new Error(
        'Quotation berstatus Batal tidak dapat dibuatkan Sales Order.',
      );
    }
    if (getQuotationLostInfo(qo).isLost) {
      throw new Error(
        'Quotation berlabel Lost (>30 hari) tidak dapat dibuatkan Sales Order sebelum dibuka kembali.',
      );
    }

    const isDeliveryOnly = Boolean(payload.isDeliveryOnly);
    const cleanReason = (payload.deliveryOnlyReason ?? '').trim();
    let resolvedRef: Awaited<ReturnType<typeof resolveValidReferenceSo>> | null =
      null;

    if (isDeliveryOnly) {
      if (!cleanReason) {
        throw new Error('Alasan SO Delivery-Only wajib diisi.');
      }
      resolvedRef = await resolveValidReferenceSo(supabase, {
        referenceSoId: payload.referenceSoId ?? '',
        expectedCustomerId: payload.customerId,
      });
    }

    const effectiveItems = isDeliveryOnly
      ? (payload.items ?? []).map((it) => ({ ...it, total_price: 0 }))
      : payload.items;
    const effectiveGrandTotal = isDeliveryOnly ? 0 : payload.grandTotal;

    const { data, error } = await supabase.rpc('generate_sales_order', {
      p_quotation_id: payload.quotationId,
      p_po_number: payload.poNumber,
      p_customer_id: payload.customerId,
      p_address_id: payload.addressId,
      p_grand_total: effectiveGrandTotal,
      p_items: effectiveItems,
    });
    if (error) throw error;

    // Wariskan snapshot sub_code + tegakkan kolom delivery-only & nolkan total di server (tanpa ubah signature RPC)
    const rpcResult = data as unknown as GenerateSOResult | null;
    if (rpcResult?.so_id) {
      if (isDeliveryOnly && resolvedRef) {
        const [{ error: soUpdErr }, { error: soItemsUpdErr }] =
          await Promise.all([
            supabase
              .from('sales_orders')
              .update({
                is_delivery_only: true,
                reference_so_id: resolvedRef.referenceSoId,
                reference_invoice_id: resolvedRef.referenceInvoiceId,
                delivery_only_reason: cleanReason,
                grand_total: 0,
              })
              .eq('id', rpcResult.so_id),
            supabase
              .from('sales_order_items')
              .update({ total_price: 0 })
              .eq('so_id', rpcResult.so_id),
          ]);
        if (soUpdErr) throw soUpdErr;
        if (soItemsUpdErr) throw soItemsUpdErr;
      }

      const [{ data: qoItems }, { data: soItems }] = await Promise.all([
        supabase
          .from('quotation_items')
          .select('id, product_id, qty, unit_price, sub_code')
          .eq('quotation_id', payload.quotationId),
        supabase
          .from('sales_order_items')
          .select('id, product_id, qty, unit_price, sub_code')
          .eq('so_id', rpcResult.so_id),
      ]);

      const qoWithSubcode = (qoItems ?? []).filter((qi) =>
        Boolean(qi.sub_code?.trim()),
      );
      if (qoWithSubcode.length > 0 && (soItems ?? []).length > 0) {
        const remainingSo = [...(soItems ?? [])];
        for (const qi of qoItems ?? []) {
          const matchIdx = remainingSo.findIndex(
            (si) =>
              si.product_id === qi.product_id &&
              Number(si.qty) === Number(qi.qty) &&
              Number(si.unit_price) === Number(qi.unit_price),
          );
          const fallbackIdx =
            matchIdx >= 0
              ? matchIdx
              : remainingSo.findIndex((si) => si.product_id === qi.product_id);
          if (fallbackIdx < 0) continue;

          const [matchedSo] = remainingSo.splice(fallbackIdx, 1);
          const cleanSc = qi.sub_code?.trim() || null;
          if (cleanSc && matchedSo.sub_code !== cleanSc) {
            await supabase
              .from('sales_order_items')
              .update({ sub_code: cleanSc })
              .eq('id', matchedSo.id);
          }
        }
      }
    }

    revalidateQuotationPaths(payload.quotationId);
    revalidatePath('/dashboard/sales-orders');
    revalidatePath('/dashboard/invoices/create');
    return { success: true, data: data as unknown as GenerateSOResult };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

/**
 * Khusus Superadmin: Koreksi tanggal terbit (created_at) & masa berlaku (valid_until) Quotation.
 */
export async function updateQuotationDatesSuperAdminAction(
  id: string,
  payload: {
    createdDate: string;
    validUntil: string | null;
  },
): Promise<
  | { success: true; created_at: string; valid_until: string | null }
  | { success: false; error: string }
> {
  const supabase = await createClient();
  try {
    await requireSuperAdmin();

    const cleanCreated = payload.createdDate?.trim();
    const cleanValidUntil = payload.validUntil?.trim() || null;

    if (!isValidISODate(cleanCreated)) {
      throw new Error('Format tanggal penawaran tidak valid.');
    }
    if (cleanValidUntil && !isValidISODate(cleanValidUntil)) {
      throw new Error('Format tanggal masa berlaku (Valid Until) tidak valid.');
    }

    const createdAtIso = isoDateToJakartaNoonUTC(cleanCreated);
    const { error } = await supabase
      .from('quotations')
      .update({
        created_at: createdAtIso,
        valid_until: cleanValidUntil,
      })
      .eq('id', id);

    if (error) throw error;

    revalidateQuotationPaths(id);
    return {
      success: true,
      created_at: createdAtIso,
      valid_until: cleanValidUntil,
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
