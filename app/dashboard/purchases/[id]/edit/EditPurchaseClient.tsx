'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertBanner, useToast } from '@/components/ui/Alert';
import CurrencyInput from '@/components/ui/CurrencyInput';
import { fmtRp } from '@/lib/format';
import { getErrorMessage } from '@/lib/errors';
import { updatePurchaseSuperAdminAction } from '../../actions';

type VendorOption = {
  id: string;
  name: string;
  is_active: boolean;
  payment_terms: string | null;
};

type ProductOption = {
  id: string;
  part_code: string;
  part_name: string;
  unit: string;
  remark: string | null;
};

type InitialItem = {
  id: string;
  product_id: string;
  so_item_id: string | null;
  part_code: string;
  part_name: string;
  unit: string;
  remark: string | null;
  qty: number;
  unit_price: number;
};

type DraftRow = {
  key: string;
  id?: string;
  product_id: string;
  so_item_id: string | null;
  part_code: string;
  part_name: string;
  unit: string;
  remark: string | null;
  qty: string;
  unit_price: string;
};

export default function EditPurchaseClient({
  purchase,
  initialItems,
  vendors,
  products,
}: {
  purchase: {
    id: string;
    vendor_id: string;
    so_id: string | null;
    so_number: string | null;
    customer_name: string | null;
    purchase_date: string;
    vendor_invoice_no: string;
    notes: string;
    ppn_rate: number;
    grand_total: number;
  };
  initialItems: InitialItem[];
  vendors: VendorOption[];
  products: ProductOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const priceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [vendorId, setVendorId] = useState(purchase.vendor_id);
  const [purchaseDate, setPurchaseDate] = useState(
    purchase.purchase_date.slice(0, 10),
  );
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState(
    purchase.vendor_invoice_no,
  );
  const [notes, setNotes] = useState(purchase.notes);
  const [ppnRateInput, setPpnRateInput] = useState(String(purchase.ppn_rate));

  const [rows, setRows] = useState<DraftRow[]>(() =>
    initialItems.map((it) => ({
      key: it.id,
      id: it.id,
      product_id: it.product_id,
      so_item_id: it.so_item_id,
      part_code: it.part_code,
      part_name: it.part_name,
      unit: it.unit,
      remark: it.remark,
      qty: String(it.qty),
      unit_price: String(it.unit_price),
    })),
  );

  const [pickingRowKey, setPickingRowKey] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products
      .filter(
        (p) =>
          p.part_code.toLowerCase().includes(q) ||
          p.part_name.toLowerCase().includes(q) ||
          (p.remark ?? '').toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [products, productSearch]);

  const computeRowTotal = (row: DraftRow): number => {
    const qty = Number(row.qty) || 0;
    const price = Number(row.unit_price) || 0;
    if (qty <= 0 || price < 0) return 0;
    return Math.round(qty * price * 100) / 100;
  };

  const parsedPpnRate = (() => {
    const n = Number(ppnRateInput);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(100, n);
  })();

  const subTotalAmount = rows.reduce((sum, r) => sum + computeRowTotal(r), 0);
  const ppnAmount = Math.round(subTotalAmount * (parsedPpnRate / 100));
  const grandTotal = subTotalAmount + ppnAmount;

  const handleAddRow = () => {
    const newKey = `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRows((prev) => [
      ...prev,
      {
        key: newKey,
        product_id: '',
        so_item_id: null,
        part_code: '',
        part_name: '',
        unit: 'PCS',
        remark: null,
        qty: '1',
        unit_price: '',
      },
    ]);
    setPickingRowKey(newKey);
    setProductSearch('');
  };

  const handleRemoveRow = (key: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.key !== key));
    if (pickingRowKey === key) setPickingRowKey(null);
  };

  const handleSelectProduct = (rowKey: string, prod: ProductOption) => {
    setRows((prev) =>
      prev.map((r) =>
        r.key === rowKey
          ? {
              ...r,
              product_id: prod.id,
              so_item_id: r.product_id === prod.id ? r.so_item_id : null,
              part_code: prod.part_code,
              part_name: prod.part_name,
              unit: prod.unit,
              remark: prod.remark,
            }
          : r,
      ),
    );
    setPickingRowKey(null);
    setProductSearch('');
  };

  const handleFieldChange = (
    rowKey: string,
    field: 'qty' | 'unit_price',
    val: string,
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.key === rowKey ? { ...r, [field]: val } : r)),
    );
  };

  const handlePriceKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number,
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (idx < rows.length - 1) {
      const nextEl = priceInputRefs.current[rows[idx + 1].key];
      nextEl?.focus();
      nextEl?.select();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!vendorId) {
      setError('Vendor wajib dipilih.');
      return;
    }
    if (!purchaseDate) {
      setError('Tanggal pembelian wajib diisi.');
      return;
    }
    if (rows.length === 0) {
      setError('Tambahkan minimal 1 item pembelian.');
      return;
    }

    const parsedItems = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const qty = Number(r.qty);
      const price = Number(r.unit_price);
      if (!r.product_id) {
        setError(`Baris #${i + 1}: produk wajib dipilih.`);
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setError(`Baris #${i + 1}: qty harus lebih dari 0.`);
        return;
      }
      if (r.unit_price.trim() === '' || !Number.isFinite(price) || price < 0) {
        setError(`Baris #${i + 1}: harga beli satuan tidak valid.`);
        return;
      }
      parsedItems.push({
        id: r.id,
        product_id: r.product_id,
        so_item_id: r.so_item_id,
        qty,
        unit_price: price,
      });
    }

    setSaving(true);
    try {
      const res = await updatePurchaseSuperAdminAction(purchase.id, {
        vendor_id: vendorId,
        purchase_date: purchaseDate,
        vendor_invoice_no: vendorInvoiceNo,
        notes,
        ppn_rate: parsedPpnRate,
        items: parsedItems,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      toast.success('Transaksi pembelian berhasil diperbarui!', 'Sukses');
      router.push(`/dashboard/purchases/${purchase.id}`);
      router.refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
              Edit Transaksi Pembelian
            </h1>
            <span className="bg-purple-100 text-purple-800 border border-purple-200 px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider">
              Khusus Superadmin
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Koreksi vendor, harga beli, qty, item, atau tarif PPN. Semua perubahan
            otomatis tercatat di Audit Log.
          </p>
        </div>

        <Link
          href={`/dashboard/purchases/${purchase.id}`}
          title="Kembali"
          aria-label="Kembali"
          className="btn-secondary btn-icon-mobile shrink-0 whitespace-nowrap"
        >
          <svg
            className="w-5 h-5 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M10 19l-7-7m0 0l7-7m-7 7h18"
            />
          </svg>
          <span className="hidden lg:inline">Kembali</span>
        </Link>
      </div>

      {error && (
        <AlertBanner
          variant="error"
          title="Periksa Input Koreksi"
          message={error}
          onClose={() => setError(null)}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* HEADER FIELDS */}
        <div className="card-modern p-4 sm:p-6 space-y-4">
          {purchase.so_id && purchase.so_number && (
            <div className="px-4 py-2.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-bold text-[11px]">
                SO Terkait
              </span>
              <span className="font-mono font-black text-slate-900">
                {purchase.so_number}
              </span>
              {purchase.customer_name && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="font-bold text-slate-700">
                    {purchase.customer_name}
                  </span>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="edit-purchase-vendor" className="label-modern">
                Vendor <span className="text-rose-500">*</span>
              </label>
              <select
                id="edit-purchase-vendor"
                required
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="input-modern mt-1 py-2.5"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {!v.is_active ? ' (Nonaktif)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-purchase-date" className="label-modern">
                Tanggal Pembelian <span className="text-rose-500">*</span>
              </label>
              <input
                id="edit-purchase-date"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="input-modern mt-1 py-2.5 font-bold"
              />
            </div>

            <div>
              <label htmlFor="edit-purchase-inv" className="label-modern">
                No. Invoice Vendor
              </label>
              <input
                id="edit-purchase-inv"
                type="text"
                value={vendorInvoiceNo}
                onChange={(e) => setVendorInvoiceNo(e.target.value)}
                placeholder="Mis. INV-VND-001"
                className="input-modern mt-1 py-2.5"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="edit-purchase-notes" className="label-modern">
                Catatan (Opsional)
              </label>
              <textarea
                id="edit-purchase-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan internal pembelian..."
                className="input-modern mt-1"
              />
            </div>
          </div>
        </div>

        {/* ITEM PEMBELIAN */}
        <div className="card-modern overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-800">
                Rincian Barang ({rows.length} Item)
              </h2>
              <p className="text-xs text-slate-500">
                Ubah qty, koreksi harga beli satuan, ganti produk, atau tambah/hapus baris.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddRow}
              className="text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-3.5 py-2 rounded-xl transition-colors"
            >
              + Tambah Baris Item
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            {rows.map((row, idx) => {
              const isPicking = pickingRowKey === row.key;
              const lineTotal = computeRowTotal(row);

              return (
                <div
                  key={row.key}
                  className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-black text-slate-400">
                            #{idx + 1}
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
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isPicking) {
                                setPickingRowKey(null);
                              } else {
                                setPickingRowKey(row.key);
                                setProductSearch('');
                              }
                            }}
                            className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-purple-300 text-slate-700 hover:text-purple-700 transition-colors"
                          >
                            {isPicking
                              ? 'Tutup'
                              : row.product_id
                                ? 'Ganti Produk'
                                : 'Pilih Produk'}
                          </button>
                          {rows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.key)}
                              className="text-xs font-bold px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>

                      {row.part_name && (
                        <div className="text-xs font-bold text-slate-800">
                          {row.part_name}{' '}
                          <span className="font-normal text-slate-400">
                            ({row.unit})
                          </span>
                          {row.remark && (
                            <span className="font-normal text-slate-400 ml-1">
                              · {row.remark}
                            </span>
                          )}
                        </div>
                      )}

                      {isPicking && (
                        <div className="mt-2 p-2.5 rounded-xl bg-white border border-purple-200 space-y-2 shadow-sm">
                          <input
                            type="text"
                            autoFocus
                            value={productSearch}
                            onChange={(e) => setProductSearch(e.target.value)}
                            placeholder="Ketik part code atau nama part..."
                            className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium outline-none focus:bg-white focus:border-purple-500"
                          />
                          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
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
                                  className="w-full text-left px-3 py-2 text-xs hover:bg-purple-50 flex items-center justify-between gap-2 transition-colors"
                                >
                                  <div className="min-w-0">
                                    <span className="font-mono font-bold text-blue-700 mr-2">
                                      {p.part_code}
                                    </span>
                                    <span className="font-semibold text-slate-800">
                                      {p.part_name}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-400 shrink-0">
                                    {p.unit}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 lg:w-[390px] shrink-0">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                          Qty
                        </label>
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          required
                          value={row.qty}
                          onChange={(e) =>
                            handleFieldChange(row.key, 'qty', e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 focus:border-purple-500 text-xs font-bold text-slate-800 tabular-nums outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                          Harga Beli (Rp)
                        </label>
                        <CurrencyInput
                          ref={(el) => {
                            priceInputRefs.current[row.key] = el;
                          }}
                          showZero
                          required
                          value={row.unit_price}
                          onValueChange={(_num, digits) =>
                            handleFieldChange(row.key, 'unit_price', digits)
                          }
                          onKeyDown={(e) => handlePriceKeyDown(e, idx)}
                          prefixClassName="left-2 text-[10px] font-bold text-slate-400"
                          className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-white border border-slate-200 focus:border-purple-500 text-xs font-bold text-slate-800 text-right outline-none"
                        />
                      </div>

                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                          Subtotal
                        </span>
                        <div className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-black text-slate-800 text-right tabular-nums truncate">
                          {fmtRp(lineTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* FOOTER PPN & RINGKASAN TOTAL */}
          <div className="px-4 sm:px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  PPN Pembelian:
                </span>
                {[
                  { label: 'Tanpa PPN (0%)', val: '0' },
                  { label: 'PPN 11%', val: '11' },
                  { label: 'PPN 12%', val: '12' },
                ].map((opt) => {
                  const active = parsedPpnRate === Number(opt.val);
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setPpnRateInput(opt.val)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    aria-label="Tarif PPN custom (%)"
                    value={ppnRateInput}
                    onChange={(e) => setPpnRateInput(e.target.value)}
                    className="w-12 text-right text-xs font-bold text-slate-800 tabular-nums outline-none"
                  />
                  <span className="text-xs font-bold text-slate-400">%</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 tabular-nums">
                Grand Total sebelumnya:{' '}
                <strong className="text-slate-700">
                  {fmtRp(purchase.grand_total)}
                </strong>
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 min-w-[260px] space-y-1.5 shrink-0">
              <div className="flex items-center justify-between gap-6 text-xs text-slate-500">
                <span>Subtotal Barang</span>
                <span className="font-bold text-slate-800 tabular-nums">
                  {fmtRp(subTotalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-6 text-xs text-slate-500">
                <span>PPN ({parsedPpnRate}%)</span>
                <span
                  className={`font-bold tabular-nums ${
                    ppnAmount > 0 ? 'text-amber-700' : 'text-slate-400'
                  }`}
                >
                  {fmtRp(ppnAmount)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-100 flex items-baseline justify-between gap-6">
                <span className="text-xs font-black uppercase tracking-wider text-slate-600">
                  Grand Total Baru
                </span>
                <span className="text-lg sm:text-xl font-black text-purple-700 tabular-nums">
                  {fmtRp(grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* SUBMIT */}
        <div className="flex flex-wrap justify-end gap-3">
          <Link
            href={`/dashboard/purchases/${purchase.id}`}
            className="btn-secondary"
          >
            Batal
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm transition-colors disabled:opacity-50"
          >
            {saving ? 'Menyimpan Perubahan...' : 'Simpan Perubahan Pembelian'}
          </button>
        </div>
      </form>
    </div>
  );
}
