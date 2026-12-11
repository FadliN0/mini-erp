'use server';

import { createClient } from '@/lib/supabaseServer';
import { requireUser } from '@/lib/auth-guards';
import { getErrorMessage } from "@/lib/errors";
import { IS_PURCHASING_ENABLED } from "@/lib/feature-flags";
import type { Tables } from "@/lib/database.types";

type ReportResult<T> = { success: boolean; data?: T[]; error?: string };

export type ProductPurchaseInfo = {
  purchase_id: string;
  vendor_name: string;
  unit_price: number;
  qty: number;
  total_price: number;
  purchase_date: string;
};

// Baris hasil query riwayat barang (sales_order_items + relasi inner join + info pembelian vendor)
export type ProductHistoryRow = Pick<
  Tables<"sales_order_items">,
  "id" | "qty" | "unit_price" | "total_price"
> & {
  products: Pick<Tables<"products">, "part_code" | "part_name" | "unit">;
  sales_orders: Pick<
    Tables<"sales_orders">,
    "so_number" | "created_at" | "customer_id"
  > & {
    customers: Pick<Tables<"customers">, "company_name"> | null;
  };
  purchases: ProductPurchaseInfo[];
};

type TransactionsFilter = {
  startDate: string;
  endDate: string;
  customerId: string;
};

function relOne<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

// Tarik laporan transaksi keuangan (Laporan Transaksi / SO)
export async function fetchTransactionsReportAction(
  filter: TransactionsFilter,
): Promise<ReportResult<Tables<"view_finance_reports">>> {
  const supabase = await createClient();
  try {
    await requireUser();
    let query = supabase
      .from('view_finance_reports')
      .select('*')
      .gte('so_date', filter.startDate)
      .lte('so_date', filter.endDate)
      .order('so_date', { ascending: false });

    if (filter.customerId) query = query.eq('customer_id', filter.customerId);

    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: data || [] };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

type ProductHistoryFilter = {
  search: string;
  customerId: string;
};

// Tarik riwayat penjualan barang + informasi pembelian vendor (vendor mana & harga berapa)
export async function fetchProductHistoryAction(
  filter: ProductHistoryFilter,
): Promise<ReportResult<ProductHistoryRow>> {
  const supabase = await createClient();
  try {
    await requireUser();
    let query = supabase.from('sales_order_items').select(`
      id, qty, unit_price, total_price,
      products!inner(part_code, part_name, unit),
      sales_orders!inner(so_number, created_at, customer_id, customers(company_name))
    `);

    if (filter.search.trim()) {
      query = query.or(
        `part_code.ilike.%${filter.search}%,part_name.ilike.%${filter.search}%`,
        { foreignTable: 'products' },
      );
    }
    if (filter.customerId) {
      query = query.eq('sales_orders.customer_id', filter.customerId);
    }

    const { data, error } = await query;
    if (error) throw error;

    const rawRows = data || [];
    const soItemIds = rawRows.map((r) => r.id);

    // Ambil data pembelian terkait per item SO (vendor & harga beli) bila modul pembelian aktif
    const purchasesBySoItem = new Map<string, ProductPurchaseInfo[]>();
    const chunkSize = 200;

    if (IS_PURCHASING_ENABLED) {
    for (let i = 0; i < soItemIds.length; i += chunkSize) {
      const chunk = soItemIds.slice(i, i + chunkSize);
      const { data: purchaseItems, error: purchaseErr } = await supabase
        .from('purchase_items')
        .select(
          'so_item_id, qty, unit_price, total_price, purchases(id, purchase_date, vendors(name))',
        )
        .in('so_item_id', chunk);

      if (purchaseErr) throw purchaseErr;

      for (const pi of purchaseItems ?? []) {
        if (!pi.so_item_id) continue;
        const purchaseRel = relOne(pi.purchases);
        if (!purchaseRel) continue;
        const vendorRel = relOne(purchaseRel.vendors);

        const list = purchasesBySoItem.get(pi.so_item_id) ?? [];
        list.push({
          purchase_id: purchaseRel.id,
          vendor_name: vendorRel?.name ?? '-',
          unit_price: Number(pi.unit_price),
          qty: Number(pi.qty),
          total_price: Number(pi.total_price),
          purchase_date: purchaseRel.purchase_date,
        });
        purchasesBySoItem.set(pi.so_item_id, list);
      }
    }
    }

    const merged: ProductHistoryRow[] = rawRows.map((row) => ({
      ...row,
      purchases: purchasesBySoItem.get(row.id) ?? [],
    }));

    return { success: true, data: merged };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
