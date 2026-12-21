"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CreditCard, Eye, Plus, Receipt, X } from "lucide-react";
import type { Tables } from "@/lib/database.types";
import { fmtDateID, fmtRp } from "@/lib/format";
import { todayJakartaISO } from "@/lib/invoice-terms";
import { diffCalendarDays } from "@/lib/quotation-status";
import { InvoiceStatusBadge, StatusBadge } from "@/components/ui/status-badges";
import PageHeader from "@/components/ui/PageHeader";
import FilterBar from "@/components/ui/FilterBar";
import DataTable, { type DataTableColumnDef } from "@/components/ui/DataTable";
import { useToast } from "@/components/ui/Alert";
import Modal from "@/components/ui/Modal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { usePersistentFilters } from "@/lib/use-persistent-filters";
import {
  recordBulkPaymentAction,
  type BulkPaymentResult,
} from "./actions";

type InvoiceListRow = Tables<"invoices"> & {
  customers: Pick<Tables<"customers">, "company_name"> | null;
  sales_orders:
    | (Pick<Tables<"sales_orders">, "so_number"> & {
        customer_addresses?: Pick<
          Tables<"customer_addresses">,
          "site_code" | "site_name" | "complete_address"
        > | null;
      })
    | null;
  payments?: Pick<Tables<"payments">, "amount_paid">[] | null;
};

type InvoiceClientProps = {
  invoices: InvoiceListRow[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  customerOptions: { id: string; name: string }[];
  overdueCount: number;
  todayISO: string;
  canBulkPay?: boolean;
  canCreate?: boolean;
};

const INV_FILTER_DEFAULTS = {
  q: "",
  status: "All",
  customer: "",
  page: "1",
  pageSize: "25",
};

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

function shortPaymentCategory(cat: string | null): string | null {
  if (!cat) return null;
  const upper = cat.toUpperCase();
  if (upper.includes("CBD")) return "CBD";
  if (upper.includes("POD")) return "POD";
  return cat;
}

function getOverdueDays(inv: InvoiceListRow, todayISO: string): number {
  const statusLower = (inv.status || "").toLowerCase();
  if (
    statusLower === "paid" ||
    statusLower === "cancelled" ||
    statusLower === "canceled"
  ) {
    return 0;
  }
  if (!inv.due_date) return 0;
  const dueISO = String(inv.due_date).slice(0, 10);
  const diff = diffCalendarDays(todayISO, dueISO);
  return diff > 0 ? diff : 0;
}

export default function InvoiceClient({
  invoices,
  totalCount,
  pageIndex,
  pageSize,
  customerOptions,
  overdueCount,
  todayISO,
  canBulkPay = false,
  canCreate = false,
}: InvoiceClientProps) {
  const router = useRouter();
  const toast = useToast();
  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters("filters:invoices", INV_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter("q", searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const headerCheckboxRef = useRef<HTMLInputElement>(null);

  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);
  const [bulkDate, setBulkDate] = useState(() => todayJakartaISO());
  const [bulkMethod, setBulkMethod] = useState<string>("Transfer Bank");
  const [bulkRef, setBulkRef] = useState("");
  const [bulkAmounts, setBulkAmounts] = useState<Record<string, string>>({});
  const [bulkSummary, setBulkSummary] = useState<BulkPaymentResult | null>(
    null,
  );

  // Bersihkan ID terpilih yang sudah tidak lagi payable setelah data di-refresh / pindah halaman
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

  const selectableVisibleIds = useMemo(
    () => invoices.filter(isInvoicePayable).map((inv) => inv.id),
    [invoices],
  );

  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected =
    !allVisibleSelected &&
    selectableVisibleIds.some((id) => selectedIds.has(id));

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const selectedInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) => selectedIds.has(inv.id) && isInvoicePayable(inv),
      ),
    [invoices, selectedIds],
  );

  const toggleRowSelection = useCallback((inv: InvoiceListRow) => {
    if (!isInvoicePayable(inv)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(inv.id)) next.delete(inv.id);
      else next.add(inv.id);
      return next;
    });
  }, []);

  const toggleSelectAllVisible = useCallback(() => {
    if (selectableVisibleIds.length === 0) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of selectableVisibleIds) next.delete(id);
      } else {
        for (const id of selectableVisibleIds) next.add(id);
      }
      return next;
    });
  }, [allVisibleSelected, selectableVisibleIds]);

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

  const columns = useMemo<DataTableColumnDef<InvoiceListRow>[]>(() => {
    const cols: DataTableColumnDef<InvoiceListRow>[] = [];

    if (canBulkPay) {
      cols.push({
        id: "select",
        enableSorting: false,
        meta: { align: "center", headerClassName: "w-10", cellClassName: "w-10" },
        header: () => (
          <input
            ref={headerCheckboxRef}
            type="checkbox"
            checked={allVisibleSelected}
            disabled={selectableVisibleIds.length === 0}
            onChange={toggleSelectAllVisible}
            aria-label="Pilih semua invoice belum lunas yang sedang tampil"
            title="Pilih semua invoice belum lunas yang sedang tampil"
            className="w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          />
        ),
        cell: ({ row }) => {
          const inv = row.original;
          const payable = isInvoicePayable(inv);
          const isSelected = payable && selectedIds.has(inv.id);
          return (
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
              className="w-4 h-4 accent-emerald-600 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            />
          );
        },
      });
    }

    cols.push(
      {
        accessorKey: "invoice_number",
        header: "No. Invoice",
        cell: ({ row }) => {
          const inv = row.original;
          const isCancelled =
            inv.status?.toLowerCase() === "cancelled" ||
            inv.status?.toLowerCase() === "canceled";
          return (
            <div className="whitespace-nowrap">
              <Link
                href={`/dashboard/invoices/${inv.id}`}
                className={`font-mono text-xs font-semibold hover:underline ${
                  isCancelled
                    ? "text-slate-600 line-through"
                    : "text-blue-700"
                }`}
              >
                {inv.invoice_number}
              </Link>
              <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                SO: {inv.sales_orders?.so_number || "-"}
              </div>
            </div>
          );
        },
      },
      {
        id: "customer",
        header: "Pelanggan",
        accessorFn: (r) => r.customers?.company_name ?? "",
        cell: ({ row }) => (
          <span className="font-semibold text-slate-800 text-xs sm:text-sm">
            {row.original.customers?.company_name || (
              <span className="text-rose-500 italic font-normal">
                Klien Terhapus
              </span>
            )}
          </span>
        ),
      },
      {
        id: "site",
        header: "Site",
        enableSorting: false,
        meta: { align: "center" },
        cell: ({ row }) => {
          const addr = row.original.sales_orders?.customer_addresses;
          const code = addr?.site_code?.trim();
          if (!code) {
            return <span className="text-xs text-slate-600">-</span>;
          }
          return (
            <span
              title={addr?.site_name?.trim() || addr?.complete_address || code}
              className="inline-block font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded whitespace-nowrap"
            >
              {code}
            </span>
          );
        },
      },
      {
        accessorKey: "created_at",
        header: "Tgl Terbit",
        meta: { numeric: true },
        cell: ({ row }) => (
          <span className="text-xs text-slate-600 whitespace-nowrap">
            {row.original.created_at ? fmtDateID(row.original.created_at) : "-"}
          </span>
        ),
      },
      {
        accessorKey: "due_date",
        header: "Jatuh Tempo",
        meta: { numeric: true },
        cell: ({ row }) => {
          const inv = row.original;
          const overdueDays = getOverdueDays(inv, todayISO);
          return (
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                overdueDays > 0 ? "text-rose-700 font-semibold" : "text-slate-700"
              }`}
            >
              {inv.due_date ? fmtDateID(inv.due_date) : "-"}
            </span>
          );
        },
      },
      {
        id: "overdue_days",
        header: "Overdue",
        meta: { align: "center", numeric: true },
        accessorFn: (r) => getOverdueDays(r, todayISO),
        cell: ({ row }) => {
          const days = getOverdueDays(row.original, todayISO);
          if (days <= 0) {
            return <span className="text-xs text-slate-600">-</span>;
          }
          return (
            <StatusBadge tone="danger" className="tabular-nums font-bold">
              +{days} hr
            </StatusBadge>
          );
        },
      },
      {
        accessorKey: "payment_category",
        header: "Kategori",
        meta: { align: "center" },
        cell: ({ row }) => {
          const short = shortPaymentCategory(row.original.payment_category);
          if (!short) return <span className="text-xs text-slate-600">-</span>;
          return (
            <StatusBadge tone={short === "CBD" ? "info" : "neutral"}>
              {short}
            </StatusBadge>
          );
        },
      },
      {
        accessorKey: "grand_total",
        header: "Total Tagihan",
        meta: { align: "right", numeric: true },
        cell: ({ row }) => {
          const inv = row.original;
          const statusLower = inv.status?.toLowerCase();
          const isCancelled =
            statusLower === "cancelled" || statusLower === "canceled";
          const balanceDue = getInvoiceBalanceDue(inv);
          return (
            <div className="whitespace-nowrap">
              <span
                className={`font-bold ${
                  isCancelled
                    ? "line-through text-slate-600 font-normal"
                    : "text-slate-900"
                }`}
              >
                {fmtRp(inv.grand_total || 0)}
              </span>
              {statusLower === "partial" && balanceDue > 0 && (
                <div className="text-[11px] font-semibold text-amber-700">
                  Sisa: {fmtRp(balanceDue)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        meta: { align: "center" },
        cell: ({ row }) => (
          <InvoiceStatusBadge status={row.original.status || ""} />
        ),
      },
      {
        id: "actions",
        header: "Aksi",
        enableSorting: false,
        meta: { align: "center" },
        cell: ({ row }) => {
          const inv = row.original;
          const isCancelled =
            inv.status?.toLowerCase() === "cancelled" ||
            inv.status?.toLowerCase() === "canceled";
          return (
            <Link
              href={`/dashboard/invoices/${inv.id}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              {isCancelled ? "Lihat" : "Detail"}
            </Link>
          );
        },
      },
    );

    return cols;
  }, [
    allVisibleSelected,
    canBulkPay,
    selectableVisibleIds.length,
    selectedIds,
    todayISO,
    toggleRowSelection,
    toggleSelectAllVisible,
  ]);

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Invoice" },
        ]}
        title="Tagihan (Invoices)"
        subtitle="Pantau dan kelola penagihan pembayaran serta jatuh tempo pelanggan."
        badge={
          overdueCount > 0 ? (
            <StatusBadge tone="danger" className="font-bold tabular-nums">
              {overdueCount} Overdue
            </StatusBadge>
          ) : undefined
        }
        actions={
          <>
            {canBulkPay && selectedInvoices.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="btn-ghost text-xs"
              >
                <X className="w-3.5 h-3.5" />
                Batal Pilih
              </button>
            )}
            {canBulkPay && (
              <button
                type="button"
                onClick={handleOpenBulkModal}
                disabled={selectedInvoices.length === 0}
                className={
                  canCreate
                    ? "btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50 disabled:text-slate-600 disabled:border-slate-200"
                    : "btn-primary bg-emerald-600 hover:bg-emerald-700 text-xs"
                }
              >
                <CreditCard className="w-3.5 h-3.5" />
                Bayar yang Dipilih ({selectedInvoices.length})
              </button>
            )}
            {canCreate && (
              <Link
                href="/dashboard/invoices/create"
                className="btn-primary text-xs"
              >
                <Plus className="w-4 h-4" />
                Buat Invoice
              </Link>
            )}
          </>
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari No. Invoice, Nama Klien, atau No. SO..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft("");
          resetFilters();
        }}
      >
        <select
          aria-label="Filter Nama Perusahaan"
          value={filters.customer}
          onChange={(e) => setFilter("customer", e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500 max-w-[220px]"
        >
          <option value="">Semua Perusahaan</option>
          {customerOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Status Invoice"
          value={filters.status}
          onChange={(e) => setFilter("status", e.target.value)}
          className="bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
        >
          <option value="All">Semua Status</option>
          <option value="Paid">Sudah Lunas</option>
          <option value="Unpaid">Belum Bayar (Aktif)</option>
          <option value="Overdue">Overdue (Telat Bayar)</option>
          <option value="Cancelled">Dibatalkan</option>
        </select>
      </FilterBar>

      <DataTable
        data={invoices}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        minWidthClass="min-w-[1060px]"
        rowClassName={(inv) => {
          const s = inv.status?.toLowerCase();
          if (s === "cancelled" || s === "canceled") return "bg-slate-50/70 opacity-75";
          if (isInvoicePayable(inv) && selectedIds.has(inv.id)) {
            return "bg-emerald-50/40";
          }
          return "";
        }}
        emptyIcon={<Receipt className="w-5 h-5" />}
        emptyTitle="Tidak ada tagihan"
        emptyDescription={
          filters.status !== "All"
            ? `Tidak ada Invoice dengan status "${filters.status}" yang cocok.`
            : "Belum ada dokumen Invoice yang diterbitkan."
        }
      />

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
                <span className="block text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                  Berhasil Diproses
                </span>
                <span className="text-2xl font-bold text-emerald-800 tabular-nums">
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
                  className={`block text-[11px] font-bold uppercase tracking-wider ${
                    bulkSummary.failedCount > 0
                      ? "text-rose-700"
                      : "text-slate-500"
                  }`}
                >
                  Gagal / Dilewati
                </span>
                <span
                  className={`text-2xl font-bold tabular-nums ${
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
                <h3 className="text-xs font-bold text-rose-700 uppercase tracking-wider">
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
                className="btn-primary"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBulkSubmit} className="space-y-5">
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
                  className="input-modern mt-1"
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

            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              {/* Kartu Mobile (< sm) */}
              <div className="sm:hidden divide-y divide-slate-200">
                {selectedInvoices.map((inv) => {
                  const balanceDue = getInvoiceBalanceDue(inv);
                  const rawVal = bulkAmounts[inv.id] ?? "";
                  const numVal = parseAmountInput(rawVal);
                  const isZeroOrLess = numVal <= 0;
                  const isOverBalance = numVal > balanceDue;
                  const hasRowWarning = isZeroOrLess || isOverBalance;

                  return (
                    <div key={inv.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-blue-700">
                            {inv.invoice_number}
                          </div>
                          <div className="text-xs font-semibold text-slate-800 truncate">
                            {inv.customers?.company_name || "-"}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <span className="text-[11px] text-slate-600 block">
                            Sisa Tagihan
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {fmtRp(balanceDue)}
                          </span>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nominal Bayar (Rp)
                        </label>
                        <CurrencyInput
                          aria-label={`Nominal bayar untuk ${inv.invoice_number}`}
                          aria-invalid={hasRowWarning ? "true" : undefined}
                          value={rawVal}
                          onValueChange={(_num, digits) =>
                            setBulkAmounts((prev) => ({
                              ...prev,
                              [inv.id]: digits,
                            }))
                          }
                          prefixClassName="left-3 text-xs font-bold text-slate-600"
                          className={`w-full min-h-[44px] rounded-lg border px-3 py-2 pl-9 text-right text-sm font-bold outline-none transition-colors ${
                            hasRowWarning
                              ? "border-rose-400 bg-rose-50/40 text-rose-700 focus:border-rose-500"
                              : "border-slate-200 bg-white text-emerald-700 focus:border-emerald-500"
                          }`}
                        />
                        {isZeroOrLess ? (
                          <p className="text-xs font-semibold text-rose-700 text-right mt-1">
                            Harus lebih dari 0
                          </p>
                        ) : null}
                        {isOverBalance ? (
                          <p className="text-xs font-semibold text-rose-700 text-right mt-1">
                            Melebihi sisa tagihan (maks {fmtRp(balanceDue)})
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                <div className="p-3.5 bg-emerald-50/70 flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-xs font-bold text-emerald-900">
                    Total ({selectedInvoices.length} Invoice)
                  </span>
                  <span className="text-sm font-bold text-emerald-800">
                    {fmtRp(totalBulkAmount)}
                  </span>
                </div>
              </div>

              {/* Tabel Desktop (>= sm) */}
              <div
                tabIndex={0}
                role="region"
                aria-label="Daftar pembayaran invoice massal"
                className="hidden sm:block overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
              >
                <table className="erp-table min-w-[620px]">
                  <thead>
                    <tr>
                      <th>No. Invoice</th>
                      <th>Nama Perusahaan</th>
                      <th className="text-right">Sisa Tagihan</th>
                      <th className="text-right w-56">Nominal Bayar (Rp)</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {selectedInvoices.map((inv) => {
                      const balanceDue = getInvoiceBalanceDue(inv);
                      const rawVal = bulkAmounts[inv.id] ?? "";
                      const numVal = parseAmountInput(rawVal);
                      const isZeroOrLess = numVal <= 0;
                      const isOverBalance = numVal > balanceDue;
                      const hasRowWarning = isZeroOrLess || isOverBalance;

                      return (
                        <tr key={inv.id} className="align-top">
                          <td className="font-mono text-xs font-bold text-blue-700">
                            {inv.invoice_number}
                          </td>
                          <td className="text-xs font-semibold text-slate-800">
                            {inv.customers?.company_name || "-"}
                          </td>
                          <td className="text-xs font-bold text-slate-700 text-right whitespace-nowrap">
                            {fmtRp(balanceDue)}
                          </td>
                          <td>
                            <CurrencyInput
                              aria-label={`Nominal bayar untuk ${inv.invoice_number}`}
                              aria-invalid={hasRowWarning ? "true" : undefined}
                              value={rawVal}
                              onValueChange={(_num, digits) =>
                                setBulkAmounts((prev) => ({
                                  ...prev,
                                  [inv.id]: digits,
                                }))
                              }
                              prefixClassName="left-3 text-xs font-bold text-slate-600"
                              className={`w-full rounded-lg border px-3 py-1.5 pl-9 text-right text-xs font-bold outline-none transition-colors ${
                                hasRowWarning
                                  ? "border-rose-400 bg-rose-50/40 text-rose-700 focus:border-rose-500"
                                  : "border-slate-200 bg-white text-emerald-700 focus:border-emerald-500"
                              }`}
                            />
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
                  <tfoot className="bg-emerald-50/70 tabular-nums">
                    <tr>
                      <td
                        colSpan={3}
                        className="text-right text-xs font-bold text-emerald-900 uppercase"
                      >
                        Total Keseluruhan Pembayaran ({selectedInvoices.length}{" "}
                        Invoice)
                      </td>
                      <td className="text-right text-sm font-bold text-emerald-700 whitespace-nowrap">
                        {fmtRp(totalBulkAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-end gap-2.5">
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
                className="btn-primary bg-emerald-600 hover:bg-emerald-700"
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
