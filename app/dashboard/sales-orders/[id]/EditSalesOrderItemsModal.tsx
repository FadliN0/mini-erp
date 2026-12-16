'use client';

import { useEffect, useMemo, useState } from 'react';
import Modal from '@/components/ui/Modal';
import CurrencyInput from '@/components/ui/CurrencyInput';
import { fmtRp } from '@/lib/format';
import { getErrorMessage } from '@/lib/errors';
import { useToast } from '@/components/ui/Alert';
import {
  updateSalesOrderItemsSuperAdminAction,
  type SuperAdminSoItemInput,
} from './actions';
import type { SalesOrderItemWithProduct } from './SalesOrderDetailClient';

export type SoProductOption = {
  id: string;
  part_code: string;
  part_name: string;
  unit: string;
  price: number;
  remark: string | null;
  subcodes?: string[];
};

type DraftRow = {
  key: string;
  id?: string;
  product_id: string;
  sub_code: string;
  part_code: string;
  part_name: string;
  unit: string;
  qty: string;
  unit_price: string;
  discount: string;
};

function computeLineTotal(qtyStr: string, priceStr: string, discStr: string): number {
  const qty = Number(qtyStr);
  const price = Number(priceStr);
  const disc = Number(discStr || 0);
  if (!Number.isFinite(qty) || !Number.isFinite(price) || qty <= 0 || price < 0) {
    return 0;
  }
  const safeDisc = Number.isFinite(disc) ? Math.min(100, Math.max(0, disc)) : 0;
  return Math.max(0, Math.round(qty * price * (1 - safeDisc / 100)));
}

export default function EditSalesOrderItemsModal({
  isOpen,
  onClose,
  soId,
  soNumber,
  initialItems,
  initialGrandTotal,
  hasDO = false,
  hasInvoice,
  isDeliveryOnly = false,
  products,
  deliveredQtyByItem,
  invoicedItemIds,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  soId: string;
  soNumber: string;
  initialItems: SalesOrderItemWithProduct[];
  initialGrandTotal: number;
  hasDO?: boolean;
  hasInvoice: boolean;
  isDeliveryOnly?: boolean;
  products: SoProductOption[];
  deliveredQtyByItem: Record<string, number>;
  invoicedItemIds: string[];
  onSaved: (result: { grand_total: number; status: string }) => void;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [saving, setSaving] = useState(false);

  // Picker produk aktif untuk baris tertentu
  const [pickingRowKey, setPickingRowKey] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');

  const invoicedSet = useMemo(() => new Set(invoicedItemIds), [invoicedItemIds]);
  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const isAllLocked = hasInvoice || (isDeliveryOnly && hasDO);
  const allLockReason = hasInvoice
    ? 'Seluruh item terkunci karena Invoice aktif sudah diterbitkan.'
    : isDeliveryOnly && hasDO
      ? 'Seluruh item SO Delivery-Only terkunci karena Surat Jalan (DO) sudah diterbitkan.'
      : null;

  useEffect(() => {
    if (!isOpen) return;
    setRows(
      initialItems.map((it) => ({
        key: it.id,
        id: it.id,
        product_id: it.product_id,
        sub_code: it.sub_code ?? '',
        part_code: it.part_code || it.products?.part_code || '',
        part_name: it.part_name || it.products?.part_name || '',
        unit: it.unit || it.products?.unit || 'PCS',
        qty: String(it.qty ?? 1),
        unit_price: String(it.unit_price ?? 0),
        discount: String(it.discount ?? 0),
      })),
    );
    setPickingRowKey(null);
    setProductSearch('');
  }, [isOpen, initialItems]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products
      .filter(
        (p) =>
          p.part_code.toLowerCase().includes(q) ||
          p.part_name.toLowerCase().includes(q) ||
          (p.remark ?? '').toLowerCase().includes(q) ||
          (p.subcodes ?? []).some((sc) => sc.toLowerCase().includes(q)),
      )
      .slice(0, 30);
  }, [products, productSearch]);

  const newGrandTotal = useMemo(
    () =>
      isDeliveryOnly
        ? 0
        : rows.reduce(
            (sum, r) => sum + computeLineTotal(r.qty, r.unit_price, r.discount),
            0,
          ),
    [rows, isDeliveryOnly],
  );

  const handleAddRow = () => {
    if (isAllLocked) return;
    const newKey = `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRows((prev) => [
      ...prev,
      {
        key: newKey,
        product_id: '',
        sub_code: '',
        part_code: '',
        part_name: '',
        unit: 'PCS',
        qty: '1',
        unit_price: '0',
        discount: '0',
      },
    ]);
    setPickingRowKey(newKey);
    setProductSearch('');
  };

  const handleSelectProduct = (rowKey: string, prod: SoProductOption) => {
    setRows((prev) =>
      prev.map((r) =>
        r.key === rowKey
          ? {
              ...r,
              product_id: prod.id,
              sub_code: '',
              part_code: prod.part_code,
              part_name: prod.part_name,
              unit: prod.unit,
              unit_price: String(prod.price ?? 0),
            }
          : r,
      ),
    );
    setPickingRowKey(null);
    setProductSearch('');
  };

  const handleUpdateField = (
    rowKey: string,
    field: 'qty' | 'unit_price' | 'discount' | 'sub_code',
    val: string,
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.key === rowKey ? { ...r, [field]: val } : r)),
    );
  };

  const handleRemoveRow = (row: DraftRow) => {
    if (isAllLocked) return;
    const delivered = row.id ? (deliveredQtyByItem[row.id] ?? 0) : 0;
    const isInvoiced = row.id ? invoicedSet.has(row.id) : false;
    if (delivered > 0 || isInvoiced) return;
    setRows((prev) => prev.filter((r) => r.key !== row.key));
    if (pickingRowKey === row.key) setPickingRowKey(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAllLocked) {
      toast.error(allLockReason || 'Item terkunci.', 'Tidak Diizinkan');
      return;
    }
    if (rows.length === 0) {
      toast.error('Minimal harus ada 1 item pada Sales Order.', 'Validasi');
      return;
    }

    const payload: SuperAdminSoItemInput[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.product_id) {
        toast.error(`Baris #${i + 1}: pilih produk terlebih dahulu.`, 'Validasi');
        return;
      }
      const qty = Number(r.qty);
      const price = Number(r.unit_price);
      const disc = Number(r.discount || 0);
      const delivered = r.id ? (deliveredQtyByItem[r.id] ?? 0) : 0;

      if (!Number.isFinite(qty) || qty <= 0) {
        toast.error(`Baris #${i + 1}: qty harus lebih dari 0.`, 'Validasi');
        return;
      }
      if (qty < delivered) {
        toast.error(
          `Baris #${i + 1} (${r.part_code}): qty tidak boleh kurang dari yang sudah terkirim (${delivered}).`,
          'Validasi',
        );
        return;
      }
      if (!Number.isFinite(price) || price < 0) {
        toast.error(`Baris #${i + 1}: harga satuan tidak valid.`, 'Validasi');
        return;
      }
      if (!Number.isFinite(disc) || disc < 0 || disc > 100) {
        toast.error(`Baris #${i + 1}: diskon harus 0–100%.`, 'Validasi');
        return;
      }

      payload.push({
        id: r.id,
        product_id: r.product_id,
        sub_code: r.sub_code.trim() || null,
        qty,
        unit_price: price,
        discount: disc,
      });
    }

    setSaving(true);
    try {
      const res = await updateSalesOrderItemsSuperAdminAction(soId, payload);
      if (!res.success) throw new Error(res.error);
      toast.success(
        `Item Sales Order ${soNumber} berhasil diperbarui.`,
        'Item SO Disimpan',
      );
      onSaved({ grand_total: res.grand_total, status: res.status });
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan Item SO');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={`Edit Item Sales Order — ${soNumber} (Superadmin)`}
      maxWidthClass="md:max-w-5xl"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 tabular-nums">
            Total Lama:{' '}
            <strong className="text-slate-800">{fmtRp(initialGrandTotal)}</strong>
            {' · '}
            Total Baru:{' '}
            <strong className="text-purple-700 text-sm">
              {fmtRp(newGrandTotal)}
            </strong>
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              form="saEditSoItemsForm"
              disabled={saving || rows.length === 0 || isAllLocked}
              className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:opacity-50 transition-colors"
            >
              {saving ? 'Menyimpan...' : 'Simpan Perubahan Item'}
            </button>
          </div>
        </div>
      }
    >
      <form id="saEditSoItemsForm" onSubmit={handleSubmit} className="space-y-4">
        <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-900 leading-relaxed space-y-1">
          <p>
            <strong>Mode Koreksi Superadmin:</strong>{' '}
            {isAllLocked
              ? allLockReason
              : hasDO
                ? 'SO ini sudah memiliki Surat Jalan (DO). Item yang sudah terkirim dikunci produk, subcode, harga, dan diskonnya (qty minimal sesuai qty terkirim). Item yang belum terkirim tetap dapat diubah atau dihapus.'
                : 'Anda dapat mengganti produk, memilih subcode, mengubah qty/harga/diskon, menambah item baru, atau menghapus item. Grand total & status pengiriman SO akan disesuaikan otomatis.'}
          </p>
          {isDeliveryOnly && !isAllLocked && (
            <p className="text-slate-700 font-semibold">
              SO Delivery-Only: subtotal tiap baris dan grand total dipaksa Rp 0
              oleh sistem; harga satuan tetap tersimpan sebagai referensi.
            </p>
          )}
        </div>

        {/* DAFTAR BARIS ITEM */}
        <div className="space-y-2.5">
          {rows.map((row, index) => {
            const delivered = row.id ? (deliveredQtyByItem[row.id] ?? 0) : 0;
            const isInvoiced = row.id ? invoicedSet.has(row.id) : false;
            const isRowLocked = isAllLocked || (hasDO && delivered > 0);
            const cannotDelete = isAllLocked || delivered > 0 || isInvoiced;
            const lineTotal = isDeliveryOnly
              ? 0
              : computeLineTotal(row.qty, row.unit_price, row.discount);
            const isPicking = !isRowLocked && pickingRowKey === row.key;
            const prodSubcodes = productMap.get(row.product_id)?.subcodes ?? [];
            const subcodeOptions =
              row.sub_code && !prodSubcodes.includes(row.sub_code)
                ? [row.sub_code, ...prodSubcodes]
                : prodSubcodes;

            return (
              <div
                key={row.key}
                className={`border rounded-xl p-3.5 space-y-3 shadow-sm ${
                  isRowLocked
                    ? 'bg-slate-50/80 border-slate-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                  {/* Nomor + Info Produk */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-black text-slate-400">
                          #{index + 1}
                        </span>
                        {row.product_id ? (
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                            {row.part_code}
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-rose-600">
                            Belum memilih produk
                          </span>
                        )}
                        {delivered > 0 && (
                          <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded">
                            Terkirim: {delivered}
                          </span>
                        )}
                        {isRowLocked && !isAllLocked && (
                          <span className="text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded">
                            Produk &amp; harga terkunci (sudah masuk DO)
                          </span>
                        )}
                        {isInvoiced && (
                          <span className="text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded">
                            Di Invoice
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isRowLocked}
                          title={
                            isRowLocked
                              ? 'Produk terkunci karena sudah masuk DO atau Invoice'
                              : 'Pilih atau ganti produk'
                          }
                          onClick={() => {
                            if (isRowLocked) return;
                            if (isPicking) {
                              setPickingRowKey(null);
                            } else {
                              setPickingRowKey(row.key);
                              setProductSearch('');
                            }
                          }}
                          className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-purple-50 text-slate-700 hover:text-purple-700 disabled:opacity-45 disabled:hover:bg-slate-100 disabled:hover:text-slate-700 disabled:cursor-not-allowed transition-colors"
                        >
                          {isPicking
                            ? 'Tutup Pilihan'
                            : row.product_id
                              ? 'Ganti Produk'
                              : 'Pilih Produk'}
                        </button>
                        <button
                          type="button"
                          disabled={cannotDelete}
                          onClick={() => handleRemoveRow(row)}
                          title={
                            cannotDelete
                              ? 'Tidak bisa dihapus karena sudah masuk DO atau Invoice'
                              : 'Hapus baris ini'
                          }
                          className="text-xs font-bold px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>

                    {row.part_name && (
                      <div className="text-xs font-semibold text-slate-700">
                        {row.part_name}{' '}
                        <span className="text-slate-400">({row.unit})</span>
                      </div>
                    )}

                    {/* Dropdown Subcode (bila produk punya subcode atau item lama punya subcode) */}
                    {row.product_id && subcodeOptions.length > 0 && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <label className="text-[10px] font-bold uppercase text-slate-400 shrink-0">
                          Subcode:
                        </label>
                        <select
                          disabled={isRowLocked}
                          value={row.sub_code}
                          onChange={(e) =>
                            handleUpdateField(row.key, 'sub_code', e.target.value)
                          }
                          className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 disabled:opacity-60 disabled:cursor-not-allowed outline-none focus:border-purple-500"
                        >
                          <option value="">— Tanpa subcode —</option>
                          {subcodeOptions.map((sc) => (
                            <option key={sc} value={sc}>
                              {sc}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* INLINE SEARCHABLE PRODUCT PICKER */}
                    {isPicking && (
                      <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-purple-200 space-y-2">
                        <input
                          type="text"
                          autoFocus
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Ketik part code atau nama part untuk mencari..."
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium outline-none focus:border-purple-500"
                        />
                        <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 bg-white rounded-lg border border-slate-200">
                          {filteredProducts.length === 0 ? (
                            <div className="p-3 text-center text-xs text-slate-400">
                              Produk tidak ditemukan.
                            </div>
                          ) : (
                            filteredProducts.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleSelectProduct(row.key, p)}
                                className={`w-full text-left px-3 py-2 text-xs hover:bg-purple-50 flex items-center justify-between gap-2 transition-colors ${
                                  p.id === row.product_id ? 'bg-purple-50/70' : ''
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-mono font-bold text-blue-700 mr-2">
                                    {p.part_code}
                                  </span>
                                  <span className="font-semibold text-slate-800">
                                    {p.part_name}
                                  </span>
                                  {p.remark && (
                                    <span className="text-slate-400 ml-1">
                                      ({p.remark})
                                    </span>
                                  )}
                                </div>
                                <span className="font-bold text-slate-600 tabular-nums shrink-0">
                                  {fmtRp(p.price)}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Input Qty, Harga Satuan, Diskon %, Subtotal */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 lg:w-[440px] shrink-0">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                        Qty {delivered > 0 ? `(min ${delivered})` : ''}
                      </label>
                      <input
                        type="number"
                        min={delivered > 0 ? delivered : 1}
                        step="any"
                        required
                        disabled={isAllLocked}
                        value={row.qty}
                        onChange={(e) =>
                          handleUpdateField(row.key, 'qty', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 focus:bg-white focus:border-purple-500 text-xs font-bold text-slate-800 tabular-nums outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                        Harga (Rp)
                      </label>
                      <CurrencyInput
                        showZero
                        required
                        disabled={isRowLocked}
                        value={row.unit_price}
                        onValueChange={(_num, digits) =>
                          handleUpdateField(row.key, 'unit_price', digits)
                        }
                        prefixClassName="left-2 text-[10px] font-bold text-slate-400"
                        className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 focus:bg-white focus:border-purple-500 text-xs font-bold text-slate-800 text-right outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                        Diskon (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        disabled={isRowLocked}
                        value={row.discount}
                        onChange={(e) =>
                          handleUpdateField(row.key, 'discount', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 focus:bg-white focus:border-purple-500 text-xs font-bold text-slate-800 tabular-nums outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                        Subtotal
                      </span>
                      <div className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-xs font-black text-slate-800 text-right tabular-nums truncate">
                        {fmtRp(lineTotal)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {!isAllLocked && (
          <button
            type="button"
            onClick={handleAddRow}
            className="w-full py-2.5 rounded-xl border-2 border-dashed border-purple-200 hover:border-purple-400 hover:bg-purple-50/50 text-purple-700 font-bold text-xs sm:text-sm transition-colors"
          >
            + Tambah Baris Item Baru
          </button>
        )}
      </form>
    </Modal>
  );
}
