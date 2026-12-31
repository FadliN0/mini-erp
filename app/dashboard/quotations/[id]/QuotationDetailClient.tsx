"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Eye,
  FileEdit,
  Lock,
  Printer,
  RotateCcw,
  Zap,
} from "lucide-react";
import {
  updateQuotationStatusAction,
  generateSalesOrderAction,
  reactivateQuotationAction,
  reopenLostQuotationAction,
  updateQuotationDatesSuperAdminAction,
} from "./actions";
import { getErrorMessage } from "@/lib/errors";
import { fmtDateID, fmtRp } from "@/lib/format";
import { todayJakartaISO } from "@/lib/invoice-terms";
import {
  getQuotationLostInfo,
  isQuotationCancelled,
} from "@/lib/quotation-status";
import type { Tables } from "@/lib/database.types";
import type {
  DocumentAuditRow,
  DocumentChain,
} from "@/lib/document-detail";
import type { ReferenceSoOption } from "@/lib/sales-order-billing";
import Modal from "@/components/ui/Modal";
import DetailLayout from "@/components/ui/DetailLayout";
import {
  QuotationLostBadge,
  QuotationStatusBadge,
  StatusBadge,
} from "@/components/ui/status-badges";
import { useToast } from "@/components/ui/Alert";
import DocumentRelatedTab from "@/components/document/DocumentRelatedTab";
import DocumentAuditTab from "@/components/document/DocumentAuditTab";
import PrintPreviewToolbar from "@/components/document/PrintPreviewToolbar";
import QuotationPrintSheet from "./QuotationPrintSheet";

/* ─── Konfigurasi Pagination Pintar (dipakai juga oleh QuotationPrintSheet) ─── */
export const ROWS_FULL_PAGE = 12; // Kapasitas halaman penuh (tanpa Total, Note & TTD)
export const ROWS_LAST_PAGE = 8; // Kapasitas halaman terakhir (dengan Total, Note & TTD)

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
  site?: { id: string; code: string; name: string } | null;
  items: QuotationItemWithProduct[];
  initialExistingSO: ExistingSO | null;
  signatureUrl?: string | null;
  userRole?: string | null;
  documentChain: DocumentChain;
  auditLogs: DocumentAuditRow[];
  referenceSoOptions?: ReferenceSoOption[];
  initialPrintPreview?: boolean;
};

export default function QuotationDetailClient({
  id,
  initialQuotation,
  customer,
  address,
  site = null,
  items,
  initialExistingSO,
  signatureUrl,
  userRole = null,
  documentChain,
  auditLogs,
  referenceSoOptions = [],
  initialPrintPreview = false,
}: QuotationDetailClientProps) {
  const router = useRouter();
  const toast = useToast();
  const [quotation, setQuotation] =
    useState<Tables<"quotations">>(initialQuotation);
  const [existingSO, setExistingSO] = useState<ExistingSO | null>(
    initialExistingSO,
  );
  const [isPrintPreview, setIsPrintPreview] = useState(initialPrintPreview);

  const isSuperAdmin = userRole === "superadmin";
  const canOperateAdmin = userRole === "admin" || isSuperAdmin;
  const canCancelOrReactivate =
    userRole === "admin" || userRole === "atasan" || isSuperAdmin;
  const isCancelled = isQuotationCancelled(quotation.status);
  const lostInfo = getQuotationLostInfo(quotation);
  const isLost = lostInfo.isLost;

  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [editCreatedDate, setEditCreatedDate] = useState(
    quotation.created_at
      ? todayJakartaISO(new Date(quotation.created_at))
      : todayJakartaISO(),
  );
  const [editValidUntil, setEditValidUntil] = useState(
    quotation.valid_until ? String(quotation.valid_until).slice(0, 10) : "",
  );
  const [isSavingDates, setIsSavingDates] = useState(false);
  const [isReactivating, setIsReactivating] = useState(false);
  const [isReopeningLost, setIsReopeningLost] = useState(false);

  const [isCreatingSO, setIsCreatingSO] = useState(false);
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [poInput, setPoInput] = useState("");
  const [isDeliveryOnly, setIsDeliveryOnly] = useState(false);
  const [referenceSoId, setReferenceSoId] = useState("");
  const [deliveryOnlyReason, setDeliveryOnlyReason] = useState("");

  const subTotal = (items || []).reduce(
    (sum: number, i) => sum + (i.total_price || 0),
    0,
  );
  const discountAmount = Math.max(
    0,
    Math.round(subTotal - (quotation?.grand_total || 0)),
  );

  const getValidityDays = () => {
    if (!quotation?.created_at || !quotation?.valid_until) return 0;
    const start = new Date(quotation.created_at).getTime();
    const end = new Date(quotation.valid_until).getTime();
    const diffDays = Math.ceil((end - start) / (1000 * 3600 * 24));
    return diffDays > 0 ? diffDays : 0;
  };

  const enterPrintPreview = () => {
    if (isCancelled) {
      toast.warning("Quotation berstatus Batal tidak dapat dicetak.");
      return;
    }
    setIsPrintPreview(true);
    router.replace(`/dashboard/quotations/${id}?print=1`, { scroll: false });
  };

  const exitPrintPreview = () => {
    setIsPrintPreview(false);
    router.replace(`/dashboard/quotations/${id}`, { scroll: false });
  };

  const handleOpenDateModal = () => {
    setEditCreatedDate(
      quotation.created_at
        ? todayJakartaISO(new Date(quotation.created_at))
        : todayJakartaISO(),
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
      router.refresh();
    } catch (error) {
      toast.error(`Gagal mengoreksi tanggal: ${getErrorMessage(error)}`);
    } finally {
      setIsSavingDates(false);
    }
  };

  const handleUpdateStatus = async (newStatus: string) => {
    if (existingSO) {
      toast.warning(
        "Dokumen ini sudah terkunci karena Sales Order telah diterbitkan.",
      );
      return;
    }
    const res = await updateQuotationStatusAction(id, newStatus);
    if (res.success) {
      setQuotation({ ...quotation, status: newStatus });
      router.refresh();
    }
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

  const handleReactivate = async () => {
    if (!window.confirm("Aktifkan kembali Quotation ini ke status Draft?")) {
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
      router.refresh();
    } catch (error) {
      toast.error(`Gagal mengaktifkan kembali: ${getErrorMessage(error)}`);
    } finally {
      setIsReactivating(false);
    }
  };

  const handleReopenLost = async () => {
    if (
      !window.confirm(
        "Buka kembali Quotation Lost ini? Status tetap Sent dan hitungan 30 hari akan dimulai ulang dari hari ini.",
      )
    ) {
      return;
    }
    setIsReopeningLost(true);
    try {
      const res = await reopenLostQuotationAction(id);
      if (!res.success) throw new Error(res.error);
      setQuotation({
        ...quotation,
        lost_reset_at: res.lost_reset_at,
      });
      toast.success(
        "Quotation berhasil dibuka kembali. Label Lost dihapus dan penawaran dapat dilanjutkan ke Sales Order.",
        "Sukses",
      );
      router.refresh();
    } catch (error) {
      toast.error(`Gagal membuka kembali Quotation: ${getErrorMessage(error)}`);
    } finally {
      setIsReopeningLost(false);
    }
  };

  const handleCreateSO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poInput.trim()) {
      toast.warning("Nomor PO dari klien wajib diisi!");
      return;
    }
    if (isDeliveryOnly) {
      if (!referenceSoId) {
        toast.warning("Pilih SO Referensi yang sudah memiliki Invoice!");
        return;
      }
      if (!deliveryOnlyReason.trim()) {
        toast.warning("Alasan SO Delivery-Only wajib diisi!");
        return;
      }
    }
    setIsCreatingSO(true);
    try {
      const itemsPayload = items.map((i) => ({
        product_id: i.product_id,
        qty: i.qty,
        unit_price: i.unit_price,
        discount: i.discount || 0,
        total_price: isDeliveryOnly ? 0 : i.total_price || 0,
        sub_code: i.sub_code || null,
      }));
      const res = await generateSalesOrderAction({
        quotationId: id,
        poNumber: poInput.trim(),
        customerId: quotation.customer_id,
        addressId: quotation.address_id,
        grandTotal: isDeliveryOnly ? 0 : quotation.grand_total ?? 0,
        items: itemsPayload,
        isDeliveryOnly,
        referenceSoId: isDeliveryOnly ? referenceSoId : null,
        deliveryOnlyReason: isDeliveryOnly ? deliveryOnlyReason.trim() : null,
      });
      if (!res.success) throw new Error(res.error);
      const rpcResult = res.data;
      if (
        rpcResult &&
        rpcResult.success &&
        rpcResult.so_id &&
        rpcResult.so_number
      ) {
        toast.success(
          `Sukses! Dokumen Sales Order ${rpcResult.so_number} berhasil diterbitkan.`,
        );
        setExistingSO({ id: rpcResult.so_id, so_number: rpcResult.so_number });
        setQuotation((prev) => ({ ...prev, status: "Processed" }));
        setIsPOModalOpen(false);
        router.refresh();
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
  const validityDays = getValidityDays();

  const relatedCount =
    (documentChain.salesOrder ? 1 : 0) +
    documentChain.deliveryOrders.length +
    documentChain.invoices.length +
    documentChain.purchases.length;

  // ── MODE PRATINJAU CETAK (?print=1) ──
  if (isPrintPreview && !isCancelled) {
    return (
      <div className="space-y-5 pb-10 print:m-0 print:p-0 print:space-y-0 text-black">
        <PrintPreviewToolbar
          title={`Pratinjau Cetak - ${quotation.quotation_number}`}
          subtitle={customer?.company_name || undefined}
          onExitPreview={exitPrintPreview}
          onPrint={handlePrint}
        />
        <div className="bg-slate-100/80 border border-slate-200 rounded-xl py-6 px-2 sm:px-6 print:bg-transparent print:border-none print:p-0">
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
        </div>
      </div>
    );
  }

  const francoClean = quotation.franco?.trim() || "";
  const renderedNotes = quotation.notes?.trim()
    ? quotation.notes
    : francoClean
      ? "Ready Stock"
      : "Ready Stock\nFranco Site";

  return (
    <>
      <div className="print:hidden">
        <DetailLayout
          breadcrumbs={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "Quotation (QO)", href: "/dashboard/quotations" },
            { label: quotation.quotation_number },
          ]}
          backHref={
            userRole === "atasan"
              ? "/dashboard/monitoring?tab=qo-expired"
              : "/dashboard/quotations"
          }
          backLabel={
            userRole === "atasan"
              ? "Kembali ke Monitoring"
              : "Kembali ke Daftar Quotation"
          }
          title={quotation.quotation_number}
          subtitle={customer?.company_name || "Pelanggan tidak diketahui"}
          statusBadge={
            <div className="flex flex-wrap items-center gap-1.5">
              <QuotationStatusBadge status={quotation.status} />
              {site?.code && (
                <StatusBadge
                  tone="info"
                  className="font-mono"
                  title={site.name}
                >
                  Site: {site.code} - {site.name}
                </StatusBadge>
              )}
              {isLost && <QuotationLostBadge ageDays={lostInfo.ageDays} />}
              {isLocked && (
                <StatusBadge tone="neutral">
                  <Lock className="w-3 h-3" />
                  Terkunci (SO Terbit)
                </StatusBadge>
              )}
            </div>
          }
          actions={
            <>
              {isLocked && existingSO ? (
                <Link
                  href={`/dashboard/sales-orders/${existingSO.id}`}
                  className="btn-secondary text-xs"
                >
                  Lihat SO ({existingSO.so_number})
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              ) : isCancelled ? (
                canCancelOrReactivate && (
                  <button
                    type="button"
                    disabled={isReactivating}
                    onClick={handleReactivate}
                    className="btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isReactivating ? "Mengaktifkan..." : "Aktifkan Kembali"}
                  </button>
                )
              ) : isLost ? (
                <>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={isReopeningLost}
                      onClick={handleReopenLost}
                      className="btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {isReopeningLost ? "Membuka..." : "Buka Kembali"}
                    </button>
                  )}
                </>
              ) : (
                <>
                  {canOperateAdmin && quotation.status === "Sent" && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus("Approved")}
                      className="btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Tandai Disetujui
                    </button>
                  )}
                  {canOperateAdmin && quotation.status === "Approved" && (
                    <button
                      type="button"
                      onClick={() => setIsPOModalOpen(true)}
                      className="btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Buat SO
                    </button>
                  )}
                  {canOperateAdmin && quotation.status !== "Approved" && (
                    <Link
                      href={`/dashboard/quotations/${id}/edit`}
                      className="btn-secondary text-xs"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      Revisi
                    </Link>
                  )}
                </>
              )}

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={handleOpenDateModal}
                  className="btn-secondary text-xs"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Koreksi Tanggal
                </button>
              )}

              {!isCancelled && (
                <>
                  <button
                    type="button"
                    onClick={enterPrintPreview}
                    className="btn-secondary text-xs"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Pratinjau Cetak
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="btn-primary text-xs"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak PDF
                  </button>
                </>
              )}
            </>
          }
          summaryCards={[
            {
              label: "Total Penawaran",
              value: fmtRp(quotation.grand_total || 0),
              hint:
                discountAmount > 0
                  ? `Subtotal ${fmtRp(subTotal)} · Diskon ${fmtRp(discountAmount)}`
                  : `${items.length} baris item`,
              tone: "accent",
            },
            {
              label: "Tanggal Quotation",
              value: quotation.created_at
                ? fmtDateID(quotation.created_at)
                : "-",
              hint: quotation.valid_until
                ? `Valid s/d ${fmtDateID(quotation.valid_until)} (${validityDays} hari)`
                : "Tanpa tanggal valid_until",
            },
            {
              label: "Franco / Pengiriman",
              value: francoClean || "-",
              hint: `MR No: ${quotation.mr_number || "-"}`,
            },
            {
              label: "Dibuat Oleh",
              value: quotation.created_by || "Fatin",
              hint: existingSO
                ? `SO: ${existingSO.so_number}`
                : "Belum dikonversi ke SO",
              tone: existingSO ? "success" : "default",
            },
          ]}
          tabs={[
            {
              id: "ringkasan",
              label: "Ringkasan & Item",
              count: items.length,
              content: (
                <div className="space-y-4">
                  {/* Banner Batal */}
                  {isCancelled && (
                    <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm space-y-1">
                      <div className="font-bold text-rose-800">
                        Quotation ini berstatus BATAL
                        {quotation.cancelled_at
                          ? ` (pada ${fmtDateID(quotation.cancelled_at)})`
                          : ""}
                        .
                      </div>
                      <p className="text-rose-800">
                        Alasan:{" "}
                        {quotation.cancel_reason || "Tidak ada alasan dicatat."}
                      </p>
                      <p className="text-xs text-rose-600">
                        Dokumen tidak dapat diedit, dicetak, maupun dibuatkan
                        Sales Order kecuali diaktifkan kembali ke Draft.
                      </p>
                    </div>
                  )}

                  {/* Banner Lost (>30 hari) */}
                  {!isCancelled && !isLocked && isLost && (
                    <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm space-y-1">
                      <div className="font-bold text-rose-800">
                        Quotation ini berlabel LOST ({lostInfo.ageDays} hari
                        tanpa Sales Order).
                      </div>
                      <p className="text-xs text-rose-700">
                        Penawaran yang melewati 30 hari sejak tanggal terbit
                        (atau sejak terakhir dibuka kembali) tidak dapat
                        disetujui maupun dibuatkan Sales Order. Hubungi{" "}
                        <strong>Superadmin</strong> untuk membuka kembali
                        penawaran ini bila pelanggan ingin melanjutkan pesanan.
                      </p>
                    </div>
                  )}

                  {/* Metadata 2 Kolom */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Informasi Pelanggan &amp; Alamat
                      </h3>
                      <div className="space-y-1.5 text-sm">
                        <p className="font-bold text-slate-900">
                          {customer?.company_name || "-"}
                        </p>
                        <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                          {address?.complete_address || "-"}
                        </p>
                        <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-slate-600 block">
                              Attn / PIC
                            </span>
                            <span className="font-semibold text-slate-700">
                              {address?.pic_name || "-"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-600 block">
                              Telepon / Email
                            </span>
                            <span className="font-semibold text-slate-700">
                              {address?.pic_phone || customer?.email || "-"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Catatan &amp; Ketentuan Penawaran
                      </h3>
                      <div className="grid grid-cols-2 gap-2 text-xs pb-2 border-b border-slate-100">
                        <div>
                          <span className="text-slate-600 block">MR No</span>
                          <span className="font-semibold text-slate-800">
                            {quotation.mr_number || "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">Franco</span>
                          <span className="font-semibold text-slate-800">
                            {francoClean || "-"}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                        {renderedNotes}
                      </div>
                      <p className="text-[11px] font-semibold text-rose-700 pt-1">
                        Rekening: Bank MANDIRI No. 1560024959530 a.n CV
                        HARMONISINDO JAYA PART
                      </p>
                    </div>
                  </div>

                  {/* Tabel Item Data */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="erp-card-header">
                      <h3 className="text-sm font-bold text-slate-900">
                        Daftar Item Penawaran ({items.length})
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="erp-table min-w-[820px]">
                        <thead>
                          <tr>
                            <th className="w-10 text-center">No</th>
                            <th>Part Number</th>
                            <th>Deskripsi</th>
                            <th className="text-right">Qty</th>
                            <th>Unit</th>
                            <th className="text-right">Harga Satuan</th>
                            <th className="text-center">Diskon</th>
                            <th className="text-right">Jumlah</th>
                            <th>Remark</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {items.map((item, idx) => (
                            <tr key={item.id || idx}>
                              <td className="text-center text-xs text-slate-600">
                                {idx + 1}
                              </td>
                              <td className="font-mono text-xs font-semibold text-slate-800">
                                <div>
                                  {item.part_code || item.products?.part_code || "-"}
                                </div>
                                {item.sub_code && (
                                  <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                    {item.sub_code}
                                  </div>
                                )}
                              </td>
                              <td className="font-medium text-slate-800">
                                {item.part_name || item.products?.part_name || "-"}
                              </td>
                              <td className="text-right font-semibold">
                                {item.qty}
                              </td>
                              <td className="text-xs text-slate-500">
                                {item.unit || item.products?.unit || "PCS"}
                              </td>
                              <td className="text-right text-slate-700 whitespace-nowrap">
                                {fmtRp(item.unit_price || 0)}
                              </td>
                              <td className="text-center text-xs text-slate-600">
                                {item.discount ? `${item.discount}%` : "-"}
                              </td>
                              <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                                {fmtRp(item.total_price || 0)}
                              </td>
                              <td className="text-xs text-slate-500">
                                {item.remark || item.products?.remark || "-"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="tabular-nums">
                          {discountAmount > 0 && (
                            <>
                              <tr>
                                <td colSpan={7} className="text-right text-xs text-slate-500">
                                  Sub Total
                                </td>
                                <td className="text-right font-semibold text-slate-800 whitespace-nowrap">
                                  {fmtRp(subTotal)}
                                </td>
                                <td />
                              </tr>
                              <tr>
                                <td colSpan={7} className="text-right text-xs text-slate-500">
                                  Diskon
                                </td>
                                <td className="text-right font-semibold text-rose-600 whitespace-nowrap">
                                  -{fmtRp(discountAmount)}
                                </td>
                                <td />
                              </tr>
                            </>
                          )}
                          <tr>
                            <td colSpan={7} className="text-right text-xs uppercase text-slate-600">
                              Grand Total
                            </td>
                            <td className="text-right font-bold text-slate-900 text-sm whitespace-nowrap">
                              {fmtRp(quotation.grand_total || 0)}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </div>
              ),
            },
            {
              id: "terkait",
              label: "Dokumen Terkait",
              count: relatedCount,
              content: (
                <DocumentRelatedTab
                  chain={documentChain}
                  currentType="quotation"
                  currentId={id}
                />
              ),
            },
            {
              id: "riwayat",
              label: "Riwayat",
              count: auditLogs.length,
              content: <DocumentAuditTab entries={auditLogs} />,
            },
          ]}
        />
      </div>

      {/* ── LEMBAR CETAK KHUSUS PRINT (TERSEMBUNYI DI LAYAR, TAMPIL SAAT CETAK PDF) ── */}
      {!isCancelled && (
        <div className="hidden print:block text-black">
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
        </div>
      )}

      {/* ── MODAL CONVERT KE SALES ORDER ── */}
      {isPOModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex justify-center p-0 sm:p-6 print:hidden items-end sm:items-center overflow-y-auto">
          <form
            onSubmit={handleCreateSO}
            className="bg-white rounded-t-3xl sm:rounded-xl w-full max-w-md shadow-2xl flex flex-col max-h-[90dvh] sm:my-auto overflow-hidden"
          >
            <div className="shrink-0 bg-blue-600 p-4 sm:p-5 text-white flex justify-between items-center rounded-t-3xl sm:rounded-t-xl">
              <div>
                <h2 className="text-lg font-bold">Convert ke Sales Order</h2>
                <p className="text-blue-100 text-xs font-mono mt-0.5">
                  {quotation.quotation_number}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal Convert ke Sales Order"
                onClick={() => setIsPOModalOpen(false)}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 text-blue-100 hover:text-white bg-blue-700/50 hover:bg-blue-700 rounded-lg transition-colors text-sm"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
              <div className="bg-blue-50 text-blue-800 p-3.5 rounded-lg text-xs font-medium border border-blue-200">
                Quotation ini akan diubah menjadi Dokumen Sales Order resmi.
              </div>
              <div>
                <label className="label-modern">
                  Nomor PO (Purchase Order) Klien *
                </label>
                <div className="mt-1 relative">
                  <span className="absolute left-3 top-2.5 font-semibold text-slate-600 text-sm">
                    PO-
                  </span>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Misal: 025/PAMA/2026"
                    value={poInput}
                    onChange={(e) => setPoInput(e.target.value)}
                    className="input-modern pl-11 text-sm font-semibold"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Nomor PO ini akan menjadi referensi utama di Sales Order,
                  Surat Jalan, dan Invoice.
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-3">
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100/70 transition-colors">
                  <input
                    type="checkbox"
                    checked={isDeliveryOnly}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIsDeliveryOnly(next);
                      if (!next) {
                        setReferenceSoId("");
                        setDeliveryOnlyReason("");
                      }
                    }}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="block text-xs font-bold text-slate-800">
                      Delivery-only (tidak ditagih)
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                      Aktifkan bila SO ini adalah pengiriman pengganti yang sudah
                      ditagih di SO/Invoice lain. Nilai SO akan otomatis Rp 0 dan
                      tidak dapat diterbitkan Invoice.
                    </span>
                  </div>
                </label>

                {isDeliveryOnly && (
                  <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div>
                      <label className="label-modern">
                        SO Referensi (Ber-Invoice Aktif) *
                      </label>
                      {referenceSoOptions.length === 0 ? (
                        <div className="mt-1 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                          Pelanggan ini belum memiliki Sales Order dengan Invoice
                          aktif (non-Cancelled) untuk dijadikan referensi.
                        </div>
                      ) : (
                        <select
                          required={isDeliveryOnly}
                          value={referenceSoId}
                          onChange={(e) => setReferenceSoId(e.target.value)}
                          className="input-modern mt-1 text-xs font-medium"
                        >
                          <option value="">
                            -- Pilih SO &amp; No. Invoice Referensi --
                          </option>
                          {referenceSoOptions.map((opt) => (
                            <option key={opt.so_id} value={opt.so_id}>
                              {opt.so_number} · INV: {opt.invoice_number} (PO:{" "}
                              {opt.po_number})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="label-modern">
                        Alasan Pengiriman Pengganti *
                      </label>
                      <textarea
                        required={isDeliveryOnly}
                        rows={2}
                        value={deliveryOnlyReason}
                        onChange={(e) => setDeliveryOnlyReason(e.target.value)}
                        placeholder="Misal: Pengganti item tidak terkirim pada pengiriman pertama, sudah lunas di invoice SO referensi."
                        className="input-modern mt-1 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5 rounded-b-none sm:rounded-b-xl">
              <button
                type="button"
                onClick={() => setIsPOModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  isCreatingSO ||
                  (isDeliveryOnly && referenceSoOptions.length === 0)
                }
                className="btn-primary"
              >
                {isCreatingSO
                  ? "Memproses..."
                  : isDeliveryOnly
                    ? "Buat SO Delivery-Only"
                    : "Buat Sales Order"}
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
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
              Mengubah tanggal penawaran dan masa berlaku pada cetakan PDF serta
              perhitungan status Expired &amp; Lost di Monitoring. Tercatat
              otomatis di Audit Log.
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
                className="input-modern mt-1"
              />
            </div>
            <div>
              <label htmlFor="sa-qo-valid" className="label-modern">
                Masa Berlaku (Valid Until - Opsional)
              </label>
              <input
                id="sa-qo-valid"
                type="date"
                value={editValidUntil}
                onChange={(e) => setEditValidUntil(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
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
                className="btn-primary"
              >
                {isSavingDates ? "Menyimpan..." : "Simpan Tanggal"}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </>
  );
}
