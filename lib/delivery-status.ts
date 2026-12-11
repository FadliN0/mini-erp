// Definisi tunggal status Partial vs Completed untuk Surat Jalan (Delivery Order).
// Dipakai bersama di daftar DO (delivery-orders/page.tsx) dan detail DO
// (delivery-orders/[id]/page.tsx) agar perhitungannya selalu konsisten:
// menggunakan akumulasi qty_delivered dari SELURUH DO milik Sales Order terkait.

export interface SoQtyItem {
  id: string;
  qty: number | null;
}

export interface DeliveredQtyRow {
  so_item_id: string | null;
  qty_delivered: number | null;
}

export function buildDeliveredQtyMap(
  rows: DeliveredQtyRow[],
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const row of rows) {
    if (!row.so_item_id) continue;
    map[row.so_item_id] =
      (map[row.so_item_id] ?? 0) + Number(row.qty_delivered ?? 0);
  }
  return map;
}

export function isOrderDeliveryPartial(
  soItems: SoQtyItem[],
  deliveredBySoItem: Record<string, number>,
): boolean {
  if (!soItems || soItems.length === 0) return false;
  for (const item of soItems) {
    const delivered = deliveredBySoItem[item.id] ?? 0;
    if (delivered < Number(item.qty ?? 0)) {
      return true;
    }
  }
  return false;
}

export function computeDeliveryOrderStatus(
  soItems: SoQtyItem[],
  allDeliveredForSO: DeliveredQtyRow[],
): 'Partial' | 'Completed' {
  const deliveredMap = buildDeliveredQtyMap(allDeliveredForSO);
  return isOrderDeliveryPartial(soItems, deliveredMap) ? 'Partial' : 'Completed';
}
