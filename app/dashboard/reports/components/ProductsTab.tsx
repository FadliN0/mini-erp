'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { fetchProductHistoryAction } from '../actions';
import { getErrorMessage } from "@/lib/errors";
import type { Tables } from "@/lib/database.types";
import type { ProductHistoryRow } from "../actions";
import { fmtRp } from "@/lib/format";
import { useToast } from "@/components/ui/Alert";
import CustomerAvatar from '@/components/ui/CustomerAvatar';

// --- Utility Functions Khusus Tab Barang ---

const downloadBlob = (headers: string[], rows: (string | number)[][], filename: string) => {
  const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join(
    '\n',
  );
  const blob = new Blob([csvContent], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
};

export default function ProductsTab({
  customersList,
}: {
  customersList: Pick<Tables<"customers">, "id" | "company_name" | "logo_path">[];
}) {
  const logoByCustomerId = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const c of customersList) {
      map.set(c.id, c.logo_path ?? null);
    }
    return map;
  }, [customersList]);
  const toast = useToast();
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductCustomerId, setSelectedProductCustomerId] =
    useState('');
  const [productHistory, setProductHistory] = useState<ProductHistoryRow[]>([]);
  const [productLoading, setProductLoading] = useState(false);
  const [hasSearchedProduct, setHasSearchedProduct] = useState(false);

  const fetchProductHistory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!productSearch.trim() && !selectedProductCustomerId) {
      return toast.warning('Silakan pilih Klien atau ketik nama barang untuk mencari!');
    }

    setProductLoading(true);
    setHasSearchedProduct(true);
    try {
      const res = await fetchProductHistoryAction({
        search: productSearch,
        customerId: selectedProductCustomerId,
      });
      if (!res.success) throw new Error(res.error);

      const sortedData = (res.data || []).sort(
        (a, b) =>
          new Date(b.sales_orders?.created_at || '').getTime() -
          new Date(a.sales_orders?.created_at || '').getTime(),
      );
      setProductHistory(sortedData);
    } catch (error) {
      toast.error(`Gagal menarik riwayat barang: ${getErrorMessage(error)}`);
    } finally {
      setProductLoading(false);
    }
  };

  const exportCSV = () => {
    const headers = [
      'Tanggal',
      'Klien',
      'No. SO',
      'Part Number',
      'Nama Barang',
      'Qty',
      'Satuan',
      'Harga Jual',
      'Total Pendapatan',
      'Vendor Pembelian',
      'Harga Beli',
    ];
    const rows = productHistory.map((item) => {
      const vendorNames =
        item.purchases.length > 0
          ? item.purchases.map((p) => p.vendor_name).join(' / ')
          : '-';
      const buyPrices =
        item.purchases.length > 0
          ? item.purchases
              .map((p) =>
                item.purchases.length > 1
                  ? `${p.unit_price} (${p.qty})`
                  : `${p.unit_price}`,
              )
              .join(' / ')
          : '-';

      return [
        new Date(item.sales_orders?.created_at || '').toLocaleDateString('id-ID'),
        `"${item.sales_orders?.customers?.company_name || '-'}"`,
        item.sales_orders?.so_number ?? '',
        `"${item.products.part_code}"`,
        `"${item.products.part_name}"`,
        item.qty,
        item.products.unit,
        item.unit_price,
        item.total_price,
        `"${vendorNames}"`,
        `"${buyPrices}"`,
      ];
    });
    downloadBlob(headers, rows, `Riwayat_Barang_${productSearch || 'Klien'}.csv`);
  };

  return (
    <div className="space-y-6">
      <div className="bg-emerald-50 p-5 md:p-6 rounded-2xl border border-emerald-100 shadow-sm space-y-4">
        <h2 className="text-lg font-black text-emerald-900">
          Tarik Rincian Barang per Klien
        </h2>
        <form
          onSubmit={fetchProductHistory}
          className="flex flex-col md:flex-row gap-4 items-end"
        >
          <div className="w-full md:w-1/3">
            <label className="text-[10px] font-black text-emerald-600 uppercase tracking-widest block mb-1">
              Filter Klien (Opsional)
            </label>
            <select
              value={selectedProductCustomerId}
              onChange={(e) => setSelectedProductCustomerId(e.target.value)}
              className="input-modern w-full font-bold text-emerald-900 focus:border-emerald-500 bg-white"
            >
              <option value="">-- Semua Klien --</option>
              {customersList.map((cust) => (
                <option key={cust.id} value={cust.id}>
                  {cust.company_name}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full md:w-auto flex-1 relative">
            <label className="text-[10px] font-black text-emerald-600 uppercase tracking-widest block mb-1">
              Cari Barang (Opsional)
            </label>
            <input
              type="text"
              placeholder="Ketik Part Number (PN) atau Nama Barang..."
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              className="input-modern w-full pl-3 text-emerald-900 font-bold focus:border-emerald-500 bg-white"
            />
          </div>
          <button
            type="submit"
            disabled={productLoading}
            className="w-full md:w-auto bg-emerald-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-emerald-700 disabled:bg-emerald-300 shadow-sm h-[48px]"
          >
            {productLoading ? 'Menarik...' : 'Tarik Rincian'}
          </button>
        </form>
      </div>

      {hasSearchedProduct && (
        <div className="card-modern overflow-hidden bg-white rounded-2xl border border-gray-100 shadow-sm">
          <div className="p-4 md:p-5 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50/50">
            <span className="font-black text-slate-800 text-lg">
              {productHistory.length > 0
                ? `${productHistory.length} Riwayat Ditemukan`
                : 'Tidak ada riwayat.'}
            </span>
            {productHistory.length > 0 && (
              <button
                onClick={exportCSV}
                className="bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm"
              >
                📥 Export CSV
              </button>
            )}
          </div>
          {productHistory.length > 0 && (
            <div className="overflow-auto max-h-[65vh] custom-scrollbar">
              <table className="w-full text-left text-sm border-collapse min-w-[960px]">
                <thead className="bg-slate-100 font-black text-slate-600 uppercase text-[10px] tracking-wider sticky top-0 z-20 shadow-inner">
                  <tr>
                    <th className="p-4 border-b">Tanggal</th>
                    <th className="p-4 border-b">Klien</th>
                    <th className="p-4 border-b">No. SO</th>
                    <th className="p-4 border-b">Barang</th>
                    <th className="p-4 border-b text-center">Qty</th>
                    <th className="p-4 border-b text-right">Harga Jual</th>
                    <th className="p-4 border-b text-right">Total Pendapatan</th>
                    <th className="p-4 border-b">Vendor</th>
                    <th className="p-4 border-b text-right">Harga Beli</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productHistory.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-emerald-50/50 transition-colors"
                    >
                      <td className="p-4 font-medium text-slate-600 whitespace-nowrap">
                        {new Date(
                          item.sales_orders?.created_at || '',
                        ).toLocaleDateString('id-ID')}
                      </td>
                      <td className="p-4 font-bold text-slate-900 uppercase">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CustomerAvatar
                            companyName={
                              item.sales_orders?.customers?.company_name || '-'
                            }
                            logoPath={
                              item.sales_orders?.customer_id
                                ? (logoByCustomerId.get(
                                    item.sales_orders.customer_id,
                                  ) ?? null)
                                : null
                            }
                            size="list"
                          />
                          <span className="truncate">
                            {item.sales_orders?.customers?.company_name}
                          </span>
                        </div>
                      </td>
                      <td className="p-4 font-mono font-bold text-blue-600 text-xs whitespace-nowrap">
                        {item.sales_orders?.so_number}
                      </td>
                      <td className="p-4">
                        <div className="font-mono font-black text-slate-800">
                          {item.products?.part_code}
                        </div>
                        <div className="text-xs text-slate-500 font-semibold">
                          {item.products?.part_name}
                        </div>
                      </td>
                      <td className="p-4 text-center font-black text-emerald-600 whitespace-nowrap tabular-nums">
                        {item.qty} {item.products?.unit}
                      </td>
                      <td className="p-4 text-right font-medium text-slate-600 whitespace-nowrap tabular-nums">
                        {fmtRp(item.unit_price)}
                      </td>
                      <td className="p-4 text-right font-black text-slate-900 whitespace-nowrap tabular-nums">
                        {fmtRp(item.total_price)}
                      </td>
                      <td className="p-4">
                        {item.purchases.length === 0 ? (
                          <span className="text-slate-400 text-xs">—</span>
                        ) : (
                          <div className="space-y-1">
                            {item.purchases.map((p, pIdx) => (
                              <div
                                key={`${p.purchase_id}-v-${pIdx}`}
                                className="text-xs leading-snug"
                              >
                                <Link
                                  href={`/dashboard/purchases/${p.purchase_id}`}
                                  className="font-bold text-slate-800 hover:text-blue-600 transition-colors"
                                >
                                  {p.vendor_name}
                                </Link>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-right whitespace-nowrap">
                        {item.purchases.length === 0 ? (
                          <span className="text-slate-400 text-xs">—</span>
                        ) : (
                          <div className="space-y-1">
                            {item.purchases.map((p, pIdx) => (
                              <div
                                key={`${p.purchase_id}-p-${pIdx}`}
                                className="text-xs leading-snug font-bold text-amber-700 tabular-nums"
                              >
                                {fmtRp(p.unit_price)}
                                {item.purchases.length > 1 ||
                                p.qty !== item.qty ? (
                                  <span className="text-slate-400 font-normal ml-1">
                                    ({p.qty} {item.products?.unit})
                                  </span>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
