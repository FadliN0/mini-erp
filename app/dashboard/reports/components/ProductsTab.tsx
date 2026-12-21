'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, Download, Package, Search } from 'lucide-react';
import { fetchProductHistoryAction, type ProductHistoryRow } from '../actions';
import { getErrorMessage } from '@/lib/errors';
import type { Tables } from '@/lib/database.types';
import { fmtDateID, fmtRp } from '@/lib/format';
import { useToast } from '@/components/ui/Alert';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import EmptyState from '@/components/ui/EmptyState';

function downloadBlob(
  headers: string[],
  rows: (string | number)[][],
  filename: string,
) {
  const csvContent = [
    headers.join(','),
    ...rows.map((e) => e.join(',')),
  ].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ProductsTab({
  customersList,
  sitesList = [],
  defaultStartDate,
  defaultEndDate,
}: {
  customersList: Pick<Tables<'customers'>, 'id' | 'company_name' | 'logo_path'>[];
  sitesList?: Array<{
    id: string;
    customer_id: string;
    code: string;
    name: string;
    is_active: boolean;
  }>;
  defaultStartDate: string;
  defaultEndDate: string;
}) {
  const logoByCustomerId = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const c of customersList) {
      map.set(c.id, c.logo_path ?? null);
    }
    return map;
  }, [customersList]);

  const customerNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customersList) {
      map.set(c.id, c.company_name);
    }
    return map;
  }, [customersList]);

  const toast = useToast();
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductCustomerId, setSelectedProductCustomerId] =
    useState('');
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [productHistory, setProductHistory] = useState<ProductHistoryRow[]>([]);
  const [productLoading, setProductLoading] = useState(false);
  const [hasSearchedProduct, setHasSearchedProduct] = useState(false);

  const visibleSites = useMemo(() => {
    if (!selectedProductCustomerId) return sitesList;
    return sitesList.filter((s) => s.customer_id === selectedProductCustomerId);
  }, [selectedProductCustomerId, sitesList]);

  const fetchProductHistory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (
      !productSearch.trim() &&
      !selectedProductCustomerId &&
      !selectedSiteId &&
      !startDate &&
      !endDate
    ) {
      return toast.warning(
        'Silakan isi rentang tanggal, pilih klien/site, atau ketik Part Code / Nama barang.',
      );
    }

    setProductLoading(true);
    setHasSearchedProduct(true);
    try {
      const res = await fetchProductHistoryAction({
        search: productSearch,
        customerId: selectedProductCustomerId,
        siteId: selectedSiteId || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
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
      'Tanggal SO',
      'Klien',
      'Kode Site',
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
        item.sales_orders?.created_at
          ? fmtDateID(item.sales_orders.created_at)
          : '-',
        `"${item.sales_orders?.customers?.company_name || '-'}"`,
        item.sales_orders?.customer_addresses?.site_code?.trim() || '-',
        item.sales_orders?.is_delivery_only
          ? `${item.sales_orders?.so_number ?? ''} (Tidak Ditagih)`
          : (item.sales_orders?.so_number ?? ''),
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
    downloadBlob(
      headers,
      rows,
      `Pergerakan_Barang_${startDate || 'awal'}_${endDate || 'akhir'}.csv`,
    );
  };

  return (
    <div className="space-y-4">
      {/* Basis Tanggal */}
      <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-blue-900">
        <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
        <span>
          <strong>Basis Tanggal:</strong> Tanggal Pembuatan Sales Order (
          <code className="font-mono">sales_orders.created_at</code>, non-Cancelled) beserta rincian pembelian vendor yang terhubung.
        </span>
      </div>

      {/* Filter Form */}
      <form
        onSubmit={fetchProductHistory}
        className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-end"
      >
        <div>
          <label className="label-modern">Part Code / Nama Part</label>
          <input
            type="text"
            placeholder="Ketik kode atau nama part..."
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            className="input-modern mt-1"
          />
        </div>
        <div>
          <label className="label-modern">Pelanggan</label>
          <select
            value={selectedProductCustomerId}
            onChange={(e) => {
              const cid = e.target.value;
              setSelectedProductCustomerId(cid);
              if (
                selectedSiteId &&
                !sitesList.some((s) => s.id === selectedSiteId && (!cid || s.customer_id === cid))
              ) {
                setSelectedSiteId('');
              }
            }}
            className="input-modern mt-1"
          >
            <option value="">-- Semua Pelanggan --</option>
            {customersList.map((cust) => (
              <option key={cust.id} value={cust.id}>
                {cust.company_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label-modern">Site Customer</label>
          <select
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="input-modern mt-1"
          >
            <option value="">-- Semua Site --</option>
            {visibleSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} - {s.name}
                {!selectedProductCustomerId && customerNameById.get(s.customer_id)
                  ? ` (${customerNameById.get(s.customer_id)})`
                  : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label-modern">Dari Tanggal SO</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="input-modern mt-1"
          />
        </div>
        <div>
          <label className="label-modern">Sampai Tanggal SO</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input-modern mt-1"
          />
        </div>
        <button
          type="submit"
          disabled={productLoading}
          className="btn-primary text-xs h-[42px]"
        >
          <Search className="w-3.5 h-3.5" />
          {productLoading ? 'Mencari...' : 'Tampilkan Pergerakan'}
        </button>
      </form>

      {hasSearchedProduct && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-bold text-slate-800 tabular-nums">
              {productHistory.length} baris pergerakan barang ditemukan
            </span>
            {productHistory.length > 0 && (
              <button
                type="button"
                onClick={exportCSV}
                className="btn-secondary text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
          </div>

          {productHistory.length === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={<Package className="w-5 h-5" />}
                title="Tidak ada pergerakan barang"
                description="Coba ubah rentang tanggal, part code, atau filter pelanggan."
              />
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel pergerakan barang"
              className="overflow-auto max-h-[65vh] custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            >
              <table className="erp-table min-w-[980px] text-xs">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th>Tanggal SO</th>
                    <th>Pelanggan</th>
                    <th>Site</th>
                    <th>No. SO</th>
                    <th>Barang</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Harga Jual</th>
                    <th className="text-right">Total Jual</th>
                    <th>Vendor</th>
                    <th className="text-right">Harga Beli</th>
                  </tr>
                </thead>
                <tbody>
                  {productHistory.map((item) => (
                    <tr key={item.id}>
                      <td className="text-slate-600 whitespace-nowrap tabular-nums">
                        {item.sales_orders?.created_at
                          ? fmtDateID(item.sales_orders.created_at)
                          : '-'}
                      </td>
                      <td>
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
                          <span className="font-semibold text-slate-800 truncate max-w-[200px]">
                            {item.sales_orders?.customers?.company_name || '-'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        {item.sales_orders?.customer_addresses?.site_code?.trim() ? (
                          <span
                            title={
                              item.sales_orders.customer_addresses.site_name?.trim() ||
                              item.sales_orders.customer_addresses.complete_address
                            }
                            className="inline-block font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded"
                          >
                            {item.sales_orders.customer_addresses.site_code.trim()}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                      <td className="font-mono font-semibold text-blue-700 whitespace-nowrap">
                        <Link
                          href={`/dashboard/sales-orders/${item.sales_orders?.id}`}
                          className="hover:underline block"
                        >
                          {item.sales_orders?.so_number}
                        </Link>
                        {item.sales_orders?.is_delivery_only && (
                          <span className="inline-block font-sans text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.2 rounded mt-0.5">
                            Tidak Ditagih
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="font-mono font-semibold text-slate-800">
                          {item.products?.part_code}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.products?.part_name}
                        </div>
                      </td>
                      <td className="text-right font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                        {item.qty} {item.products?.unit}
                      </td>
                      <td className="text-right text-slate-700 whitespace-nowrap tabular-nums">
                        {fmtRp(item.unit_price)}
                      </td>
                      <td className="text-right font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {item.sales_orders?.is_delivery_only
                          ? fmtRp(0)
                          : fmtRp(item.total_price)}
                      </td>
                      <td>
                        {item.purchases.length === 0 ? (
                          <span className="text-slate-600">-</span>
                        ) : (
                          <div className="space-y-0.5">
                            {item.purchases.map((p, pIdx) => (
                              <div key={`${p.purchase_id}-v-${pIdx}`}>
                                <Link
                                  href={`/dashboard/purchases/${p.purchase_id}`}
                                  className="font-semibold text-slate-800 hover:text-blue-600"
                                >
                                  {p.vendor_name}
                                </Link>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {item.purchases.length === 0 ? (
                          <span className="text-slate-600">-</span>
                        ) : (
                          <div className="space-y-0.5">
                            {item.purchases.map((p, pIdx) => (
                              <div
                                key={`${p.purchase_id}-p-${pIdx}`}
                                className="font-semibold text-amber-700"
                              >
                                {fmtRp(p.unit_price)}
                                {item.purchases.length > 1 ||
                                p.qty !== item.qty ? (
                                  <span className="text-slate-600 font-normal ml-1">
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
