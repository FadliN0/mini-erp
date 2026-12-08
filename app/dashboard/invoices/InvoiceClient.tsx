"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Tables } from "@/lib/database.types";
import { fmtRp } from "@/lib/format";
import { todayJakartaISO } from "@/lib/invoice-terms";
import { InvoiceStatusBadge } from "@/components/ui/status-badges";
import { useToast } from "@/components/ui/Alert";
import Modal from "@/components/ui/Modal";
import { usePersistentFilters } from "@/lib/use-persistent-filters";
import {
  recordBulkPaymentAction,
  type BulkPaymentResult,
} from "./actions";

type InvoiceListRow = Tables<"invoices"> & {
  customers: Pick<Tables<"customers">, "company_name"> | null;
  sales_orders: Pick<Tables<"sales_orders">, "so_number"> | null;
  payments?: Pick<Tables<"payments">, "amount_paid">[] | null;
};

type InvoiceClientProps = {
  invoices: InvoiceListRow[];
  canBulkPay?: boolean;
};

const INV_FILTER_DEFAULTS = { q: "", status: "All", customer: "" };

const PAYMENT_METHOD_OPTIONS = [
  "Transfer Bank",
  "Tunai",
  "Giro / Cek",
] as const;

function getInvoiceBalanceDue(inv: InvoiceListRow): number {
  const grandTotal = Number(inv.grand_total || 0);
  const paidTotal = Array.isArray(inv.payments)
    ? inv.payments.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0)
    : Number(inv.amount_paid || 0);
  return Math.max(0, grandTotal - paidTotal);
}

function isInvoicePayable(inv: InvoiceListRow): boolean {
  const statusLower = (inv.status || "").toLowerCase();
  if (
    statusLower === "paid" ||
    statusLower === "cancelled" ||
    statusLower === "canceled"
  ) {
    return false;
  }
  return getInvoiceBalanceDue(inv) > 0;
}

export default function InvoiceClient({
  invoices,
  canBulkPay = false,
}: InvoiceClientProps) {
  const router = useRouter();
  const toast = useToast();
  const { filters, setFilter, resetFilters, hasActiveFilters } =
    usePersistentFilters("filters:invoices", INV_FILTER_DEFAULTS);
  const loading = false;

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  const mobileSelectAllRef = useRef<HTMLInputElement>(null);

  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);
  const [bulkDate, setBulkDate] = useState(() => todayJakartaISO());
  const [bulkMethod, setBulkMethod] = useState<string>("Transfer Bank");
  const [bulkRef, setBulkRef] = useState("");
  const [bulkAmounts, setBulkAmounts] = useState<Record<string, string>>({});
  const [bulkSummary, setBulkSummary] = useState<BulkPaymentResult | null>(
    null,
  );

  // Bersihkan ID terpilih yang sudah tidak lagi payable setelah data di-refresh
  useEffect(() => {
    const payableIdSet = new Set(
      invoices.filter(isInvoicePayable).map((inv) => inv.id),
    );
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (payableIdSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [invoices]);

  const customerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const inv of invoices) {
      if (inv.customer_id && inv.customers?.company_name) {
        map.set(inv.customer_id, inv.customers.company_name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [invoices]);

  // Logika Pencarian & Filter Gabungan
  const searchLower = filters.q.trim().toLowerCase();
  const filteredInvoices = invoices.filter((inv) => {
    const matchSearch =
      !searchLower ||
      inv.invoice_number?.toLowerCase().includes(searchLower) ||
      (inv.customers?.company_name &&
        inv.customers.company_name.toLowerCase().includes(searchLower)) ||
      (inv.sales_orders?.so_number &&
        inv.sales_orders.so_number.toLowerCase().includes(searchLower));

    if (!matchSearch) return false;
    if (filters.customer && inv.customer_id !== filters.customer) return false;

    const statusLower = inv.status?.toLowerCase();
    const isCancelled =
      statusLower === "cancelled" || statusLower === "canceled";
    const isPaid = statusLower === "paid";
    const isOverdue =
      new Date(inv.due_date) < new Date() && !isPaid && !isCancelled;
    const isUnpaid = !isPaid && !isCancelled && !isOverdue;

    if (filters.status === "Overdue") return isOverdue;
    if (filters.status === "Paid") return isPaid;
    if (filters.status === "Unpaid") return isUnpaid;
    if (filters.status === "Cancelled") return isCancelled;

    return true;
  });

  const selectableFilteredIds = useMemo(
    () => filteredInvoices.filter(isInvoicePayable).map((inv) => inv.id),
    [filteredInvoices],
  );

  const allVisibleSelected =
    selectableFilteredIds.length > 0 &&
    selectableFilteredIds.every((id) => selectedIds.has(id));
  const someVisibleSelected =
    !allVisibleSelected &&
    selectableFilteredIds.some((id) => selectedIds.has(id));

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = someVisibleSelected;
    }
    if (mobileSelectAllRef.current) {
      mobileSelectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const selectedInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) => selectedIds.has(inv.id) && isInvoicePayable(inv),
      ),
    [invoices, selectedIds],
  );

  const toggleRowSelection = (inv: InvoiceListRow) => {
    if (!isInvoicePayable(inv)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(inv.id)) {
        next.delete(inv.id);
      } else {
        next.add(inv.id);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (selectableFilteredIds.length === 0) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of selectableFilteredIds) {
          next.delete(id);
        }
      } else {
        for (const id of selectableFilteredIds) {
          next.add(id);
        }
      }
      return next;
    });
  };

  const handleOpenBulkModal = () => {
    if (selectedInvoices.length === 0) return;
    const initialAmounts: Record<string, string> = {};
    for (const inv of selectedInvoices) {
      initialAmounts[inv.id] = String(getInvoiceBalanceDue(inv));
    }
    setBulkDate(todayJakartaISO());
    setBulkMethod("Transfer Bank");
    setBulkRef("");
    setBulkAmounts(initialAmounts);
    setBulkSummary(null);
    setIsBulkModalOpen(true);
  };

  const parseAmountInput = (raw: string | undefined): number => {
    if (!raw || !raw.trim()) return 0;
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
  };

  const totalBulkAmount = useMemo(
    () =>
      selectedInvoices.reduce(
        (sum, inv) => sum + Math.max(0, parseAmountInput(bulkAmounts[inv.id])),
        0,
      ),
    [bulkAmounts, selectedInvoices],
  );

  const handleBulkSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (selectedInvoices.length === 0) return;
    if (!bulkDate.trim()) {
      toast.warning("Tanggal pembayaran wajib diisi.");
      return;
    }

    setIsSubmittingBulk(true);
    try {
      const result = await recordBulkPaymentAction({
        paymentDate: bulkDate,
        paymentMethod: bulkMethod,
        referenceNumber: bulkRef.trim() || null,
        items: selectedInvoices.map((inv) => ({
          invoiceId: inv.id,
          amountPaid: parseAmountInput(bulkAmounts[inv.id]),
        })),
      });

      if (!result.success) {
        toast.error(
          result.error || "Gagal memproses pembayaran massal.",
          "Akses Ditolak / Error",
        );
        return;
      }

      // Kosongkan pilihan & segarkan daftar sesuai spesifikasi
      setSelectedIds(new Set());
      router.refresh();

      if (result.failedCount === 0) {
        toast.success(
          `Berhasil mencatat pembayaran untuk ${result.succeededCount} invoice.`,
          "Pembayaran Massal Berhasil",
        );
        setBulkSummary(result);
      } else if (result.succeededCount > 0) {
        toast.warning(
          `${result.succeededCount} invoice berhasil dibayar, ${result.failedCount} invoice gagal/dilewati.`,
          "Selesai Sebagian",
        );
        setBulkSummary(result);
      } else {
        toast.error(
          `Semua ${result.failedCount} invoice gagal/dilewati. Periksa alasan di ringkasan.`,
          "Pembayaran Ditolak",
        );
        setBulkSummary(result);
      }
    } catch {
      toast.error("Terjadi kesalahan saat memproses pembayaran massal.", "Error");
    } finally {
      setIsSubmittingBulk(false);
    }
  };

  const overdueCount = invoices.filter((inv) => {
    const statusLower = inv.status?.toLowerCase();
    return (
      new Date(inv.due_date) < new Date() &&
      statusLower !== "paid" &&
      statusLower !== "cancelled" &&
      statusLower !== "canceled"
    );
  }).length;

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10 animate-in fade-in duration-500">
      {/* HEADER ELEGAN */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-xl sm:text-2xl font-black text-slate-800">
              Tagihan (Invoices)
            </h1>
            {overdueCount > 0 && (
              <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider animate-pulse border border-rose-200 shadow-sm whitespace-nowrap">
                {overdueCount} Overdue!
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Pantau dan kelola penagihan pembayaran ke pelanggan.
          </p>
        </div>

        {canBulkPay && (
          <div className="flex items-center gap-2 shrink-0">
            {selectedInvoices.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                title="Batal Pilih"
                aria-label="Batal Pilih"
                className="w-10 h-10 lg:w-auto lg:h-auto lg:px-3 lg:py-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors inline-flex items-center justify-center shrink-0 whitespace-nowrap"
              >
                <svg className="w-4 h-4 lg:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                <span className="hidden lg:inline">Batal Pilih</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenBulkModal}
              disabled={selectedInvoices.length === 0}
              title={`Bayar yang Dipilih (${selectedInvoices.length})`}
              aria-label={`Bayar yang Dipilih (${selectedInvoices.length})`}
              className="relative inline-flex items-center justify-center w-10 h-10 p-0 gap-0 lg:w-auto lg:h-auto lg:px-5 lg:py-2.5 lg:gap-2 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20 transition-all disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
            >
              <svg
                className="w-4 h-4 shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                />
              </svg>
              {selectedInvoices.length > 0 && (
                <span className="lg:hidden absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-slate-900 text-white text-[10px] font-black flex items-center justify-center">
                  {selectedInvoices.length}
                </span>
              )}
              <span className="hidden lg:inline">
                Bayar yang Dipilih ({selectedInvoices.length})
              </span>
            </button>
          </div>
        )}
      </div>

      {/* ── BAR PENCARIAN & FILTER ── */}
      <div className="card-modern p-4 grid grid-cols-1 sm:grid-cols-2 xl:flex xl:flex-row gap-3">
        {/* Kolom Pencarian */}
        <div className="relative sm:col-span-2 xl:flex-1 min-w-0">
          <input
            type="text"
            placeholder="Cari No. Invoice, Nama Klien, atau No. SO..."
            className="input-modern pl-10 focus:ring-purple-500/20 focus:border-purple-500 w-full"
            value={filters.q}
            onChange={(e) => setFilter("q", e.target.value)}
          />
          <svg
            className="w-5 h-5 absolute left-3 top-3.5 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>

        {/* Dropdown Filter Perusahaan */}
        <div className="min-w-0 xl:w-64 xl:shrink-0">
          <select
            aria-label="Filter Nama Perusahaan"
            value={filters.customer}
            onChange={(e) => setFilter("customer", e.target.value)}
            className="input-modern w-full font-semibold text-slate-700 bg-slate-50 focus:ring-purple-500/20 focus:border-purple-500"
          >
            <option value="">Semua Perusahaan</option>
            {customerOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Dropdown Filter Status */}
        <div className="min-w-0 xl:w-60 xl:shrink-0">
          <select
            aria-label="Filter Status Invoice"
            value={filters.status}
            onChange={(e) => setFilter("status", e.target.value)}
            className="input-modern w-full font-bold text-slate-600 bg-slate-50 cursor-pointer focus:ring-purple-500/20 focus:border-purple-500 appearance-none bg-no-repeat bg-[right_12px_center]"
            style={{
              backgroundImage: `url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%2364748B%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E")`,
              backgroundSize: "12px",
            }}
          >
            <option value="All">📋 Tampilkan Semua Status</option>
            <option value="Paid">✅ Sudah Lunas</option>
            <option value="Unpaid">⏳ Belum Bayar (Aktif)</option>
            <option value="Overdue">🚨 OVERDUE (Telat Bayar)</option>
            <option value="Cancelled">🚫 Dibatalkan</option>{" "}
            {/* [TAMBAHAN CANCEL INVOICE] */}
          </select>
        </div>

        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="sm:col-span-2 xl:w-auto px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          Reset Filter
        </button>
      </div>

      {loading ? (
        <div className="p-10 flex flex-col items-center justify-center gap-4">
          <div className="w-10 h-10 border-4 border-slate-200 border-t-purple-600 rounded-full animate-spin"></div>
          <p className="text-slate-400 font-bold animate-pulse">
            Memuat data penagihan...
          </p>
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="card-modern p-16 text-center flex flex-col items-center justify-center border-dashed border-2">
          <svg
            className="w-16 h-16 text-slate-300 mb-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          <h3 className="text-lg font-bold text-slate-700">
            Tidak ada tagihan
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            {filters.status !== "All"
              ? `Tidak ada Invoice dengan status "${filters.status}" yang cocok.`
              : "Belum ada dokumen Invoice yang diterbitkan."}
          </p>
        </div>
      ) : (
        <>
          {/* ==========================================
              TAMPILAN DESKTOP (TABEL)
              ========================================== */}
          <div className="hidden md:block card-modern overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1040px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  {canBulkPay && (
                    <th className="p-4 w-12 text-center">
                      <input
                        ref={headerCheckboxRef}
                        type="checkbox"
                        checked={allVisibleSelected}
                        disabled={selectableFilteredIds.length === 0}
                        onChange={toggleSelectAllVisible}
                        aria-label="Pilih semua invoice belum lunas yang sedang tampil"
                        title="Pilih semua invoice belum lunas yang sedang tampil"
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-emerald-600 focus-visible:outline-offset-2"
                      />
                    </th>
                  )}
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase">
                    No. Invoice
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase">
                    Pelanggan (B2B)
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase">
                    Jatuh Tempo
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase text-right">
                    Total Tagihan
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase text-center">
                    Status
                  </th>
                  <th className="p-4 text-xs font-bold text-slate-500 uppercase text-center w-32">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.map((inv) => {
                  const statusLower = inv.status?.toLowerCase();
                  const isCancelled =
                    statusLower === "cancelled" || statusLower === "canceled";
                  const isOverdue =
                    new Date(inv.due_date) < new Date() &&
                    statusLower !== "paid" &&
                    !isCancelled;
                  const payable = isInvoicePayable(inv);
                  const isSelected = payable && selectedIds.has(inv.id);
                  const balanceDue = getInvoiceBalanceDue(inv);

                  return (
                    <tr
                      key={inv.id}
                      className={`transition-colors group ${
                        isCancelled
                          ? "bg-slate-50 opacity-70"
                          : isSelected
                            ? "bg-emerald-50/40 hover:bg-emerald-50/70"
                            : "hover:bg-purple-50/30"
                      }`}
                    >
                      {canBulkPay && (
                        <td className="p-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!payable}
                            onChange={() => toggleRowSelection(inv)}
                            aria-label={`Pilih invoice ${inv.invoice_number}`}
                            title={
                              payable
                                ? `Pilih invoice ${inv.invoice_number}`
                                : "Invoice Lunas atau Dibatalkan tidak dapat dipilih"
                            }
                            className="w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-emerald-600 focus-visible:outline-offset-2"
                          />
                        </td>
                      )}
                      <td className="p-4">
                        <div
                          className={`font-mono text-sm font-bold ${isCancelled ? "text-slate-500 line-through" : "text-purple-700"}`}
                        >
                          {inv.invoice_number}
                        </div>
                        <div className="inline-block bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-mono font-bold text-slate-500 mt-1 shadow-sm">
                          Ref SO: {inv.sales_orders?.so_number || "-"}
                        </div>
                      </td>
                      <td className="p-4 text-sm font-black text-slate-800 uppercase">
                        {inv.customers?.company_name || (
                          <span className="text-rose-400 italic">
                            Klien Terhapus
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        <div
                          className={`text-sm font-bold ${isOverdue ? "text-rose-600" : "text-slate-700"}`}
                        >
                          {new Date(inv.due_date).toLocaleDateString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </div>
                        {isOverdue && (
                          <div className="text-[10px] text-rose-500 font-black uppercase mt-0.5 tracking-widest animate-pulse">
                            Overdue!
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-sm text-slate-900 text-right font-black">
                        {/* [TAMBAHAN CANCEL INVOICE] Coret angka total jika batal */}
                        <span
                          className={
                            isCancelled
                              ? "line-through text-slate-400 font-medium"
                              : ""
                          }
                        >
                          {fmtRp(inv.grand_total || 0)}
                        </span>
                        {statusLower === "partial" && balanceDue > 0 && (
                          <div className="text-[11px] font-bold text-amber-700 mt-0.5">
                            Sisa: {fmtRp(balanceDue)}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <InvoiceStatusBadge status={inv.status || ""} />
                      </td>
                      <td className="p-4 text-center">
                        <Link
                          href={`/dashboard/invoices/${inv.id}`}
                          className="text-xs font-bold text-purple-600 hover:text-purple-800 bg-purple-50 hover:bg-purple-100 px-3 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5"
                        >
                          <svg
                            className="w-3.5 h-3.5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                            />
                          </svg>
                          {isCancelled ? "Lihat" : "Buka Detail"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* ==========================================
              TAMPILAN MOBILE (KARTU)
              ========================================== */}
          <div className="md:hidden space-y-4">
            {canBulkPay && selectableFilteredIds.length > 0 && (
              <label className="card-modern px-4 py-3 flex items-center gap-3 cursor-pointer">
                <input
                  ref={mobileSelectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-700">
                  Pilih Semua yang Dapat Dibayar ({selectableFilteredIds.length})
                </span>
              </label>
            )}

            {filteredInvoices.map((inv) => {
              const statusLower = inv.status?.toLowerCase();
              const isCancelled =
                statusLower === "cancelled" || statusLower === "canceled";
              const isOverdue =
                new Date(inv.due_date) < new Date() &&
                statusLower !== "paid" &&
                !isCancelled;
              const payable = isInvoicePayable(inv);
              const isSelected = payable && selectedIds.has(inv.id);
              const balanceDue = getInvoiceBalanceDue(inv);

              return (
                <div
                  key={inv.id}
                  className={`card-modern p-5 flex flex-col gap-3 relative border-l-4 ${
                    isSelected
                      ? "border-l-emerald-500 bg-emerald-50/20"
                      : isOverdue
                        ? "border-l-rose-500 bg-rose-50/10"
                        : isCancelled
                          ? "border-l-slate-400 bg-slate-50"
                          : "border-l-purple-500"
                  }`}
                >
                  <div className="flex justify-between items-start border-b border-slate-100 pb-3">
                    <div className="flex items-start gap-3">
                      {canBulkPay && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={!payable}
                          onChange={() => toggleRowSelection(inv)}
                          aria-label={`Pilih invoice ${inv.invoice_number}`}
                          className="mt-1 w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        />
                      )}
                      <div>
                        <div
                          className={`font-mono text-sm font-bold ${isCancelled ? "text-slate-500 line-through" : "text-purple-700"}`}
                        >
                          {inv.invoice_number}
                        </div>
                        <div className="text-[10px] font-bold text-slate-400 mt-1">
                          Jatuh Tempo:
                        </div>
                        <div
                          className={`text-xs font-bold ${isOverdue ? "text-rose-600" : "text-slate-600"}`}
                        >
                          {new Date(inv.due_date).toLocaleDateString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                          {isOverdue && (
                            <span className="ml-2 text-[10px] text-rose-500 uppercase tracking-widest animate-pulse">
                              Overdue!
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <InvoiceStatusBadge status={inv.status || ""} />
                  </div>

                  <div>
                    <h3 className="text-sm font-black text-slate-800 uppercase mb-1">
                      {inv.customers?.company_name || (
                        <span className="text-rose-400 italic">
                          Klien Terhapus
                        </span>
                      )}
                    </h3>
                    <div className="inline-block bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-mono font-bold text-slate-600 mb-2">
                      Ref SO: {inv.sales_orders?.so_number || "-"}
                    </div>
                    {/* [TAMBAHAN CANCEL INVOICE] Coret angka total di mobile juga */}
                    <div
                      className={`text-lg font-black ${isCancelled ? "text-slate-400 line-through" : "text-slate-900"}`}
                    >
                      {fmtRp(inv.grand_total || 0)}
                    </div>
                    {statusLower === "partial" && balanceDue > 0 && (
                      <div className="text-xs font-bold text-amber-700 mt-0.5">
                        Sisa Tagihan: {fmtRp(balanceDue)}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-1">
                    <Link
                      href={`/dashboard/invoices/${inv.id}`}
                      className={`w-full text-center text-xs font-bold px-4 py-3 rounded-xl transition-colors block ${isCancelled ? "text-slate-600 bg-slate-200 hover:bg-slate-300" : "text-purple-700 bg-purple-50 hover:bg-purple-100"}`}
                    >
                      {isCancelled
                        ? "Lihat Detail"
                        : "Buka & Proses Pembayaran"}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── MODAL INPUT PEMBAYARAN MASSAL ── */}
      <Modal
        isOpen={isBulkModalOpen}
        onClose={() => {
          if (!isSubmittingBulk) {
            setIsBulkModalOpen(false);
            setBulkSummary(null);
          }
        }}
        title={
          bulkSummary
            ? "Ringkasan Hasil Pembayaran Massal"
            : `Input Pembayaran Massal (${selectedInvoices.length} Invoice)`
        }
        maxWidthClass="md:max-w-4xl"
      >
        {bulkSummary ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="block text-[11px] font-black text-emerald-700 uppercase tracking-wider">
                  Berhasil Diproses
                </span>
                <span className="text-2xl font-black text-emerald-800">
                  {bulkSummary.succeededCount} Invoice
                </span>
              </div>
              <div
                className={`p-4 rounded-xl border ${
                  bulkSummary.failedCount > 0
                    ? "bg-rose-50 border-rose-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <span
                  className={`block text-[11px] font-black uppercase tracking-wider ${
                    bulkSummary.failedCount > 0
                      ? "text-rose-700"
                      : "text-slate-500"
                  }`}
                >
                  Gagal / Dilewati
                </span>
                <span
                  className={`text-2xl font-black ${
                    bulkSummary.failedCount > 0
                      ? "text-rose-800"
                      : "text-slate-700"
                  }`}
                >
                  {bulkSummary.failedCount} Invoice
                </span>
              </div>
            </div>

            {bulkSummary.failures.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-black text-rose-700 uppercase tracking-wider">
                  Rincian Invoice yang Gagal / Dilewati
                </h3>
                <div className="border border-rose-200 rounded-xl overflow-hidden bg-white divide-y divide-rose-100">
                  {bulkSummary.failures.map((f, idx) => (
                    <div
                      key={`${f.invoiceId}-${idx}`}
                      className="p-3.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5"
                    >
                      <div>
                        <span className="font-mono font-bold text-slate-900">
                          {f.invoiceNumber}
                        </span>
                        <span className="text-slate-500 font-semibold ml-2 uppercase">
                          {f.companyName}
                        </span>
                      </div>
                      <span className="text-rose-700 font-semibold">
                        {f.reason}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsBulkModalOpen(false);
                  setBulkSummary(null);
                }}
                className="bg-slate-800 hover:bg-slate-900 text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBulkSubmit} className="space-y-5">
            {/* Field Bersama: Tanggal, Metode, No. Referensi */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white p-4 rounded-xl border border-slate-200">
              <div>
                <label htmlFor="bulk-pay-date" className="label-modern">
                  Tanggal Pembayaran *
                </label>
                <input
                  id="bulk-pay-date"
                  name="paymentDate"
                  type="date"
                  required
                  value={bulkDate}
                  onChange={(e) => setBulkDate(e.target.value)}
                  className="input-modern mt-1"
                />
              </div>

              <div>
                <label htmlFor="bulk-pay-method" className="label-modern">
                  Metode Pembayaran *
                </label>
                <select
                  id="bulk-pay-method"
                  name="paymentMethod"
                  required
                  value={bulkMethod}
                  onChange={(e) => setBulkMethod(e.target.value)}
                  className="input-modern font-bold mt-1"
                >
                  {PAYMENT_METHOD_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bulk-pay-ref" className="label-modern">
                  No. Referensi Bank (Opsional)
                </label>
                <input
                  id="bulk-pay-ref"
                  name="referenceNumber"
                  type="text"
                  value={bulkRef}
                  onChange={(e) => setBulkRef(e.target.value)}
                  placeholder="Mis: TRF-BCA-01"
                  className="input-modern mt-1"
                />
              </div>
            </div>

            {/* Tabel Ringkasan per Invoice Terpilih */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[620px]">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 text-[11px] font-bold text-slate-500 uppercase">
                        No. Invoice
                      </th>
                      <th className="py-3 px-4 text-[11px] font-bold text-slate-500 uppercase">
                        Nama Perusahaan
                      </th>
                      <th className="py-3 px-4 text-[11px] font-bold text-slate-500 uppercase text-right">
                        Sisa Tagihan
                      </th>
                      <th className="py-3 px-4 text-[11px] font-bold text-slate-500 uppercase text-right w-56">
                        Nominal Bayar (Rp)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedInvoices.map((inv) => {
                      const balanceDue = getInvoiceBalanceDue(inv);
                      const rawVal = bulkAmounts[inv.id] ?? "";
                      const numVal = parseAmountInput(rawVal);
                      const isZeroOrLess = numVal <= 0;
                      const isOverBalance = numVal > balanceDue;
                      const hasRowWarning = isZeroOrLess || isOverBalance;

                      return (
                        <tr key={inv.id} className="align-top">
                          <td className="py-3 px-4 font-mono text-xs font-bold text-purple-700">
                            {inv.invoice_number}
                          </td>
                          <td className="py-3 px-4 text-xs font-bold text-slate-800 uppercase">
                            {inv.customers?.company_name || "-"}
                          </td>
                          <td className="py-3 px-4 text-xs font-black text-slate-700 text-right whitespace-nowrap">
                            {fmtRp(balanceDue)}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="relative">
                              <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">
                                Rp
                              </span>
                              <input
                                type="number"
                                step="any"
                                aria-label={`Nominal bayar untuk ${inv.invoice_number}`}
                                aria-invalid={hasRowWarning ? "true" : undefined}
                                value={rawVal}
                                onChange={(e) =>
                                  setBulkAmounts((prev) => ({
                                    ...prev,
                                    [inv.id]: e.target.value,
                                  }))
                                }
                                className={`w-full rounded-lg border px-3 py-2 pl-9 text-right text-xs font-black outline-none transition-colors ${
                                  hasRowWarning
                                    ? "border-rose-400 bg-rose-50/40 text-rose-700 focus:border-rose-500"
                                    : "border-slate-200 bg-white text-emerald-700 focus:border-emerald-500"
                                }`}
                              />
                            </div>
                            {isZeroOrLess && (
                              <p className="text-[10px] font-semibold text-rose-600 text-right mt-1">
                                Harus lebih dari 0
                              </p>
                            )}
                            {isOverBalance && (
                              <p className="text-[10px] font-semibold text-rose-600 text-right mt-1">
                                Melebihi sisa tagihan (maks {fmtRp(balanceDue)})
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-emerald-50/70 border-t-2 border-emerald-200">
                    <tr>
                      <td
                        colSpan={3}
                        className="py-3.5 px-4 text-right text-xs font-black text-emerald-900 uppercase tracking-wider"
                      >
                        Total Keseluruhan Pembayaran ({selectedInvoices.length}{" "}
                        Invoice)
                      </td>
                      <td className="py-3.5 px-4 text-right text-base font-black text-emerald-700 whitespace-nowrap">
                        {fmtRp(totalBulkAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                disabled={isSubmittingBulk}
                onClick={() => setIsBulkModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingBulk || selectedInvoices.length === 0}
                className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:bg-emerald-300 transition-colors"
              >
                {isSubmittingBulk
                  ? "Memproses Pembayaran..."
                  : "Simpan Pembayaran Massal"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
