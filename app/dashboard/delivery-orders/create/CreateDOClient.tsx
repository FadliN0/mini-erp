'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Calendar, CheckCircle2, Info, Loader2, MapPin, User } from 'lucide-react';
import { createDeliveryOrderAction } from './actions';
import { useToast } from '@/components/ui/Alert';
import PageHeader from '@/components/ui/PageHeader';
import { getErrorMessage } from '@/lib/errors';
import { todayJakartaISO } from '@/lib/invoice-terms';
import type { Tables } from '@/lib/database.types';

type CreateDOItem = {
  so_item_id: string;
  product_id: string;
  ordered_qty: number;
  delivered_qty: number;
  remaining_qty: number;
  part_code: string;
  part_name: string;
  unit: string;
  qty_to_deliver: number;
};

export default function CreateDOClient({
  soId,
  salesOrder,
  availableAddresses,
  initialItems,
  preselectedAddressId,
}: {
  soId: string;
  salesOrder:
    | (Tables<'sales_orders'> & {
        customers: Pick<Tables<'customers'>, 'company_name'> | null;
      })
    | null;
  availableAddresses: Tables<'customer_addresses'>[];
  initialItems: CreateDOItem[];
  preselectedAddressId: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState<string>(() =>
    todayJakartaISO(),
  );
  const [itemsToDeliver, setItemsToDeliver] =
    useState<CreateDOItem[]>(initialItems);
  const [selectedAddressId, setSelectedAddressId] =
    useState<string>(preselectedAddressId);

  const handleQtyChange = (index: number, val: number) => {
    const newItems = [...itemsToDeliver];
    const maxQty = newItems[index].remaining_qty;
    let cleanVal = val;
    if (cleanVal > maxQty) cleanVal = maxQty;
    if (cleanVal < 0) cleanVal = 0;
    newItems[index].qty_to_deliver = cleanVal;
    setItemsToDeliver(newItems);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!deliveryDate || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) {
      toast.error('Tanggal pengiriman wajib diisi!', 'Error');
      return;
    }

    if (!selectedAddressId) {
      toast.error('Pilih alamat pengiriman terlebih dahulu!', 'Error');
      return;
    }

    const finalItems = itemsToDeliver.filter((item) => item.qty_to_deliver > 0);
    if (finalItems.length === 0) {
      toast.error('Isi minimal 1 barang yang dikirim sekarang!', 'Error');
      return;
    }

    setIsSaving(true);
    try {
      const itemsPayload = finalItems.map((i) => ({
        so_item_id: i.so_item_id,
        qty_delivered: i.qty_to_deliver,
      }));

      const res = await createDeliveryOrderAction(
        soId,
        selectedAddressId,
        itemsPayload,
        deliveryDate,
      );
      router.push(`/dashboard/delivery-orders/${res.do_id}`);
    } catch (error) {
      toast.error(`Gagal menyimpan: ${getErrorMessage(error)}`, 'Error');
    } finally {
      setIsSaving(false);
    }
  };

  const selectedAddress = availableAddresses.find(
    (a) => a.id === selectedAddressId,
  );

  return (
    <div className="max-w-[1200px] mx-auto space-y-5 pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Delivery Order (DO)', href: '/dashboard/delivery-orders' },
          { label: 'Buat Surat Jalan' },
        ]}
        title="Proses Surat Jalan (DO)"
        subtitle={`${salesOrder?.so_number || '-'} · ${salesOrder?.customers?.company_name || '-'}`}
        actions={
          <Link
            href={`/dashboard/sales-orders/${soId}`}
            className="btn-secondary text-xs"
          >
            Batal &amp; Kembali
          </Link>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* ── SECTION 1: TANGGAL PENGIRIMAN & ALAMAT ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-4 border-b border-slate-100">
            <div>
              <label
                htmlFor="do-delivery-date"
                className="label-modern flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Tanggal Pengiriman *
              </label>
              <input
                id="do-delivery-date"
                type="date"
                required
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="input-modern mt-1.5 font-semibold"
              />
              <p className="text-[11px] text-slate-600 mt-1">
                Default hari ini; dapat disesuaikan dengan tanggal kirim aktual.
              </p>
            </div>
          </div>

          <div>
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              1. Alamat Pengiriman (Ship To)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih lokasi tujuan pengiriman barang untuk DO ini.
            </p>
          </div>

          {availableAddresses.length === 0 ? (
            <div className="text-center py-6 text-slate-600 text-sm border-2 border-dashed rounded-xl">
              Tidak ada alamat terdaftar untuk pelanggan ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {availableAddresses.map((addr) => {
                const isSelected = selectedAddressId === addr.id;
                return (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => setSelectedAddressId(addr.id)}
                    className={`relative text-left p-4 rounded-xl border transition-colors focus:outline-none ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 mb-2 pr-6">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase bg-slate-100 text-slate-700 border border-slate-200">
                        {addr.address_type}
                      </span>
                      {addr.is_default && (
                        <span className="text-[10px] font-semibold bg-blue-600 text-white px-2 py-0.5 rounded-md uppercase">
                          Utama
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-medium text-slate-700 leading-relaxed mb-2.5">
                      {addr.complete_address}
                    </p>

                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                      <User className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      <span>{addr.pic_name}</span>
                      {addr.pic_phone && (
                        <span className="text-slate-600 font-normal">
                          · {addr.pic_phone}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {selectedAddress && (
            <div className="flex items-start gap-2.5 bg-slate-50 border border-slate-200 p-3.5 rounded-lg">
              <MapPin className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px] block">
                  Dikirim Ke
                </span>
                <p className="font-semibold text-slate-800 mt-0.5">
                  {selectedAddress.complete_address}
                </p>
                <p className="text-slate-500 mt-0.5">
                  PIC: {selectedAddress.pic_name}{' '}
                  {selectedAddress.pic_phone
                    ? `(${selectedAddress.pic_phone})`
                    : ''}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ── INFO BOX ── */}
        <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl flex gap-2.5 text-amber-900 text-xs">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-bold uppercase tracking-wider mb-0.5">
              2. Mode Pengiriman Parsial
            </p>
            <p>
              Masukkan jumlah barang yang akan dikirim pada kolom{' '}
              <strong>Kirim Sekarang</strong>. Sistem akan mencatat sisanya
              sebagai backorder jika tidak dikirim penuh.
            </p>
          </div>
        </div>

        {/* ── TABEL / KARTU BARANG ── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Tampilan Kartu Mobile (< md) */}
          <div className="md:hidden divide-y divide-slate-200">
            {itemsToDeliver.map((item, index) => (
              <div key={item.so_item_id} className="p-4 space-y-3">
                <div>
                  <div className="font-mono text-xs font-bold text-slate-900">
                    {item.part_code}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {item.part_name}
                  </div>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-xs tabular-nums bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                  <div>
                    <dt className="text-[11px] text-slate-600">Pesanan</dt>
                    <dd className="font-semibold text-slate-800">
                      {item.ordered_qty} {item.unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-600">Terkirim</dt>
                    <dd className="font-semibold text-emerald-700">
                      {item.delivered_qty} {item.unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-slate-600">Sisa (BO)</dt>
                    <dd className="font-bold text-rose-700">
                      {item.remaining_qty} {item.unit}
                    </dd>
                  </div>
                </dl>
                <div>
                  <label className="block text-xs font-semibold text-blue-700 mb-1">
                    Kirim Sekarang ({item.unit})
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={item.remaining_qty}
                    value={item.qty_to_deliver}
                    onChange={(e) =>
                      handleQtyChange(index, parseInt(e.target.value, 10) || 0)
                    }
                    className="input-modern min-h-[44px] text-center font-bold text-blue-700"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Tampilan Tabel Desktop (>= md) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Daftar barang surat jalan"
            className="hidden md:block overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="erp-table min-w-[760px]">
              <thead>
                <tr>
                  <th>Part Info</th>
                  <th className="text-center">Qty Pesanan</th>
                  <th className="text-center">Terkirim</th>
                  <th className="text-center text-rose-700">Sisa (BO)</th>
                  <th className="text-center w-44 text-blue-700">
                    Kirim Sekarang
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {itemsToDeliver.map((item, index) => (
                  <tr key={item.so_item_id}>
                    <td>
                      <div className="font-mono text-xs font-bold text-slate-900">
                        {item.part_code}
                      </div>
                      <div className="text-xs text-slate-600">
                        {item.part_name}
                      </div>
                    </td>
                    <td className="text-center font-semibold text-slate-700">
                      {item.ordered_qty}
                    </td>
                    <td className="text-center font-semibold text-emerald-700">
                      {item.delivered_qty}
                    </td>
                    <td className="text-center font-bold text-rose-700">
                      {item.remaining_qty}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max={item.remaining_qty}
                          value={item.qty_to_deliver}
                          onChange={(e) =>
                            handleQtyChange(
                              index,
                              parseInt(e.target.value, 10) || 0,
                            )
                          }
                          className="input-modern py-1.5 text-center font-bold text-blue-700"
                        />
                        <span className="text-xs font-semibold text-slate-600 uppercase shrink-0">
                          {item.unit}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── FOOTER ACTION ── */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving || !selectedAddressId}
            className="btn-primary px-6 py-2.5"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Terbitkan Surat Jalan
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
