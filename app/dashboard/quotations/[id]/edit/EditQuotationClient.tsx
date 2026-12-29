"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import Link from "next/link";
import { useToast } from "@/components/ui/Alert";
import { updateProductFieldAction } from "../../actions";
import { updateQuotationAction } from "./actions";
import { getErrorMessage } from "@/lib/errors";
import type { Tables } from "@/lib/database.types";
import type { QuotationFormItem, QuotationInitialItem } from "@/lib/quotation-items";
import { FRANCO_SUGGESTIONS } from "@/lib/invoice-terms";
import QuotationItemRows from "../../QuotationItemRows";

type EditQuotationClientProps = {
  id: string;
  products: Tables<"products">[];
  subcodesByProduct: Record<string, string[]>;
  customers: Tables<"customers">[];
  initialAddresses: Tables<"customer_addresses">[];
  initialQuotationNumber: string;
  initialValidUntil: string;
  initialCustomerId: string;
  initialAddressId: string;
  initialMrNumber: string;
  initialNotes: string;
  initialFranco: string;
  initialItems: QuotationInitialItem[];
  initialGrandTotal: number;
};

export default function EditQuotationClient({
  id,
  products,
  subcodesByProduct,
  customers,
  initialAddresses,
  initialQuotationNumber,
  initialValidUntil,
  initialCustomerId,
  initialAddressId,
  initialMrNumber,
  initialNotes,
  initialFranco,
  initialItems,
  initialGrandTotal,
}: EditQuotationClientProps) {
  const router = useRouter();
  const toast = useToast();

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [productsList, setProductsList] = useState<Tables<"products">[]>(products);
  const customersList = customers;
  const [addressesList, setAddressesList] = useState<Tables<"customer_addresses">[]>(initialAddresses);

  const [quotationNumber] = useState(initialQuotationNumber);
  const [validUntil, setValidUntil] = useState(initialValidUntil);
  const [selectedCustomerId, setSelectedCustomerId] =
    useState(initialCustomerId);
  const [selectedAddressId, setSelectedAddressId] = useState(initialAddressId);
  const [mrNumber, setMrNumber] = useState(initialMrNumber);
  const [franco, setFranco] = useState(initialFranco);
  const [notes, setNotes] = useState(initialNotes);

  // Diskon nominal manual (tingkat dokumen). Hanya dihitung di sisi client,
  // TIDAK disimpan ke database. Nilai awal dipulihkan dari selisih sub total
  // item dengan grand total yang tersimpan (jika dulu ada diskon nominal).
  const [discountNominal, setDiscountNominal] = useState(() => {
    const initSub = (initialItems || []).reduce((sum: number, i) => {
      const lineTotal = (i.qty || 0) * (i.unit_price || 0);
      const disc = lineTotal * ((i.discount || 0) / 100);
      return sum + (lineTotal - disc);
    }, 0);
    const diff = Math.round(initSub - (initialGrandTotal || 0));
    return diff > 0 ? diff : 0;
  });
  // Bawa field `search` untuk combobox part code (diisi dari part_code awal)
  const [items, setItems] = useState<QuotationFormItem[]>(
    initialItems.map((i) => ({
      ...i,
      search: i.part_code || "",
      discountRaw:
        i.discount !== undefined && i.discount !== null && i.discount !== 0
          ? String(i.discount).replace(".", ",")
          : "",
    })),
  );

  // Kontrol combobox part code
  const [openSearchIndex, setOpenSearchIndex] = useState<number | null>(null);
  const [highlightIndex, setHighlightIndex] = useState(0);

  const getFilteredProducts = (search: string) => {
    const q = search.toLowerCase().trim();
    return productsList
      .filter((p) => {
        if (p.part_code?.toLowerCase().includes(q)) return true;
        const subs = subcodesByProduct[p.id] ?? [];
        return subs.some((sc) => sc.toLowerCase().includes(q));
      })
      .slice(0, 50);
  };

  // Auto-update master produk saat user mengubah harga / remark
  const updateProductField = async (
    productId: string,
    field: "price" | "remark",
    value: number | string,
  ) => {
    if (!productId) return;
    const res = await updateProductFieldAction(productId, field, value);
    if (!res.success) {
      toast.error(
        `Gagal memperbarui ${field === "price" ? "harga" : "keterangan"} produk di master data.`,
        "Sinkronisasi Gagal",
      );
    } else {
      toast.success(
        `${field === "price" ? "Harga" : "Keterangan"} produk diperbarui di master data.`,
        "Sinkronisasi Produk",
      );
      setProductsList((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, [field]: value } : p)),
      );
    }
  };

  const hasCodedSites = addressesList.some((a) =>
    Boolean(a.site_code?.trim()),
  );

  const handleCustomerChange = async (custId: string) => {
    setSelectedCustomerId(custId);
    setSelectedAddressId("");
    if (!custId) {
      setAddressesList([]);
      return;
    }
    const { data: addrs } = await supabase
      .from("customer_addresses")
      .select("*")
      .eq("customer_id", custId)
      .eq("is_active", true)
      .order("site_code", { ascending: true, nullsFirst: false })
      .order("is_default", { ascending: false });
    if (addrs && addrs.length > 0) {
      setAddressesList(addrs);
      const codedAddrs = addrs.filter((a) => Boolean(a.site_code?.trim()));
      if (codedAddrs.length === 1) {
        setSelectedAddressId(codedAddrs[0].id);
      } else if (codedAddrs.length > 1) {
        setSelectedAddressId("");
      } else {
        const def = addrs.find((a) => a.is_default);
        setSelectedAddressId(def ? def.id : addrs[0].id);
      }
    } else {
      setAddressesList([]);
    }
  };

  const handleProductSelect = (index: number, pid: string) => {
    const prod = productsList.find((p) => p.id === pid);
    if (prod) {
      const newItems = [...items];
      newItems[index] = {
        ...newItems[index],
        product_id: prod.id,
        part_code: prod.part_code,
        part_name: prod.part_name,
        sub_code: "",
        unit: prod.unit,
        unit_price: prod.price,
        remark: prod.remark ?? "",
        search: prod.part_code,
        _db_price: prod.price,
        _db_remark: prod.remark ?? "",
      };
      setItems(newItems);
    }
    setOpenSearchIndex(null);
  };

  const updateItemField = (
    index: number,
    field: keyof QuotationFormItem,
    value: string | number,
  ) => {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], [field]: value } as QuotationFormItem;
    setItems(newItems);
  };

  // Diskon per item mendukung desimal dengan koma, misal "22,22" (maks 100%)
  const updateDiscount = (index: number, rawText: string) => {
    const cleaned = rawText.replace(/[^\d.,]/g, "").replace(/\./g, ",");
    const parts = cleaned.split(",");
    let display = parts[0].slice(0, 3);
    if (parts.length > 1) {
      display =
        parts[0].slice(0, 3) + "," + parts.slice(1).join("").slice(0, 2);
    }
    let num = display ? parseFloat(display.replace(",", ".")) : 0;
    if (isNaN(num)) num = 0;
    if (num > 100) {
      num = 100;
      display = "100";
    }
    const newItems = [...items];
    newItems[index] = {
      ...newItems[index],
      discount: num,
      discountRaw: display,
    };
    setItems(newItems);
  };

  // Sub total = hasil sum amount tiap item (sudah termasuk diskon % per item)
  const subTotal = items.reduce((sum, i) => {
    const lineTotal = i.qty * i.unit_price;
    const discountAmount = lineTotal * ((i.discount || 0) / 100);
    return sum + (lineTotal - discountAmount);
  }, 0);

  // Cek apakah user input diskon nominal manual. Jika tidak, grand total = sub total.
  // Jika ada, kurangi sub total dengan diskon nominal tersebut.
  const grandTotal = Math.max(0, subTotal - (discountNominal || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);

    if (items.some((i) => !i.product_id)) {
      setError(
        "Peringatan: Ada baris barang yang belum dipilih produknya. Silakan lengkapi atau hapus baris tersebut.",
      );
      setIsSaving(false);
      return;
    }

    try {
      const itemsToInsert = items.map((i) => {
        const lineTotal = i.qty * i.unit_price;
        const discountAmount = lineTotal * ((i.discount || 0) / 100);
        return {
          quotation_id: id,
          product_id: i.product_id,
          qty: i.qty,
          unit_price: i.unit_price,
          discount: i.discount,
          total_price: lineTotal - discountAmount,
          sub_code: i.sub_code?.trim() || null,
        };
      });

      const res = await updateQuotationAction(id, {
        customerId: selectedCustomerId,
        addressId: selectedAddressId,
        validUntil,
        mrNumber,
        notes,
        franco: franco.trim() || null,
        grandTotal,
        items: itemsToInsert,
      });

      if (!res.success) throw new Error(res.error);

      toast.success("Dokumen quotation berhasil diperbarui.", "Tersimpan");
      router.push(`/dashboard/quotations/${id}`);
      router.refresh();
    } catch (err) {
      console.error(err);
      setError(`Gagal menyimpan perubahan: ${getErrorMessage(err)}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6 pb-10 animate-in fade-in duration-500">
      {/* HEADER ELEGAN */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">
            Revisi Penawaran
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Perbarui dokumen Quotation (QO) hasil negosiasi dengan pelanggan.
          </p>
        </div>
        <Link
          href={`/dashboard/quotations/${id}`}
          title="Batal & Kembali"
          aria-label="Batal & Kembali"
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
          <span className="btn-label">Batal &amp; Kembali</span>
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* BANNER ERROR */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 p-4 rounded-xl flex items-center gap-3 text-rose-700 shadow-sm">
            <svg
              className="w-6 h-6 flex-shrink-0"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
            <p className="text-sm font-bold">{error}</p>
          </div>
        )}

        {/* SECTION 1: INFO DOKUMEN & KLIEN */}
        <div className="card-modern p-6 md:p-8">
          <h2 className="text-sm font-black text-slate-800 uppercase tracking-widest border-b border-slate-100 pb-3 mb-6">
            1. Informasi Dokumen & Klien
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Kiri: Nomor Dokumen */}
            <div className="space-y-5 bg-slate-50/50 p-5 rounded-xl border border-slate-100">
              <div>
                <label className="label-modern">Nomor Penawaran (Auto)</label>
                <input
                  type="text"
                  readOnly
                  value={quotationNumber}
                  className="input-modern font-mono font-bold text-blue-700 bg-slate-100 border-slate-200 cursor-not-allowed"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label-modern">Berlaku Sampai (Valid)</label>
                  <input
                    type="date"
                    required
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="input-modern"
                  />
                </div>
                <div>
                  <label className="label-modern text-blue-600">
                    Nomor MR / Referensi
                  </label>
                  <input
                    type="text"
                    value={mrNumber}
                    onChange={(e) => setMrNumber(e.target.value)}
                    placeholder="Opsional (Ex: MR-030093)"
                    className="input-modern border-blue-200 focus:ring-blue-500/20"
                  />
                </div>
              </div>
            </div>

            {/* Kanan: Klien & Alamat */}
            <div className="space-y-5 bg-slate-50/50 p-5 rounded-xl border border-slate-100">
              <div>
                <label className="label-modern">Pilih Pelanggan (B2B)</label>
                <select
                  required
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="input-modern font-bold"
                >
                  <option value="">-- Pilih Perusahaan --</option>
                  {customersList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-modern">
                  Alamat Pengiriman / Kode Site{' '}
                  {hasCodedSites && <span className="text-rose-500">*</span>}
                </label>
                <select
                  required
                  value={selectedAddressId}
                  onChange={(e) => setSelectedAddressId(e.target.value)}
                  disabled={!selectedCustomerId}
                  className="input-modern disabled:opacity-50"
                >
                  <option value="">
                    {!selectedCustomerId
                      ? '-- Pilih Perusahaan Terlebih Dahulu --'
                      : hasCodedSites
                        ? '-- Pilih Kode Site / Alamat Pengiriman --'
                        : '-- Pilih Alamat Tersedia --'}
                  </option>
                  {addressesList.map((a) => {
                    const code = a.site_code?.trim();
                    const sName = a.site_name?.trim();
                    const inactiveSuffix = !a.is_active ? ' (Nonaktif)' : '';
                    const label = code
                      ? `${code}${sName ? ` - ${sName}` : ''} · [${a.address_type}] ${a.pic_name} - ${a.complete_address}${inactiveSuffix}`
                      : `[${a.address_type}] ${a.pic_name} - ${a.complete_address}${hasCodedSites ? ' (Tanpa Kode Site)' : ''}${inactiveSuffix}`;
                    return (
                      <option
                        key={a.id}
                        value={a.id}
                        disabled={hasCodedSites && !code && a.id !== initialAddressId}
                      >
                        {label}
                      </option>
                    );
                  })}
                </select>
                {hasCodedSites && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Pelanggan ini memiliki Kode Site; alamat baru tanpa kode site dinonaktifkan.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 2: RINCIAN BARANG */}
        <div className="card-modern p-6 md:p-8">
          <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-6">
            <h2 className="text-sm font-black text-slate-800 uppercase tracking-widest">
              2. Rincian Suku Cadang (Items)
            </h2>
          </div>
          <div className="space-y-4">
            {/* Header Tabel Virtual (Hanya Desktop XL) */}
            <div className="hidden xl:grid grid-cols-12 gap-3 px-4 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              <div className="col-span-2">Pilih Part Code</div>
              <div className="col-span-2">Deskripsi</div>
              <div className="col-span-1 text-center">Qty</div>
              <div className="col-span-2 text-right">Harga Satuan (Rp)</div>
              <div className="col-span-1 text-center">Disc %</div>
              <div className="col-span-1 text-right">Total</div>
              <div className="col-span-2">Keterangan</div>
              <div className="col-span-1 text-center">Aksi</div>
            </div>

            {/* List Barang */}
            <QuotationItemRows
              items={items}
              subcodesByProduct={subcodesByProduct}
              qtyVariant="text"
              openSearchIndex={openSearchIndex}
              highlightIndex={highlightIndex}
              setOpenSearchIndex={setOpenSearchIndex}
              setHighlightIndex={setHighlightIndex}
              setItems={setItems}
              getFilteredProducts={getFilteredProducts}
              handleProductSelect={handleProductSelect}
              updateItemField={updateItemField}
              updateDiscount={updateDiscount}
              updateProductField={updateProductField}
            />

            <div className="pt-2">
              <button
                type="button"
                onClick={() =>
                  setItems([
                    ...items,
                    {
                      product_id: "",
                      part_code: "",
                      part_name: "",
                      sub_code: "",
                      unit: "",
                      qty: 1,
                      unit_price: 0,
                      discount: 0,
                      discountRaw: "",
                      remark: "",
                      search: "",
                      _db_price: 0,
                      _db_remark: "",
                    },
                  ])
                }
                className="w-full md:w-auto border-2 border-dashed border-blue-300 text-blue-600 hover:bg-blue-50 font-bold px-6 py-3 rounded-xl transition-colors flex justify-center items-center gap-2 text-sm"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4v16m8-8H4"
                  />
                </svg>
                Tambah Baris Barang Baru
              </button>
            </div>
          </div>
        </div>

        {/* SECTION 3: FOOTER (Catatan & Grand Total) */}
        <div className="card-modern p-6 md:p-8 flex flex-col md:flex-row gap-8">
          <div className="flex-1 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-sm font-black text-slate-800 uppercase tracking-widest">
                3. Ketentuan Pengiriman &amp; Catatan
              </h2>
            </div>

            <div>
              <label
                htmlFor="edit-qo-franco"
                className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5"
              >
                Delivery Term (Franco)
              </label>
              <input
                id="edit-qo-franco"
                name="franco"
                type="text"
                list="edit-qo-franco-options"
                value={franco}
                onChange={(e) => setFranco(e.target.value)}
                placeholder="Pilih atau ketik Franco (mis. Franco Site)"
                className="input-modern"
              />
              <datalist id="edit-qo-franco-options">
                {FRANCO_SUGGESTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-qo-notes"
                className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider"
              >
                Catatan Penawaran (Notes)
              </label>
              <textarea
                id="edit-qo-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-modern resize-none"
                placeholder="Tuliskan Term of Payment, waktu pengiriman, dll..."
              />
            </div>
          </div>

          <div className="flex-[0.75] flex flex-col justify-between gap-4 border-t md:border-t-0 md:border-l border-slate-200 pt-6 md:pt-0 md:pl-8">
            <div className="space-y-3">
              <div className="w-full flex justify-between items-center gap-4">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Sub Total
                </span>
                <span className="text-sm font-bold text-slate-800 tabular-nums">
                  Rp {subTotal.toLocaleString("id-ID")}
                </span>
              </div>

              <div className="w-full flex justify-between items-center gap-4">
                <label
                  htmlFor="edit-qo-discount"
                  className="text-xs font-bold text-slate-600 uppercase tracking-wider"
                >
                  Diskon (Rp)
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-rose-600">Rp</span>
                  <input
                    id="edit-qo-discount"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={
                      discountNominal
                        ? discountNominal.toLocaleString("id-ID")
                        : ""
                    }
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      let num = digits ? parseInt(digits, 10) : 0;
                      if (num > subTotal) num = subTotal; // tidak boleh melebihi sub total
                      setDiscountNominal(num);
                    }}
                    className="w-36 bg-slate-50 border border-slate-200 focus:bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20 rounded-xl px-3 py-2 text-sm text-right font-bold text-rose-600 tabular-nums outline-none transition-all"
                  />
                </div>
              </div>

              <div className="w-full text-left md:text-right border-t border-slate-200 pt-4">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Grand Total
                </p>
                <p className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight tabular-nums">
                  <span className="text-blue-600 mr-1.5">Rp</span>
                  {grandTotal.toLocaleString("id-ID")}
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 text-white px-8 py-3.5 rounded-xl font-bold text-sm tracking-wide shadow-sm disabled:bg-slate-200 disabled:text-slate-500 transition-colors flex justify-center items-center gap-2"
            >
              {isSaving ? (
                <>
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  Menyimpan Perubahan...
                </>
              ) : (
                <>
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  Simpan Perubahan
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
