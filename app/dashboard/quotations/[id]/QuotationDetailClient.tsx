"use client";
import { useState } from "react";
import Link from "next/link";
import {
  updateQuotationStatusAction,
  generateSalesOrderAction,
  cancelQuotationAction,
  reactivateQuotationAction,
  updateQuotationDatesSuperAdminAction,
} from "./actions";
import { getErrorMessage } from "@/lib/errors";
import { fmtDateID } from "@/lib/format";
import { todayJakartaISO } from "@/lib/invoice-terms";
import { getQuotationStaleInfo, isQuotationCancelled } from "@/lib/quotation-status";
import { QuotationStaleBadge } from "@/components/ui/status-badges";
import Modal from "@/components/ui/Modal";
import type { Tables } from "@/lib/database.types";
import QuotationPrintSheet from "./QuotationPrintSheet";
import { useToast } from "@/components/ui/Alert";

/* ─── Konfigurasi Pagination Pintar ─── */
export const ROWS_FULL_PAGE = 12; // Kapasitas halaman penuh (tanpa Total, Note & TTD)
export const ROWS_LAST_PAGE = 8;  // Kapasitas halaman terakhir (dengan Total, Note & TTD)

function paginateItems<T>(list: T[]): T[][] {
  if (list.length === 0) return [[]];
  if (list.length <= ROWS_LAST_PAGE) return [list];

  const result: T[][] = [];
  let remaining = [...list];

  while (remaining.length > 0) {
    if (remaining.length <= ROWS_LAST_PAGE) {
      result.push(remaining);
      break;
    }
    // Jika sisa item tanggung (misal 9 - 12 item), sisakan 2 item untuk halaman berikutnya
    // agar halaman terakhir tidak hanya berisi Total & Tanda Tangan sendirian
    if (remaining.length <= ROWS_FULL_PAGE) {
      const takeCount = remaining.length - 2;
      result.push(remaining.slice(0, takeCount));
      remaining = remaining.slice(takeCount);
    } else {
      result.push(remaining.slice(0, ROWS_FULL_PAGE));
      remaining = remaining.slice(ROWS_FULL_PAGE);
    }
  }
  return result;
}


export type QuotationItemWithProduct = Tables<"quotation_items"> & {
  products: Tables<"products"> | null;
};

type ExistingSO = Pick<Tables<"sales_orders">, "id" | "so_number">;

type QuotationDetailClientProps = {
  id: string;
  initialQuotation: Tables<"quotations">;
  customer: Tables<"customers"> | null;
  address: Tables<"customer_addresses"> | null;
  items: QuotationItemWithProduct[];
  initialExistingSO: ExistingSO | null;
  signatureUrl?: string | null;
  userRole?: string | null;
};

export default function QuotationDetailClient({
  id,
  initialQuotation,
  customer,
  address,
  items,
  initialExistingSO,
  signatureUrl,
  userRole = null,
}: QuotationDetailClientProps) {
  const toast = useToast();
  const [quotation, setQuotation] = useState<Tables<"quotations">>(initialQuotation);
  const [existingSO, setExistingSO] = useState<ExistingSO | null>(initialExistingSO);

  const isSuperAdmin = userRole === "superadmin";
  const canOperateAdmin = userRole === "admin" || isSuperAdmin;
  const canCancelOrReactivate =
    userRole === "admin" || userRole === "atasan" || isSuperAdmin;
  const isCancelled = isQuotationCancelled(quotation.status);
  const staleInfo = getQuotationStaleInfo(quotation);

  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [editCreatedDate, setEditCreatedDate] = useState(
    quotation.created_at ? todayJakartaISO(new Date(quotation.created_at)) : todayJakartaISO(),
  );
  const [editValidUntil, setEditValidUntil] = useState(
    quotation.valid_until ? String(quotation.valid_until).slice(0, 10) : "",
  );
  const [isSavingDates, setIsSavingDates] = useState(false);

  const handleOpenDateModal = () => {
    setEditCreatedDate(
      quotation.created_at ? todayJakartaISO(new Date(quotation.created_at)) : todayJakartaISO(),
    );
    setEditValidUntil(
      quotation.valid_until ? String(quotation.valid_until).slice(0, 10) : "",
    );
    setIsDateModalOpen(true);
  };

  const handleSaveDates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setIsSavingDates(true);
    try {
      const res = await updateQuotationDatesSuperAdminAction(id, {
        createdDate: editCreatedDate,
        validUntil: editValidUntil || null,
      });
      if (!res.success) throw new Error(res.error);
      setQuotation({
        ...quotation,
        created_at: res.created_at,
        valid_until: res.valid_until,
      });
      setIsDateModalOpen(false);
      toast.success("Tanggal penawaran berhasil dikoreksi.", "Sukses");
    } catch (error) {
      toast.error(`Gagal mengoreksi tanggal: ${getErrorMessage(error)}`);
    } finally {
      setIsSavingDates(false);
    }
  };

  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReasonInput, setCancelReasonInput] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [isReactivating, setIsReactivating] = useState(false);

  const subTotal = (items || []).reduce(
    (sum: number, i) => sum + (i.total_price || 0),
    0,
  );
  const discountAmount = Math.max(
    0,
    Math.round(subTotal - (initialQuotation?.grand_total || 0)),
  );

  const [isCreatingSO, setIsCreatingSO] = useState(false);
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [poInput, setPoInput] = useState("");

  const handleUpdateStatus = async (newStatus: string) => {
    if (existingSO) {
      toast.warning("Dokumen ini sudah terkunci karena Sales Order telah diterbitkan.");
      return;
    }
    const res = await updateQuotationStatusAction(id, newStatus);
    if (res.success) setQuotation({ ...quotation, status: newStatus });
  };

  const handlePrint = () => {
    if (isCancelled) {
      toast.warning("Quotation berstatus Batal tidak dapat dicetak.");
      return;
    }
    window.print();
    if (quotation.status === "Draft" && canOperateAdmin) {
      handleUpdateStatus("Sent");
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCancelling(true);
    try {
      const res = await cancelQuotationAction(id, cancelReasonInput);
      if (!res.success) throw new Error(res.error);
      setQuotation({
        ...quotation,
        status: "Cancelled",
        cancel_reason: res.cancel_reason,
        cancelled_at: res.cancelled_at,
      });
      setIsCancelModalOpen(false);
      setCancelReasonInput("");
      toast.success("Quotation berhasil ditandai Batal.", "Sukses");
    } catch (error) {
      toast.error(`Gagal membatalkan Quotation: ${getErrorMessage(error)}`);
    } finally {
      setIsCancelling(false);
    }
  };

  const handleReactivate = async () => {
    if (
      !window.confirm(
        "Aktifkan kembali Quotation ini ke status Draft?",
      )
    ) {
      return;
    }
    setIsReactivating(true);
    try {
      const res = await reactivateQuotationAction(id);
      if (!res.success) throw new Error(res.error);
      setQuotation({
        ...quotation,
        status: "Draft",
        cancel_reason: null,
        cancelled_at: null,
      });
      toast.success("Quotation diaktifkan kembali ke status Draft.", "Sukses");
    } catch (error) {
      toast.error(`Gagal mengaktifkan kembali: ${getErrorMessage(error)}`);
    } finally {
      setIsReactivating(false);
    }
  };


  const handleCreateSO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poInput.trim()) {
      toast.warning("Nomor PO dari klien wajib diisi!");
      return;
    }
    setIsCreatingSO(true);
    try {
      const itemsPayload = items.map((i) => ({
        product_id: i.product_id,
        qty: i.qty,
        unit_price: i.unit_price,
        discount: i.discount || 0,
        total_price: i.total_price || 0,
      }));
      const res = await generateSalesOrderAction({
        quotationId: id,
        poNumber: poInput.trim(),
        customerId: quotation.customer_id,
        addressId: quotation.address_id,
        grandTotal: quotation.grand_total ?? 0,
        items: itemsPayload,
      });
      if (!res.success) throw new Error(res.error);
      const rpcResult = res.data;
      if (rpcResult && rpcResult.success && rpcResult.so_id && rpcResult.so_number) {
        toast.success(
          `Sukses! Dokumen Sales Order ${rpcResult.so_number} berhasil diterbitkan.`,
        );
        setExistingSO({ id: rpcResult.so_id, so_number: rpcResult.so_number });
        setIsPOModalOpen(false);
      } else {
        throw new Error(
          "Respons database tidak sesuai atau gagal memproses SO.",
        );
      }
    } catch (error) {
      console.error(error);
      toast.error(`Gagal membuat SO: ${getErrorMessage(error)}`);
    } finally {
      setIsCreatingSO(false);
    }
  };

  const isLocked = !!existingSO;
  const pages = paginateItems(items || []);
  const totalPages = pages.length;

  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-6 pb-10 print:m-0 print:p-0 print:space-y-0 print:max-w-none text-black relative">
      {/* ── KONTROL UI ── */}
      <div className="print:hidden w-full max-w-[210mm] mx-auto card-modern p-5 md:p-6 border-l-4 border-l-blue-500 animate-in fade-in slide-in-from-top-4 duration-500 mb-6">
        <div className="doc-header-row">
          {/* --- KIRI: TOMBOL KEMBALI & STATUS --- */}
          <div className="flex flex-row items-center gap-2 sm:gap-4 min-w-0">
            <Link
              href={userRole === "atasan" ? "/dashboard/monitoring?tab=qo-basi" : "/dashboard/quotations"}
              title={userRole === "atasan" ? "Kembali ke Monitoring" : "Kembali ke daftar penawaran"}
              aria-label="Kembali"
              className="inline-flex items-center justify-center w-10 h-10 sm:w-auto sm:h-auto sm:p-3 bg-slate-50 hover:bg-slate-100 text-slate-500 rounded-xl transition-colors border border-slate-200 shrink-0"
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
                  d="M10 19l-7-7m0 0l7-7m-7 7h18"
                />
              </svg>
            </Link>
            <div className="flex flex-col gap-1 min-w-0">
              <span className="hidden sm:block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                Status Dokumen
              </span>
              <div className="flex items-center gap-2">
                {isLocked ? (
                  <div
                    title="Terkunci karena Sales Order sudah terbit"
                    className="bg-slate-100 text-slate-500 border border-slate-200 rounded-lg h-10 sm:h-auto px-2.5 sm:px-3 sm:py-1.5 text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-not-allowed shrink-0"
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                      />
                    </svg>
                    <span className="truncate">Terkunci</span>
                    <span className="hidden sm:inline">(SO Terbit)</span>
                  </div>
                ) : (
                  <div
                    title="Status dokumen"
                    className={`h-10 sm:h-auto px-2.5 sm:px-3 sm:py-1.5 border-2 rounded-lg font-black uppercase tracking-wider text-[10px] sm:text-xs flex items-center justify-center text-center sm:text-left
                      ${
                        quotation.status === "Draft"
                          ? "bg-slate-100 text-slate-700 border-slate-200"
                          : quotation.status === "Sent"
                            ? "bg-blue-100 text-blue-700 border-blue-200"
                            : quotation.status === "Approved"
                              ? "bg-emerald-100 text-emerald-700 border-emerald-200"
                              : "bg-rose-100 text-rose-700 border-rose-200"
                      }`}
                  >
                    {quotation.status === "Draft" && "Draft (Belum Fix)"}
                    {quotation.status === "Sent" && "Dikirim (Sent)"}
                    {quotation.status === "Approved" && "Disetujui (Approved)"}
                    {quotation.status === "Processed" && "Diproses (Processed)"}
                    {isCancelled && "Batal (Cancelled)"}
                    {quotation.status === "Rejected" && "Ditolak (Rejected)"}
                  </div>
                )}
                {!isLocked && staleInfo.isStale && (
                  <QuotationStaleBadge daysOverdue={staleInfo.daysOverdue} />
                )}
                {!isLocked && canOperateAdmin && quotation.status === "Sent" && (
                  <button
                    onClick={() => handleUpdateStatus("Approved")}
                    title="Tandai Disetujui"
                    aria-label="Tandai Disetujui"
                    className="h-10 sm:h-auto px-2.5 sm:px-3 sm:py-1.5 rounded-lg font-black uppercase tracking-wider text-[10px] sm:text-xs bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-sm"
                  >
                    Disetujui
                  </button>
                )}
              </div>
            </div>
          </div>
          {/* --- KANAN: TOMBOL AKSI (REVISI / BATAL / BUAT SO / PRINT) --- */}
          <div className="flex flex-row flex-wrap items-center justify-end gap-2 sm:gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {isLocked ? (
                <Link
                  href={`/dashboard/sales-orders/${existingSO?.id}`}
                  title="Lihat Dokumen SO"
                  aria-label="Lihat Dokumen SO"
                  className="btn-icon-mobile inline-flex items-center justify-center bg-slate-800 hover:bg-slate-900 text-white sm:py-2 rounded-xl font-bold text-sm transition-colors shadow-sm"
                >
                  <svg
                    className="w-5 h-5 sm:w-4 sm:h-4"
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
                  <span className="btn-label">Lihat Dokumen SO</span>
                </Link>
              ) : isCancelled ? (
                canCancelOrReactivate && (
                  <button
                    type="button"
                    disabled={isReactivating}
                    onClick={handleReactivate}
                    className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition-colors shadow-sm disabled:opacity-60"
                  >
                    {isReactivating ? "Mengaktifkan..." : "Aktifkan Kembali"}
                  </button>
                )
              ) : (
                <>
                  {canOperateAdmin && quotation.status === "Approved" && (
                    <button
                      onClick={() => setIsPOModalOpen(true)}
                      title="Buat Sales Order"
                      aria-label="Buat Sales Order"
                      className="btn-icon-mobile inline-flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white sm:py-2 rounded-xl font-bold text-sm transition-colors shadow-emerald-600/30 shadow-lg"
                    >
                      <svg
                        className="w-5 h-5 sm:w-4 sm:h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13 10V3L4 14h7v7l9-11h-7z"
                        />
                      </svg>
                      <span className="btn-label">Buat SO</span>
                    </button>
                  )}
                  {canOperateAdmin && quotation.status !== "Approved" && (
                    <Link
                      href={`/dashboard/quotations/${id}/edit`}
                      title="Revisi Penawaran"
                      aria-label="Revisi Penawaran"
                      className="btn-icon-mobile inline-flex items-center justify-center bg-slate-800 hover:bg-slate-900 text-white sm:py-2 rounded-xl font-bold text-sm transition-colors shadow-sm"
                    >
                      <svg
                        className="w-5 h-5 sm:w-4 sm:h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                        />
                      </svg>
                      <span className="btn-label">Revisi</span>
                    </Link>
                  )}
                  {canCancelOrReactivate &&
                    (quotation.status === "Draft" || quotation.status === "Sent") && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelReasonInput("");
                          setIsCancelModalOpen(true);
                        }}
                        title="Tandai Batal"
                        aria-label="Tandai Batal"
                        className="btn-icon-mobile inline-flex items-center justify-center bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 sm:py-2 rounded-xl font-bold text-sm transition-colors"
                      >
                        <svg
                          className="w-5 h-5 sm:w-4 sm:h-4"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"
                          />
                        </svg>
                        <span className="btn-label">Tandai Batal</span>
                      </button>
                    )}
                </>
              )}
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={handleOpenDateModal}
                title="Koreksi Tanggal Quotation (Khusus Superadmin)"
                aria-label="Koreksi Tanggal Quotation"
                className="btn-icon-mobile inline-flex items-center justify-center bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 sm:py-2 rounded-xl font-bold text-sm transition-colors"
              >
                <svg
                  className="w-5 h-5 sm:w-4 sm:h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <span className="btn-label">Tanggal</span>
              </button>
            )}
            {!isCancelled && (
              <button
                onClick={handlePrint}
                title="Cetak PDF"
                aria-label="Cetak PDF"
                className="btn-icon-mobile inline-flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white sm:py-2 rounded-xl font-bold text-sm transition-colors shadow-sm"
              >
                <svg
                  className="w-5 h-5 sm:w-4 sm:h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm0-12V5a2 2 0 012-2h2a2 2 0 012 2v4H9z"
                  />
                </svg>
                <span className="btn-label">Cetak PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* BANNER INFO BILA QUOTATION DIBATALKAN */}
        {isCancelled && (
          <div className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm space-y-1">
            <div className="font-bold text-rose-800">
              Quotation ini berstatus BATAL
              {quotation.cancelled_at
                ? ` (pada ${fmtDateID(quotation.cancelled_at)})`
                : ""}
              .
            </div>
            <p className="text-rose-800">
              Alasan: {quotation.cancel_reason || "Tidak ada alasan dicatat."}
            </p>
            <p className="text-xs text-rose-600">
              Dokumen tidak dapat diedit, dicetak, maupun dibuatkan Sales Order
              kecuali diaktifkan kembali ke Draft.
            </p>
          </div>
        )}
      </div>

      <QuotationPrintSheet
        quotation={quotation}
        customer={customer}
        address={address}
        pages={pages}
        totalPages={totalPages}
        subTotal={subTotal}
        discountAmount={discountAmount}
        signatureUrl={signatureUrl}
      />

      {/* ── MODAL CONVERT KE SALES ORDER ── */}
      {isPOModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex justify-center p-0 sm:p-6 print:hidden items-end sm:items-center overflow-y-auto">
          <form
            onSubmit={handleCreateSO}
            className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[90vh] sm:my-auto animate-in slide-in-from-bottom-10 duration-300"
          >
            <div className="shrink-0 bg-blue-600 p-5 text-white flex justify-between items-center rounded-t-3xl sm:rounded-t-2xl">
              <div>
                <h2 className="text-xl font-black">Convert ke Sales Order</h2>
                <p className="text-blue-100 text-xs font-mono mt-0.5">
                  {quotation.quotation_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPOModalOpen(false)}
                className="text-blue-200 hover:text-white bg-blue-700/50 hover:bg-blue-700 p-2 rounded-lg transition-colors"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="bg-blue-50 text-blue-800 p-4 rounded-xl text-center border border-blue-200 shadow-inner">
                <span className="text-xs font-bold block mb-1">
                  Quotation ini akan diubah menjadi Dokumen Sales Order resmi.
                </span>
              </div>
              <div>
                <label className="label-modern text-blue-900">
                  Nomor PO (Purchase Order) Klien *
                </label>
                <div className="mt-1 relative">
                  <span className="absolute left-4 top-3 font-bold text-slate-400">
                    PO-
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Misal: 025/PAMA/2026"
                    value={poInput}
                    onChange={(e) => setPoInput(e.target.value)}
                    className="input-modern pl-12 text-sm font-bold text-blue-900 focus:border-blue-500 focus:ring-blue-500/20"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-2">
                  * Nomor PO ini akan menjadi referensi utama di dokumen Sales
                  Order dan Invoice nantinya.
                </p>
              </div>
            </div>
            <div className="shrink-0 p-5 bg-slate-50 border-t border-slate-100 flex justify-end gap-3 rounded-b-none sm:rounded-b-2xl">
              <button
                type="button"
                onClick={() => setIsPOModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCreatingSO}
                className="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:bg-blue-300 transition-colors"
              >
                {isCreatingSO ? "Memproses..." : "Buat Sales Order"}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* ── MODAL KOREKSI TANGGAL QUOTATION (KHUSUS SUPERADMIN) ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isDateModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isSavingDates) setIsDateModalOpen(false);
          }}
          title="Koreksi Tanggal Quotation (Superadmin)"
        >
          <form onSubmit={handleSaveDates} className="space-y-4">
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-800 leading-relaxed">
              Mengubah tanggal penawaran dan masa berlaku pada cetakan PDF serta
              perhitungan status Basi di Monitoring. Tercatat otomatis di Audit Log.
            </div>
            <div>
              <label htmlFor="sa-qo-date" className="label-modern">
                Tanggal Quotation
              </label>
              <input
                id="sa-qo-date"
                type="date"
                required
                value={editCreatedDate}
                onChange={(e) => setEditCreatedDate(e.target.value)}
                className="input-modern mt-1 font-bold"
              />
            </div>
            <div>
              <label htmlFor="sa-qo-valid" className="label-modern">
                Masa Berlaku (Valid Until — Opsional)
              </label>
              <input
                id="sa-qo-valid"
                type="date"
                value={editValidUntil}
                onChange={(e) => setEditValidUntil(e.target.value)}
                className="input-modern mt-1 font-bold"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                disabled={isSavingDates}
                onClick={() => setIsDateModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingDates}
                className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:opacity-50 transition-colors"
              >
                {isSavingDates ? "Menyimpan..." : "Simpan Tanggal"}
              </button>
            </div>
          </form>
        </Modal>
      </div>

      {/* ── MODAL TANDAI BATAL QUOTATION ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isCancelModalOpen}
          onClose={() => {
            if (!isCancelling) setIsCancelModalOpen(false);
          }}
          title="Tandai Quotation Batal"
          footer={
            <>
              <button
                type="button"
                disabled={isCancelling}
                onClick={() => setIsCancelModalOpen(false)}
                className="btn-secondary"
              >
                Kembali
              </button>
              <button
                type="submit"
                form="cancelQuotationForm"
                disabled={isCancelling}
                className="btn-danger"
              >
                {isCancelling ? "Memproses..." : "Ya, Tandai Batal"}
              </button>
            </>
          }
        >
          <form
            id="cancelQuotationForm"
            onSubmit={handleConfirmCancel}
            className="space-y-4"
          >
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-900">
              Quotation <strong>{quotation.quotation_number}</strong> akan
              ditandai <strong>Batal</strong> dan disembunyikan dari daftar
              aktif (tidak bisa diedit, dicetak, atau dibuatkan SO). Anda tetap
              dapat mengaktifkannya kembali nanti.
            </div>
            <div>
              <label htmlFor="qo-cancel-reason" className="label-modern">
                Alasan Pembatalan (Opsional)
              </label>
              <textarea
                id="qo-cancel-reason"
                rows={3}
                value={cancelReasonInput}
                onChange={(e) => setCancelReasonInput(e.target.value)}
                placeholder="Mis. Klien tidak jadi order, harga kalah tender, atau sudah diganti penawaran baru..."
                className="input-modern mt-1"
              />
            </div>
          </form>
        </Modal>
      </div>
    </div>
  );
}
