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
    .eq('customer_id', customerId)
    .eq('is_active', true)
    .order('site_code', { ascending: true, nullsFirst: false })
    .order('is_default', { ascending: false });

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

    // Penegakan server: pelanggan wajib aktif (pola sama seperti vendor)
    const { data: customerRow, error: custErr } = await supabase
      .from('customers')
      .select('id, company_name, is_active')
      .eq('id', payload.customerId)
      .single();
    if (custErr || !customerRow) {
      return { success: false, error: 'Pelanggan tidak ditemukan.' };
    }
    if (!customerRow.is_active) {
      return {
        success: false,
        error: `Pelanggan "${customerRow.company_name}" sedang nonaktif dan tidak dapat dipakai untuk Quotation baru.`,
      };
    }

    // Penegakan server: alamat harus aktif milik customer ini, dan wajib punya site_code bila customer memiliki site aktif berkode
    const { data: activeAddresses, error: addrErr } = await supabase
      .from('customer_addresses')
      .select('id, site_code, is_active')
      .eq('customer_id', payload.customerId)
      .eq('is_active', true);
    if (addrErr) throw addrErr;
    const pickedAddress = (activeAddresses ?? []).find(
      (a) => a.id === payload.addressId,
    );
    if (!pickedAddress) {
      return {
        success: false,
        error:
          'Alamat / Site yang dipilih tidak valid, tidak aktif, atau bukan milik pelanggan ini.',
      };
    }
    const hasCodedSites = (activeAddresses ?? []).some((a) =>
      Boolean(a.site_code?.trim()),
    );
    if (hasCodedSites && !pickedAddress.site_code?.trim()) {
      return {
        success: false,
        error:
          'Pelanggan ini memiliki Kode Site aktif. Pilih alamat pengiriman yang memiliki Kode Site.',
      };
    }

    // Penegakan server: seluruh produk pada item wajib aktif
    const productIds = Array.from(
      new Set(
        (payload.items ?? [])
          .map((it) => it.product_id)
          .filter((v): v is string => Boolean(v)),
      ),
    );
    if (productIds.length > 0) {
      const { data: prodRows, error: prodErr } = await supabase
        .from('products')
        .select('id, part_code, is_active')
        .in('id', productIds);
      if (prodErr) throw prodErr;
      const inactiveProd = (prodRows ?? []).find((p) => !p.is_active);
      if (inactiveProd) {
        return {
          success: false,
          error: `Produk "${inactiveProd.part_code}" sedang nonaktif dan tidak dapat dipakai untuk Quotation baru.`,
        };
      }
    }

    // Validasi sub_code terhadap master product_subcodes (tidak boleh ketik bebas)
    const itemsWithSubcode = (payload.items ?? []).filter((it) =>
      Boolean(it.sub_code?.trim()),
    );
    if (itemsWithSubcode.length > 0 && productIds.length > 0) {
      const { data: validSubcodes, error: scErr } = await supabase
        .from('product_subcodes')
        .select('product_id, sub_code')
        .in('product_id', productIds);
      if (scErr) throw scErr;
      const validSet = new Set(
        (validSubcodes ?? []).map((s) => `${s.product_id}::${s.sub_code}`),
      );
      for (const it of itemsWithSubcode) {
        const cleanSc = it.sub_code!.trim();
        if (!validSet.has(`${it.product_id}::${cleanSc}`)) {
          return {
            success: false,
            error: `Subcode "${cleanSc}" belum terdaftar di Master Produk untuk item tersebut.`,
          };
        }
      }
    }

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
    const needsPostUpdate =
      cleanFranco !== null || itemsWithSubcode.length > 0;

    if (needsPostUpdate) {
      const rpcObj =
        data && typeof data === 'object' && !Array.isArray(data)
          ? (data as Record<string, unknown>)
          : null;
      let quotationId =
        typeof rpcObj?.quotation_id === 'string'
          ? rpcObj.quotation_id
          : typeof rpcObj?.id === 'string'
            ? rpcObj.id
            : typeof data === 'string'
              ? data
              : null;

      if (!quotationId) {
        const { data: createdRow, error: findErr } = await supabase
          .from('quotations')
          .select('id')
          .eq('quotation_number', payload.quotationNumber)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        if (findErr) throw findErr;
        quotationId = createdRow.id;
      }

      if (cleanFranco !== null) {
        const { error: hdrErr } = await supabase
          .from('quotations')
          .update({ franco: cleanFranco })
          .eq('id', quotationId);
        if (hdrErr) throw hdrErr;
      }

      // Simpan snapshot sub_code per item (signature RPC create_quotation_transaction tetap utuh)
      if (itemsWithSubcode.length > 0) {
        const { data: createdItems, error: ciErr } = await supabase
          .from('quotation_items')
          .select('id, product_id, qty, unit_price, sub_code')
          .eq('quotation_id', quotationId);
        if (ciErr) throw ciErr;

        const remaining = [...(createdItems ?? [])];
        for (const reqItem of payload.items ?? []) {
          const cleanSc = reqItem.sub_code?.trim() || null;
          const matchIdx = remaining.findIndex(
            (ci) =>
              ci.product_id === reqItem.product_id &&
              Number(ci.qty) === Number(reqItem.qty) &&
              Number(ci.unit_price) === Number(reqItem.unit_price),
          );
          const fallbackIdx =
            matchIdx >= 0
              ? matchIdx
              : remaining.findIndex((ci) => ci.product_id === reqItem.product_id);
          if (fallbackIdx < 0) continue;

          const [matched] = remaining.splice(fallbackIdx, 1);
          if (cleanSc && matched.sub_code !== cleanSc) {
            const { error: scUpdErr } = await supabase
              .from('quotation_items')
              .update({ sub_code: cleanSc })
              .eq('id', matched.id);
            if (scUpdErr) throw scUpdErr;
          }
        }
      }
    }

    revalidatePath('/dashboard/quotations');
    return { success: true };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}