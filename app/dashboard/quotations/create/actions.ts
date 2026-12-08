'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireAdmin } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from "@/lib/errors";
import type { QuotationItemPayload } from "@/lib/quotation-items";

type ActionResult = { success: boolean; error?: string };

type CreateQuotationPayload = {
  quotationNumber: string;
  customerId: string;
  addressId: string;
  validUntil: string;
  mrNumber: string | null;
  grandTotal: number;
  notes: string | null;
  franco: string | null;
  items: QuotationItemPayload[];
};

export async function getCustomerAddressesAction(customerId: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customer_addresses')
    .select('*')
    .eq('customer_id', customerId);

  if (error) {
    console.error('Gagal mengambil alamat:', error.message);
    return [];
  }
  return data || [];
}

export async function createQuotationAction(
  payload: CreateQuotationPayload,
): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    await requireAdmin();
    const { data, error } = await supabase.rpc('create_quotation_transaction', {
      p_quotation_number: payload.quotationNumber,
      p_customer_id: payload.customerId,
      p_address_id: payload.addressId,
      p_valid_until: payload.validUntil,
      p_mr_number: payload.mrNumber,
      p_grand_total: payload.grandTotal,
      p_notes: payload.notes,
      p_items: payload.items,
    });
    if (error) throw error;

    const cleanFranco = payload.franco?.trim() || null;
    if (cleanFranco !== null) {
      const rpcObj =
        data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : null;
      const returnedId =
        typeof rpcObj?.quotation_id === 'string'
          ? rpcObj.quotation_id
          : typeof rpcObj?.id === 'string'
            ? rpcObj.id
            : typeof data === 'string'
              ? data
              : null;

      if (returnedId) {
        const { error: francoErr } = await supabase
          .from('quotations')
          .update({ franco: cleanFranco })
          .eq('id', returnedId);
        if (francoErr) throw francoErr;
      } else {
        const { data: createdRow, error: findErr } = await supabase
          .from('quotations')
          .select('id')
          .eq('quotation_number', payload.quotationNumber)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        if (findErr) throw findErr;
        const { error: francoErr } = await supabase
          .from('quotations')
          .update({ franco: cleanFranco })
          .eq('id', createdRow.id);
        if (francoErr) throw francoErr;
      }
    }

    revalidatePath('/dashboard/quotations');
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}