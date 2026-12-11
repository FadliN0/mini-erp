'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from "@/lib/errors";
import { isQuotationCancelled } from "@/lib/quotation-status";
import type { TablesInsert } from "@/lib/database.types";

type ActionResult = { success: boolean; error?: string };

type UpdateQuotationPayload = {
  customerId: string;
  addressId: string;
  validUntil: string;
  mrNumber: string;
  notes: string;
  franco: string | null;
  grandTotal: number;
  items: TablesInsert<"quotation_items">[];
};

export async function updateQuotationAction(
  id: string,
  payload: UpdateQuotationPayload,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();

    const { data: existing, error: fetchErr } = await supabase
      .from('quotations')
      .select('status, customer_id')
      .eq('id', id)
      .single();
    if (fetchErr || !existing) throw new Error('Quotation tidak ditemukan.');
    if (isQuotationCancelled(existing.status)) {
      throw new Error('Quotation berstatus Batal tidak dapat diedit.');
    }

    // Jika pelanggan diganti, pastikan pelanggan tujuan aktif
    if (payload.customerId !== existing.customer_id) {
      const { data: nextCust } = await supabase
        .from('customers')
        .select('id, company_name, is_active')
        .eq('id', payload.customerId)
        .maybeSingle();
      if (!nextCust || !nextCust.is_active) {
        throw new Error(
          'Pelanggan yang dipilih sedang nonaktif dan tidak dapat dipakai.',
        );
      }
    }

    // Jika ada produk baru ditambahkan (bukan bagian dari item lama), pastikan produk aktif
    const { data: oldItems } = await supabase
      .from('quotation_items')
      .select('product_id')
      .eq('quotation_id', id);
    const oldProdIds = new Set((oldItems ?? []).map((it) => it.product_id));
    const newlyAddedProdIds = Array.from(
      new Set(
        (payload.items ?? [])
          .map((it) => it.product_id)
          .filter((pid): pid is string => Boolean(pid) && !oldProdIds.has(pid)),
      ),
    );
    if (newlyAddedProdIds.length > 0) {
      const { data: newProds } = await supabase
        .from('products')
        .select('id, part_code, is_active')
        .in('id', newlyAddedProdIds);
      const inactiveProd = (newProds ?? []).find((p) => !p.is_active);
      if (inactiveProd) {
        throw new Error(
          `Produk "${inactiveProd.part_code}" sedang nonaktif dan tidak dapat ditambahkan.`,
        );
      }
    }

    const { error: qErr } = await supabase
      .from('quotations')
      .update({
        customer_id: payload.customerId,
        address_id: payload.addressId,
        valid_until: payload.validUntil,
        mr_number: payload.mrNumber,
        notes: payload.notes,
        franco: payload.franco?.trim() || null,
        grand_total: payload.grandTotal,
        status: 'Draft',
      })
      .eq('id', id);
    if (qErr) throw qErr;

    const { error: delErr } = await supabase
      .from('quotation_items')
      .delete()
      .eq('quotation_id', id);
    if (delErr) throw delErr;

    const { error: iErr } = await supabase
      .from('quotation_items')
      .insert(payload.items);
    if (iErr) throw iErr;

    revalidatePath(`/dashboard/quotations/${id}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}