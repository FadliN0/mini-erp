'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertBanner, useToast } from '@/components/ui/Alert';
import CurrencyInput from '@/components/ui/CurrencyInput';
import { fmtRp } from '@/lib/format';
import { getErrorMessage } from '@/lib/errors';
import { createPurchaseAction, fetchSoPurchasedQtyAction } from '../actions';
import type { SoPurchasedMap } from '../queries';

type VendorOption = {
  id: string;
  name: string;
  payment_terms: string | null;
};

type ProductOption = {
  id: string;
  part_code: string;
  part_name: string;
  unit: string;
  remark: string | null;
};

export type SalesOrderOption = {
  id: string;
  so_number: string;
  po_number: string;
  status: string | null;
  customer_name: string;
  items: {
    so_item_id: string;
    product_id: string;
    qty: number;
    part_code: string | null;
    part_name: string | null;
    unit: string | null;
    remark: string | null;
  }[];
};

type ItemRow = {
  tempId: number;
  selected: boolean;
  product_id: string;
  so_item_id: string | null;
  // Snapshot label untuk baris hasil prefill SO agar tidak perlu dropdown berat di 20+ item
  so_part_code: string | null;
  so_part_name: string | null;
  so_unit: string | null;
  so_remark: string | null;
  // Soft guard: qty di SO, total yang sudah dibeli sebelumnya, dan vendornya
  so_qty: number | null;
  so_bought: number;
  so_bought_vendors: string[];
  productSearch: string;
  qty: string;
  unit_price: string;
};

type CreatePurchaseClientProps = {
  vendors: VendorOption[];
  products: ProductOption[];
  salesOrders: SalesOrderOption[];
  lockedSO: SalesOrderOption | null;
  lockedPurchased: SoPurchasedMap;
  defaultDate: string;
  defaultVendorId: string;
};

function fmtQty(n: number): string {
  return Number(n).toLocaleString('id-ID', { maximumFractionDigits: 3 });
}

function buildRowsFromSO(
  so: SalesOrderOption,
  startId: number,
  purchased: SoPurchasedMap,
): { rows: ItemRow[]; nextId: number } {
  const rows: ItemRow[] = so.items.map((it, idx) => {
    const bought = purchased[it.so_item_id]?.qty ?? 0;
    const vendorsBought = purchased[it.so_item_id]?.vendors ?? [];
    const remaining = Math.max(0, it.qty - bought);
    const fullyBought = remaining <= 0;
    return {
      tempId: startId + idx,
      // Item yang sudah lunas dibeli tidak tercentang otomatis
      selected: !fullyBought,
      product_id: it.product_id,
      so_item_id: it.so_item_id,
      so_part_code: it.part_code,
      so_part_name: it.part_name,
      so_unit: it.unit,
      so_remark: it.remark,
      so_qty: it.qty,
      so_bought: bought,
      so_bought_vendors: vendorsBought,
      productSearch: '',
      // Qty bawaan = sisa yang belum dibeli
      qty: String(fullyBought ? it.qty : remaining),
      unit_price: '',
    };
  });
  return { rows, nextId: startId + rows.length };
}

function buildEmptyRow(tempId: number): ItemRow {
  return {
    tempId,
    selected: true,
    product_id: '',
    so_item_id: null,
    so_part_code: null,
    so_part_name: null,
    so_unit: null,
    so_remark: null,
    so_qty: null,
    so_bought: 0,
    so_bought_vendors: [],
    productSearch: '',
    qty: '1',
    unit_price: '',
  };
}

export default function CreatePurchaseClient({
  vendors,
  products,
  salesOrders,
  lockedSO,
  lockedPurchased,
  defaultDate,
  defaultVendorId,
}: CreatePurchaseClientProps) {
  const router = useRouter();
  const toast = useToast();
  const priceInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const initialBuild =
    lockedSO && lockedSO.items.length > 0
      ? buildRowsFromSO(lockedSO, 1, lockedPurchased)
      : { rows: [buildEmptyRow(1)], nextId: 2 };

  const [vendorId, setVendorId] = useState(defaultVendorId);
  const [selectedSoId, setSelectedSoId] = useState(lockedSO?.id ?? '');
  const [soSearch, setSoSearch] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(defaultDate);
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [ppnRateInput, setPpnRateInput] = useState('0');

  const [items, setItems] = useState<ItemRow[]>(initialBuild.rows);
  const [nextId, setNextId] = useState(initialBuild.nextId);
  const [itemFilter, setItemFilter] = useState('');
  const [showPastePrice, setShowPastePrice] = useState(false);
  const [pastedPrices, setPastedPrices] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSoLocked = lockedSO !== null;
  const selectedVendor = vendors.find((v) => v.id === vendorId);
  const activeSO = isSoLocked
    ? lockedSO
    : salesOrders.find((s) => s.id === selectedSoId) ?? null;

  const productById = new Map(products.map((p) => [p.id, p]));

  const filteredSOs = soSearch.trim()
    ? salesOrders.filter((s) => {
        const q = soSearch.toLowerCase();
        return (
          s.so_number.toLowerCase().includes(q) ||
          s.customer_name.toLowerCase().includes(q) ||
          s.po_number.toLowerCase().includes(q)
        );
      })
    : salesOrders;

  const dropdownSOs =
    activeSO && !isSoLocked && !filteredSOs.some((s) => s.id === activeSO.id)
      ? [activeSO, ...filteredSOs]
      : filteredSOs;

  // Ambil data terbaru "sudah dibeli" per item SO (untuk soft guard sisa qty)
  const loadPurchased = async (soId: string): Promise<SoPurchasedMap> => {
    try {
      const res = await fetchSoPurchasedQtyAction(soId);
      if (res.success) return res.data;
      toast.warning(`Info sisa qty SO tidak dapat dimuat: ${res.error}`);
    } catch (err) {
      toast.warning(`Info sisa qty SO tidak dapat dimuat: ${getErrorMessage(err)}`);
    }
    return {};
  };

  const handleSelectSO = async (newSoId: string) => {
    setSelectedSoId(newSoId);

    if (!newSoId) {
      setItems((prev) =>
        prev.map((row) => ({
          ...row,
          so_item_id: null,
          so_part_code: null,
          so_part_name: null,
          so_unit: null,
          so_remark: null,
          so_qty: null,
          so_bought: 0,
          so_bought_vendors: [],
        })),
      );
      return;
    }

    const picked = salesOrders.find((s) => s.id === newSoId);
    if (!picked || picked.items.length === 0) return;

    const isStillEmpty =
      items.length === 1 && !items[0].product_id && !items[0].unit_price;
    if (isStillEmpty) {
      const purchased = await loadPurchased(newSoId);
      const built = buildRowsFromSO(picked, nextId, purchased);
      setItems(built.rows);
      setNextId(built.nextId);
    }
  };

  const handlePrefillFromActiveSO = async () => {
    if (!activeSO || activeSO.items.length === 0) return;
    const purchased = await loadPurchased(activeSO.id);
    const built = buildRowsFromSO(activeSO, nextId, purchased);
    setItems(built.rows);
    setNextId(built.nextId);
    setItemFilter('');
  };

  const handleAddRow = () => {
    setItems((prev) => [...prev, buildEmptyRow(nextId)]);
    setNextId((n) => n + 1);
  };

  const handleRemoveRow = (tempId: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((row) => row.tempId !== tempId));
  };

  const handleToggleRow = (tempId: number) => {
    setItems((prev) =>
      prev.map((row) =>
        row.tempId === tempId ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const handleSelectAll = (checked: boolean) => {
    setItems((prev) => prev.map((row) => ({ ...row, selected: checked })));
  };

  const handleRowChange = (
    tempId: number,
    field: 'product_id' | 'productSearch' | 'qty' | 'unit_price',
    value: string,
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.tempId !== tempId) return row;
        if (field === 'product_id') {
          return {
            ...row,
            product_id: value,
            so_item_id: null,
            so_part_code: null,
            so_part_name: null,
            so_unit: null,
            so_remark: null,
            so_qty: null,
            so_bought: 0,
            so_bought_vendors: [],
          };
        }
        return { ...row, [field]: value };
      }),
    );
  };

  // Tempel daftar harga 1 kolom dari Excel untuk mengisi baris tercentang secara berurutan
  const handleApplyPastedPrices = () => {
    const rawValues = pastedPrices
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '');

    if (rawValues.length === 0) return;

    let cursor = 0;
    setItems((prev) =>
      prev.map((row) => {
        if (!row.selected || cursor >= rawValues.length) return row;
        const cleaned = rawValues[cursor].replace(/[^0-9]/g, '');
        cursor += 1;
        return cleaned !== '' ? { ...row, unit_price: cleaned } : row;
      }),
    );
    setPastedPrices('');
    setShowPastePrice(false);
    toast.success(`${cursor} harga beli berhasil diisikan ke baris terpilih.`);
  };

  const computeSubtotal = (row: ItemRow): number => {
    if (!row.selected) return 0;
    const qty = Number(row.qty) || 0;
    const price = Number(row.unit_price) || 0;
    if (qty <= 0 || price < 0) return 0;
    return Math.round(qty * price * 100) / 100;
  };

  const selectedItems = items.filter((r) => r.selected);
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const subTotalAmount = selectedItems.reduce(
    (sum, row) => sum + computeSubtotal(row),
    0,
  );
  const parsedPpnRate = (() => {
    const n = Number(ppnRateInput);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(100, n);
  })();
  const ppnAmount = Math.round(subTotalAmount * (parsedPpnRate / 100));
  const grandTotal = subTotalAmount + ppnAmount;

  // Filter cepat untuk SO dengan banyak item (20+ item)
  const visibleItems = itemFilter.trim()
    ? items.filter((row) => {
        const q = itemFilter.toLowerCase();
        const prod = productById.get(row.product_id);
        const code = (row.so_part_code ?? prod?.part_code ?? '').toLowerCase();
        const name = (row.so_part_name ?? prod?.part_name ?? '').toLowerCase();
        const remark = (row.so_remark ?? prod?.remark ?? '').toLowerCase();
        return code.includes(q) || name.includes(q) || remark.includes(q);
      })
    : items;

  const handlePriceKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    currentTempId: number,
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const selectedIds = visibleItems
      .filter((r) => r.selected)
      .map((r) => r.tempId);
    const idx = selectedIds.indexOf(currentTempId);
    if (idx >= 0 && idx < selectedIds.length - 1) {
      const nextEl = priceInputRefs.current[selectedIds[idx + 1]];
      nextEl?.focus();
      nextEl?.select();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!vendorId) {
      setError('Silakan pilih vendor terlebih dahulu.');
      return;
    }
    if (!purchaseDate) {
      setError('Tanggal pembelian wajib diisi.');
      return;
    }
    if (selectedItems.length === 0) {
      setError('Pilih (centang) minimal 1 item barang yang dibeli.');
      return;
    }

    const parsedItems = selectedItems.map((row) => ({
      product_id: row.product_id,
      so_item_id: selectedSoId ? row.so_item_id : null,
      qty: Number(row.qty),
      unit_price: Number(row.unit_price),
    }));

    for (let i = 0; i < parsedItems.length; i++) {
      const it = parsedItems[i];
      if (!it.product_id) {
        setError(`Baris terpilih #${i + 1}: pilih produk terlebih dahulu.`);
        return;
      }
      if (!Number.isFinite(it.qty) || it.qty <= 0) {
        setError(`Baris terpilih #${i + 1}: qty harus lebih dari 0.`);
        return;
      }
      if (
        selectedItems[i].unit_price.trim() === '' ||
        !Number.isFinite(it.unit_price) ||
        it.unit_price < 0
      ) {
        setError(
          `Baris terpilih #${i + 1}: harga beli satuan wajib diisi (minimal 0).`,
        );
        return;
      }
    }

    const overItems = selectedItems.filter(
      (r) =>
        r.so_item_id !== null &&
        r.so_qty !== null &&
        r.so_bought + (Number(r.qty) || 0) > r.so_qty,
    );
    if (
      overItems.length > 0 &&
      !window.confirm(
        `${overItems.length} item akan melebihi qty di Sales Order (mis. sudah dibeli di vendor lain).\nTetap simpan pembelian ini?`,
      )
    ) {
      return;
    }

    setIsSaving(true);
    try {
      const res = await createPurchaseAction({
        vendor_id: vendorId,
        so_id: selectedSoId || null,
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

      toast.success('Transaksi pembelian berhasil dicatat!', 'Sukses');
      if (isSoLocked && lockedSO) {
        router.push(`/dashboard/sales-orders/${lockedSO.id}`);
      } else {
        router.push(`/dashboard/purchases/${res.id}`);
      }
      router.refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const backHref =
    isSoLocked && lockedSO
      ? `/dashboard/sales-orders/${lockedSO.id}`
      : '/dashboard/purchases';

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Catat Pembelian
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isSoLocked && lockedSO
              ? `${lockedSO.so_number} · ${lockedSO.customer_name}`
              : 'Catat pembelian barang dari vendor berdasarkan invoice/nota vendor.'}
          </p>
        </div>

        <Link
          href={backHref}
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

      {vendors.length === 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex flex-wrap items-center justify-between gap-3">
          <span>
            Belum ada vendor aktif. Tambahkan vendor terlebih dahulu sebelum
            mencatat pembelian.
          </span>
          <Link href="/dashboard/vendors/tambah" className="btn-primary text-xs">
            + Tambah Vendor
          </Link>
        </div>
      )}

      {error && (
        <AlertBanner
          variant="error"
          title="Periksa Input Pembelian"
          message={error}
          onClose={() => setError(null)}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* HEADER PEMBELIAN (KOMPAK) */}
        <div className="card-modern p-4 sm:p-5 space-y-4">
          {/* REFERENSI SALES ORDER */}
          {isSoLocked && lockedSO ? (
            <div className="px-4 py-3 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white font-bold text-[11px]">
                  SO Terkait
                </span>
                <span className="font-mono font-black text-slate-900">
                  {lockedSO.so_number}
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-bold text-slate-700">
                  {lockedSO.customer_name}
                </span>
              </div>
              <button
                type="button"
                onClick={handlePrefillFromActiveSO}
                className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline underline-offset-2"
              >
                Reset Item SO
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <input
                type="text"
                placeholder="Cari No. SO / Customer (opsional)..."
                value={soSearch}
                onChange={(e) => setSoSearch(e.target.value)}
                className="input-modern bg-white py-2 text-xs"
              />
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                <select
                  id="purchase-so"
                  aria-label="Referensi Sales Order"
                  value={selectedSoId}
                  onChange={(e) => handleSelectSO(e.target.value)}
                  className="input-modern bg-white py-2 text-xs sm:text-sm flex-1 min-w-[200px]"
                >
                  <option value="">
                    - Tanpa Sales Order (Pembelian Umum) -
                  </option>
                  {dropdownSOs.map((so) => (
                    <option key={so.id} value={so.id}>
                      {so.so_number} - {so.customer_name} (PO: {so.po_number})
                    </option>
                  ))}
                </select>
                {activeSO && activeSO.items.length > 0 && (
                  <button
                    type="button"
                    onClick={handlePrefillFromActiveSO}
                    className="btn-secondary min-h-[44px] sm:min-h-[38px] py-2 px-3 text-xs shrink-0 whitespace-nowrap"
                  >
                    Muat Item SO
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label htmlFor="purchase-vendor" className="label-modern">
                Vendor <span className="text-rose-500">*</span>
              </label>
              <select
                id="purchase-vendor"
                required
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="input-modern py-2.5"
              >
                <option value="">-- Pilih Vendor --</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              {selectedVendor?.payment_terms && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Term: <strong>{selectedVendor.payment_terms}</strong>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="purchase-date" className="label-modern">
                Tanggal <span className="text-rose-500">*</span>
              </label>
              <input
                id="purchase-date"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="input-modern py-2.5"
              />
            </div>

            <div>
              <label htmlFor="purchase-inv" className="label-modern">
                No. Invoice Vendor
              </label>
              <input
                id="purchase-inv"
                type="text"
                value={vendorInvoiceNo}
                onChange={(e) => setVendorInvoiceNo(e.target.value)}
                placeholder="Opsional"
                className="input-modern py-2.5 font-mono"
              />
            </div>

            <div>
              <label htmlFor="purchase-notes" className="label-modern">
                Catatan
              </label>
              <input
                id="purchase-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional"
                className="input-modern py-2.5"
              />
            </div>
          </div>
        </div>

        {/* TABEL ITEM KOMPAK ALA SPREADSHEET (RINGAN UNTUK 20+ ITEM) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Toolbar Tabel */}
          <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-slate-800">
                Item Pembelian
              </h2>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                ({selectedItems.length} dari {items.length} dipilih)
              </span>
              {items.length > 1 && (
                <div className="flex items-center gap-1.5 ml-1">
                  <button
                    type="button"
                    onClick={() => handleSelectAll(true)}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    Pilih Semua
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => handleSelectAll(false)}
                    className="text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:underline"
                  >
                    Kosongkan
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {items.length > 5 && (
                <input
                  type="text"
                  placeholder="Cari item di daftar..."
                  value={itemFilter}
                  onChange={(e) => setItemFilter(e.target.value)}
                  className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-600 focus:outline-none focus:border-blue-500 w-44"
                />
              )}

              <button
                type="button"
                onClick={() => setShowPastePrice((v) => !v)}
                className="text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg transition-colors"
              >
                Tempel Kolom Harga
              </button>

              <button
                type="button"
                onClick={handleAddRow}
                className="text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg transition-colors"
              >
                + Tambah Baris
              </button>
            </div>
          </div>

          {/* Panel Tempel Harga dari Excel (Opsional untuk 20+ item) */}
          {showPastePrice && (
            <div className="p-3.5 bg-blue-50/50 border-b border-blue-200 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tempel daftar harga beli dari Excel (1 harga per baris,
                  mengisi baris tercentang berurutan dari atas):
                </label>
                <textarea
                  rows={3}
                  value={pastedPrices}
                  onChange={(e) => setPastedPrices(e.target.value)}
                  placeholder={'125000\n240000\n85000'}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 font-mono text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPastePrice(false)}
                  className="btn-secondary py-2 px-3 text-xs"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={handleApplyPastedPrices}
                  className="btn-primary py-2 px-3.5 text-xs"
                >
                  Isikan Harga
                </button>
              </div>
            </div>
          )}

          {/* Tampilan Kartu Mobile / Tablet (< lg) */}
          <div className="lg:hidden divide-y divide-slate-200 max-h-[65dvh] overflow-y-auto">
            {visibleItems.map((row, idx) => {
              const selectedProduct = productById.get(row.product_id);
              const isPrefilledSO = Boolean(row.so_item_id && row.product_id);
              const displayCode =
                row.so_part_code ?? selectedProduct?.part_code ?? '';
              const displayName =
                row.so_part_name ?? selectedProduct?.part_name ?? '';
              const displayUnit =
                row.so_unit ?? selectedProduct?.unit ?? '';
              const searchLower = row.productSearch.trim().toLowerCase();
              const filteredProducts =
                !isPrefilledSO && searchLower
                  ? products.filter(
                      (p) =>
                        p.part_code.toLowerCase().includes(searchLower) ||
                        p.part_name.toLowerCase().includes(searchLower) ||
                        (p.remark ?? '').toLowerCase().includes(searchLower),
                    )
                  : products;
              const dropdownProducts =
                selectedProduct &&
                !filteredProducts.some((p) => p.id === selectedProduct.id)
                  ? [selectedProduct, ...filteredProducts]
                  : filteredProducts;
              const subtotal = computeSubtotal(row);

              return (
                <div
                  key={row.tempId}
                  className={`p-3.5 space-y-3 ${
                    row.selected ? 'bg-white' : 'bg-slate-50 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Pilih baris ${idx + 1}`}
                        checked={row.selected}
                        onChange={() => handleToggleRow(row.tempId)}
                        className="w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-xs font-bold text-slate-700">
                        Item #{idx + 1}
                      </span>
                    </label>
                    {items.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.tempId)}
                        aria-label={`Hapus baris ${idx + 1}`}
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                      >
                        <span className="text-xs font-semibold">Hapus</span>
                      </button>
                    ) : null}
                  </div>

                  {isPrefilledSO ? (
                    <div>
                      <div className="font-mono text-xs font-bold text-blue-700">
                        {displayCode}{' '}
                        {displayUnit ? `(${displayUnit})` : ''}
                      </div>
                      <div className="text-sm font-semibold text-slate-900">
                        {displayName}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        disabled={!row.selected}
                        placeholder="Cari kode/nama..."
                        value={row.productSearch}
                        onChange={(e) =>
                          handleRowChange(
                            row.tempId,
                            'productSearch',
                            e.target.value,
                          )
                        }
                        className="input-modern min-h-[44px] text-sm"
                      />
                      <select
                        disabled={!row.selected}
                        required={row.selected}
                        aria-label={`Pilih produk baris ${idx + 1}`}
                        value={row.product_id}
                        onChange={(e) =>
                          handleRowChange(
                            row.tempId,
                            'product_id',
                            e.target.value,
                          )
                        }
                        className="input-modern min-h-[44px] text-sm"
                      >
                        <option value="">-- Pilih Produk --</option>
                        {dropdownProducts.slice(0, 300).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.part_code} - {p.part_name} ({p.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Qty
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        disabled={!row.selected}
                        required={row.selected}
                        value={row.qty}
                        onChange={(e) =>
                          handleRowChange(row.tempId, 'qty', e.target.value)
                        }
                        className="input-modern min-h-[44px] text-right font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Harga Beli (Rp)
                      </label>
                      <CurrencyInput
                        showZero
                        disabled={!row.selected}
                        required={row.selected}
                        placeholder="0"
                        value={row.unit_price}
                        onValueChange={(_num, digits) =>
                          handleRowChange(row.tempId, 'unit_price', digits)
                        }
                        prefixClassName="left-2.5 text-xs font-bold text-slate-600"
                        className="input-modern min-h-[44px] pl-8 text-right font-bold"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 text-xs border-t border-slate-100">
                    <span className="text-slate-600">Subtotal</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {row.selected ? fmtRp(subtotal) : '-'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabel Kompak Scrollable (Desktop >= lg) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Daftar item pembelian"
            className="hidden lg:block overflow-auto custom-scrollbar max-h-[58vh] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-sm border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 w-10 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua item"
                      checked={allSelected}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-2 py-2.5 text-[11px] font-bold text-slate-600 uppercase w-9 text-center">
                    #
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-bold text-slate-500 uppercase">
                    Produk
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-bold text-slate-500 uppercase w-[115px] text-right">
                    Qty
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-bold text-slate-500 uppercase w-[170px] text-right">
                    Harga Beli (Rp)
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-bold text-slate-500 uppercase w-[145px] text-right">
                    Subtotal
                  </th>
                  <th className="px-2 py-2.5 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleItems.map((row, idx) => {
                  const selectedProduct = productById.get(row.product_id);
                  const isPrefilledSO = Boolean(row.so_item_id && row.product_id);
                  const displayCode =
                    row.so_part_code ?? selectedProduct?.part_code ?? '';
                  const displayName =
                    row.so_part_name ?? selectedProduct?.part_name ?? '';
                  const displayUnit =
                    row.so_unit ?? selectedProduct?.unit ?? '';
                  const displayRemark =
                    row.so_remark ?? selectedProduct?.remark ?? '';

                  const searchLower = row.productSearch.trim().toLowerCase();
                  const filteredProducts =
                    !isPrefilledSO && searchLower
                      ? products.filter(
                          (p) =>
                            p.part_code.toLowerCase().includes(searchLower) ||
                            p.part_name.toLowerCase().includes(searchLower) ||
                            (p.remark ?? '').toLowerCase().includes(searchLower),
                        )
                      : products;
                  const dropdownProducts =
                    selectedProduct &&
                    !filteredProducts.some((p) => p.id === selectedProduct.id)
                      ? [selectedProduct, ...filteredProducts]
                      : filteredProducts;

                  const subtotal = computeSubtotal(row);

                  // Soft guard: bandingkan total (sudah dibeli + qty ini) dengan qty SO
                  const hasSoQty = row.so_qty !== null && row.so_item_id !== null;
                  const qtyNow = Number(row.qty) || 0;
                  const totalAfter = row.so_bought + qtyNow;
                  const isFullyBoughtBefore =
                    hasSoQty && row.so_bought >= (row.so_qty ?? 0);
                  const isOverSo =
                    hasSoQty && row.selected && totalAfter > (row.so_qty ?? 0);

                  return (
                    <tr
                      key={row.tempId}
                      className={
                        row.selected
                          ? 'bg-white hover:bg-slate-50/70'
                          : 'bg-slate-50/70 opacity-50'
                      }
                    >
                      <td className="px-3 py-2 text-center align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Pilih baris ${idx + 1}`}
                          checked={row.selected}
                          onChange={() => handleToggleRow(row.tempId)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-2 py-2 text-center text-xs font-mono tabular-nums text-slate-600 align-middle">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        {isPrefilledSO ? (
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-blue-700">
                                {displayCode}
                              </span>
                              <span className="text-xs sm:text-sm font-semibold text-slate-800">
                                {displayName}
                              </span>
                              {displayUnit && (
                                <span className="text-[11px] font-mono text-slate-600">
                                  ({displayUnit})
                                </span>
                              )}
                            </div>
                            {displayRemark && (
                              <div className="text-[11px] text-slate-600 truncate">
                                {displayRemark}
                              </div>
                            )}
                            {hasSoQty && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border tabular-nums ${
                                    isFullyBoughtBefore
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : row.so_bought > 0
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-slate-50 text-slate-500 border-slate-200'
                                  }`}
                                >
                                  Sudah dibeli {fmtQty(row.so_bought)}/
                                  {fmtQty(row.so_qty ?? 0)}
                                  {row.so_bought_vendors.length > 0
                                    ? ` · ${row.so_bought_vendors.join(', ')}`
                                    : ''}
                                </span>
                                {isOverSo && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200 tabular-nums">
                                    ⚠ Total jadi {fmtQty(totalAfter)}/
                                    {fmtQty(row.so_qty ?? 0)} (melebihi qty SO)
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row gap-1.5">
                            <input
                              type="text"
                              disabled={!row.selected}
                              placeholder="Cari kode/nama..."
                              value={row.productSearch}
                              onChange={(e) =>
                                handleRowChange(
                                  row.tempId,
                                  'productSearch',
                                  e.target.value,
                                )
                              }
                              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:bg-white focus:outline-none focus:border-blue-500 sm:w-36"
                            />
                            <select
                              disabled={!row.selected}
                              required={row.selected}
                              aria-label={`Pilih produk baris ${idx + 1}`}
                              value={row.product_id}
                              onChange={(e) =>
                                handleRowChange(
                                  row.tempId,
                                  'product_id',
                                  e.target.value,
                                )
                              }
                              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500 flex-1 min-w-0"
                            >
                              <option value="">-- Pilih Produk --</option>
                              {dropdownProducts.slice(0, 300).map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.part_code} - {p.part_name} ({p.unit})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2 align-middle">
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          disabled={!row.selected}
                          required={row.selected}
                          aria-label={`Qty baris ${idx + 1}`}
                          value={row.qty}
                          onChange={(e) =>
                            handleRowChange(row.tempId, 'qty', e.target.value)
                          }
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-right text-sm font-semibold tabular-nums text-slate-800 focus:bg-white focus:outline-none focus:border-blue-500 disabled:bg-slate-100"
                        />
                      </td>

                      <td className="px-3 py-2 align-middle">
                        <CurrencyInput
                          ref={(el) => {
                            priceInputRefs.current[row.tempId] = el;
                          }}
                          showZero
                          disabled={!row.selected}
                          required={row.selected}
                          placeholder="0"
                          aria-label={`Harga beli baris ${idx + 1}`}
                          value={row.unit_price}
                          onValueChange={(_num, digits) =>
                            handleRowChange(row.tempId, 'unit_price', digits)
                          }
                          onKeyDown={(e) => handlePriceKeyDown(e, row.tempId)}
                          prefixClassName="left-2.5 text-[11px] font-bold text-slate-600"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 disabled:bg-slate-100"
                        />
                      </td>

                      <td className="px-3 py-2 align-middle text-right text-sm font-black tabular-nums text-slate-800 whitespace-nowrap">
                        {row.selected ? fmtRp(subtotal) : '-'}
                      </td>

                      <td className="px-2 py-2 align-middle text-center">
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.tempId)}
                            title="Hapus baris"
                            aria-label={`Hapus baris ${idx + 1}`}
                            className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <svg
                              className="w-4 h-4"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M6 18L18 6M6 6l12 12"
                              />
                            </svg>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* FOOTER PPN, TOTAL & AKSI */}
          <div className="px-4 py-4 bg-slate-50 border-t border-slate-200 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2.5">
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
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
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
                  <span className="text-xs font-bold text-slate-600">%</span>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Tip: Tekan{' '}
                <kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                  Enter
                </kbd>{' '}
                di kolom harga untuk langsung turun ke baris berikutnya. Hanya baris tercentang yang disimpan.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 w-full sm:w-auto sm:min-w-[260px] space-y-1.5 shrink-0">
              <div className="flex items-center justify-between gap-6 text-xs text-slate-500">
                <span>Subtotal ({selectedItems.length} Item)</span>
                <span className="font-bold text-slate-800 tabular-nums">
                  {fmtRp(subTotalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-6 text-xs text-slate-500">
                <span>PPN ({parsedPpnRate}%)</span>
                <span
                  className={`font-bold tabular-nums ${
                    ppnAmount > 0 ? 'text-amber-700' : 'text-slate-600'
                  }`}
                >
                  {ppnAmount > 0 ? fmtRp(ppnAmount) : 'Rp 0'}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-100 flex items-baseline justify-between gap-6">
                <span className="text-xs font-black uppercase tracking-wider text-slate-600">
                  Grand Total
                </span>
                <span className="text-lg sm:text-xl font-black text-slate-900 tabular-nums">
                  {fmtRp(grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* TOMBOL SUBMIT */}
        <div className="flex flex-wrap justify-end gap-3">
          <Link href={backHref} className="btn-secondary">
            Batal
          </Link>
          <button
            type="submit"
            disabled={isSaving || vendors.length === 0 || selectedItems.length === 0}
            className="btn-primary"
          >
            {isSaving
              ? 'Menyimpan Pembelian...'
              : `Simpan Pembelian (${selectedItems.length} Item)`}
          </button>
        </div>
      </form>
    </div>
  );
}
