"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  AlertTriangle,
  Ban,
  Calendar,
  CreditCard,
  Eye,
  Info,
  MapPin,
  MoreVertical,
  Percent,
  Printer,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { useToast } from "@/components/ui/Alert";
import Modal from "@/components/ui/Modal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import DetailLayout from "@/components/ui/DetailLayout";
import EmptyState from "@/components/ui/EmptyState";
import { InvoiceStatusBadge, StatusBadge } from "@/components/ui/status-badges";
import DocumentRelatedTab from "@/components/document/DocumentRelatedTab";
import DocumentAuditTab from "@/components/document/DocumentAuditTab";
import PrintPreviewToolbar from "@/components/document/PrintPreviewToolbar";
import {
  saveInvoiceEditsAction,
  recordPaymentAction,
  cancelInvoiceAction,
  updateInvoiceAddressAction,
  updateInvoiceTermsAction,
  deletePaymentSuperAdminAction,
  reopenInvoiceSuperAdminAction,
  updateInvoiceDatesSuperAdminAction,
} from "./actions";
import { getErrorMessage } from "@/lib/errors";
import type { Tables } from "@/lib/database.types";
import type {
  DocumentAuditRow,
  DocumentChain,
} from "@/lib/document-detail";
import { fmtDateGB, fmtRp } from "@/lib/format";
import {
  DUE_TERM_UNITS,
  FRANCO_SUGGESTIONS,
  PAYMENT_CATEGORIES,
  computeInvoiceDueDateISO,
  todayJakartaISO,
  type DueTermUnit,
  type PaymentCategory,
} from "@/lib/invoice-terms";
import InvoicePrintSheets from "./InvoicePrintSheets";

export type InvoiceDetailItem = {
  id: string;
  product_id: string | null;
  part_code: string | null;
  sub_code?: string | null;
  part_name: string | null;
  unit: string | null;
  remark: string | null;
  products: Pick<
    Tables<"products">,
    "part_code" | "part_name" | "unit" | "remark"
  > | null;
  qty: number;
  invoice_item_id: string;
  qty_billed: number;
  unit_price: number;
  discount: number;
  total_price: number;
  item_note: string;
};

type InvoiceDetailClientProps = {
  invoice: Tables<"invoices">;
  salesOrder: Tables<"sales_orders"> | null;
  customer: Tables<"customers"> | null;
  billingAddress: Tables<"customer_addresses"> | null;
  site?: { id: string; code: string; name: string } | null;
  items: InvoiceDetailItem[];
  paymentsHistory: Tables<"payments">[];
  allAddresses: Pick<
    Tables<"customer_addresses">,
    "id" | "address_type" | "complete_address" | "pic_name" | "pic_phone"
  >[];
  initialUserRole?: string | null;
  documentChain: DocumentChain;
  auditLogs?: DocumentAuditRow[];
  initialPrintPreview?: boolean;
};

// Kapasitas baris untuk halaman penuh (tanpa TTD) vs halaman terakhir (dengan Total + TTD)
export const ROWS_FULL_PAGE = 11;
export const ROWS_LAST_PAGE = 7;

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

export default function InvoiceDetailClient({
  invoice,
  salesOrder,
  customer,
  billingAddress,
  site = null,
  items,
  paymentsHistory,
  allAddresses,
  initialUserRole = null,
  documentChain,
  auditLogs = [],
  initialPrintPreview = false,
}: InvoiceDetailClientProps) {
  const router = useRouter();
  const id = invoice.id;
  const toast = useToast();

  const francoTerm = invoice.delivery_term || "-";
  const [isPrintPreview, setIsPrintPreview] = useState(initialPrintPreview);
  const [printMode, setPrintMode] = useState<"invoice" | "non_pkp" | "both">(
    "invoice",
  );

  const [userRole, setUserRole] = useState<string | null>(initialUserRole);
  useEffect(() => {
    if (initialUserRole) return;
    const fetchRole = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      const { data: profileData } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .single();
      if (profileData?.role) setUserRole(profileData.role.toLowerCase());
    };
    fetchRole();
  }, [initialUserRole]);

  const isSuperAdmin = userRole === "superadmin";
  const canEditDiscount = userRole === "admin" || isSuperAdmin;
  const canPrint =
    userRole === "admin" || userRole === "atasan" || isSuperAdmin;
  const canRecordPayment = userRole === "atasan" || isSuperAdmin;
  const canCancelInvoice =
    userRole === "admin" || userRole === "atasan" || isSuperAdmin;

  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(
    null,
  );
  const [isReopening, setIsReopening] = useState(false);
  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [editInvoiceDate, setEditInvoiceDate] = useState(
    invoice?.created_at
      ? todayJakartaISO(new Date(invoice.created_at))
      : todayJakartaISO(),
  );
  const [editDueDate, setEditDueDate] = useState(
    invoice?.due_date
      ? String(invoice.due_date).slice(0, 10)
      : todayJakartaISO(),
  );
  const [isUpdatingDates, setIsUpdatingDates] = useState(false);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [payRef, setPayRef] = useState("");
  const [paymentProofFile, setPaymentProofFile] = useState<File | null>(null);

  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [discountDraft, setDiscountDraft] = useState<number>(0);

  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);

  useEffect(() => {
    if (!isActionMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsActionMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActionMenuOpen]);

  const [discountInput, setDiscountInput] = useState<number>(
    invoice.discount_amount || 0,
  );
  const [invoiceNote, setInvoiceNote] = useState(
    invoice.due_date_note ||
      "Pembayaran ditransfer ke rekening:\nBank MANDIRI No. 1560024959530\na.n HARMONISINDO JAYA PART",
  );
  const [itemNotes, setItemNotes] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    items.forEach((it) => {
      const targetId = it.invoice_item_id || it.id;
      init[targetId] = it.item_note || "";
    });
    return init;
  });
  const [isSavingAll, setIsSavingAll] = useState(false);

  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState(
    invoice?.address_id || "",
  );
  const [isUpdatingAddress, setIsUpdatingAddress] = useState(false);

  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);
  const [isUpdatingTerms, setIsUpdatingTerms] = useState(false);
  const [editDeliveryTerm, setEditDeliveryTerm] = useState(
    invoice?.delivery_term || "",
  );
  const [editPaymentCategory, setEditPaymentCategory] =
    useState<PaymentCategory>(
      PAYMENT_CATEGORIES.includes(invoice?.payment_category as PaymentCategory)
        ? (invoice.payment_category as PaymentCategory)
        : "Payment on Delivery (POD)",
    );
  const [editDueTermValue, setEditDueTermValue] = useState<string>(
    invoice?.due_term_value !== null && invoice?.due_term_value !== undefined
      ? String(invoice.due_term_value)
      : "30",
  );
  const [editDueTermUnit, setEditDueTermUnit] = useState<DueTermUnit>(
    DUE_TERM_UNITS.includes(invoice?.due_term_unit as DueTermUnit)
      ? (invoice.due_term_unit as DueTermUnit)
      : "Hari",
  );

  const invoiceDateSource = invoice?.created_at || new Date().toISOString();
  const todayFormatted = new Date(invoiceDateSource).toLocaleDateString(
    "id-ID",
    {
      day: "2-digit",
      month: "long",
      year: "numeric",
    },
  );

  const subTotal = items.reduce(
    (sum, item) =>
      sum +
      (item.total_price ??
        (item.qty_billed ?? item.qty ?? 0) * (item.unit_price ?? 0)),
    0,
  );
  const grandTotal = subTotal - discountInput;
  const totalPaid = paymentsHistory.reduce(
    (sum, p) => sum + (p.amount_paid || 0),
    0,
  );
  const balanceDue = grandTotal - totalPaid;

  const isPaid = invoice?.status?.toLowerCase() === "paid";
  const hasPayments = paymentsHistory.length > 0 || totalPaid > 0;
  const isCancelled =
    invoice?.status?.toLowerCase() === "cancelled" ||
    invoice?.status?.toLowerCase() === "canceled";
  const isOverdue =
    new Date(invoice?.due_date) < new Date() && !isPaid && !isCancelled;
  const isEditable = !isPaid && !isCancelled;

  const paymentTermsLabel = invoice?.payment_category?.trim() || "Cash";
  const deliveryTermsLabel =
    invoice?.delivery_term?.trim() ||
    (francoTerm && francoTerm.trim() !== "-" ? francoTerm.trim() : "-");
  const hasDueTerm =
    invoice?.due_term_value !== null &&
    invoice?.due_term_value !== undefined &&
    Boolean(invoice?.due_term_unit?.trim());
  const dueDateLabel =
    hasDueTerm && invoice?.due_date ? fmtDateGB(invoice.due_date) : "-";

  const enterPrintPreview = () => {
    setIsPrintPreview(true);
    router.replace(`/dashboard/invoices/${id}?print=1`, { scroll: false });
  };

  const exitPrintPreview = () => {
    setIsPrintPreview(false);
    router.replace(`/dashboard/invoices/${id}`, { scroll: false });
  };

  const handleOpenDateModal = () => {
    setEditInvoiceDate(
      invoice?.created_at
        ? todayJakartaISO(new Date(invoice.created_at))
        : todayJakartaISO(),
    );
    setEditDueDate(
      invoice?.due_date
        ? String(invoice.due_date).slice(0, 10)
        : todayJakartaISO(),
    );
    setIsDateModalOpen(true);
  };

  const handleSaveDates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setIsUpdatingDates(true);
    try {
      const res = await updateInvoiceDatesSuperAdminAction(invoice.id, {
        invoiceDate: editInvoiceDate,
        dueDate: editDueDate,
      });
      if (!res.success) throw new Error(res.error);
      toast.success(
        "Tanggal terbit & jatuh tempo invoice berhasil dikoreksi.",
        "Sukses",
      );
      setIsDateModalOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal mengoreksi tanggal: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setIsUpdatingDates(false);
    }
  };

  const handleReopenInvoice = async () => {
    if (!isSuperAdmin || !isCancelled) return;
    if (
      !window.confirm(
        `Aktifkan kembali (Reopen) invoice ${invoice.invoice_number}?\nStatus akan dihitung ulang otomatis berdasarkan riwayat pembayaran yang tercatat.`,
      )
    ) {
      return;
    }
    setIsReopening(true);
    try {
      const res = await reopenInvoiceSuperAdminAction(invoice.id);
      if (!res.success) throw new Error(res.error);
      toast.success(
        `Invoice berhasil dibuka kembali dengan status ${res.newStatus ?? "aktif"}.`,
        "Invoice Dibuka Kembali",
      );
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal membuka kembali invoice: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setIsReopening(false);
    }
  };

  const handleDeletePayment = async (paymentId: string, amount: number) => {
    if (
      !window.confirm(
        `Hapus catatan pembayaran sebesar Rp ${amount.toLocaleString("id-ID")}?\nTotal terbayar dan status invoice akan dihitung ulang otomatis.`,
      )
    ) {
      return;
    }
    setDeletingPaymentId(paymentId);
    try {
      const res = await deletePaymentSuperAdminAction(invoice.id, paymentId);
      if (!res.success) throw new Error(res.error);
      toast.success(
        "Catatan pembayaran berhasil dihapus & saldo invoice disinkronkan.",
        "Sukses",
      );
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal menghapus pembayaran: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setDeletingPaymentId(null);
    }
  };

  const handleSaveEdits = async (overrideDiscount?: number) => {
    if (!canEditDiscount || !isEditable) return;
    const discountToSave =
      typeof overrideDiscount === "number" ? overrideDiscount : discountInput;
    setIsSavingAll(true);
    try {
      const noteUpdates = items
        .filter((it) => it.invoice_item_id)
        .map((it) => ({
          id: it.invoice_item_id,
          item_note: itemNotes[it.invoice_item_id] || "",
        }));
      const res = await saveInvoiceEditsAction(id, {
        discountAmount: discountToSave,
        grandTotal: subTotal - discountToSave,
        dueDateNote: invoiceNote,
        itemNotes: noteUpdates,
      });
      if (!res.success) throw new Error(res.error);
      setDiscountInput(discountToSave);
      setIsDiscountModalOpen(false);
      toast.success("Diskon dan Catatan berhasil disimpan!", "Success");
      router.refresh();
    } catch (error) {
      toast.error(`Gagal menyimpan: ${getErrorMessage(error)}`, "Error");
    } finally {
      setIsSavingAll(false);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRecordPayment || isCancelled) return;
    if (payAmount <= 0)
      return toast.error("Nominal harus lebih dari 0", "Error");
    if (payAmount > balanceDue)
      return toast.error(
        `Nominal melebihi sisa tagihan! Maksimal: Rp ${balanceDue.toLocaleString("id-ID")}`,
        "Error",
      );
    setIsSubmittingPayment(true);
    try {
      const res = await recordPaymentAction(id, {
        amountPaid: payAmount,
        paymentDate: payDate,
        referenceNumber: payRef || null,
      });
      if (!res.success) throw new Error(res.error);
      toast.success("Pembayaran berhasil dicatat!", "Success");
      setIsPaymentModalOpen(false);
      setPayAmount(0);
      setPayRef("");
      setPaymentProofFile(null);
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal mencatat pembayaran: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCancelInvoice) return;
    if (!cancelReason.trim())
      return toast.error("Alasan pembatalan wajib diisi!", "Error");
    setIsSubmittingCancel(true);
    try {
      const res = await cancelInvoiceAction(id, cancelReason);
      if (!res.success) throw new Error(res.error);
      toast.success("Invoice berhasil dibatalkan!", "Success");
      setIsCancelModalOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal membatalkan invoice: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  const handlePrint = () => window.print();

  const handleOpenTermsModal = () => {
    setEditDeliveryTerm(invoice?.delivery_term || "");
    setEditPaymentCategory(
      PAYMENT_CATEGORIES.includes(invoice?.payment_category as PaymentCategory)
        ? (invoice.payment_category as PaymentCategory)
        : "Payment on Delivery (POD)",
    );
    setEditDueTermValue(
      invoice?.due_term_value !== null && invoice?.due_term_value !== undefined
        ? String(invoice.due_term_value)
        : "30",
    );
    setEditDueTermUnit(
      DUE_TERM_UNITS.includes(invoice?.due_term_unit as DueTermUnit)
        ? (invoice.due_term_unit as DueTermUnit)
        : "Hari",
    );
    setIsTermsModalOpen(true);
  };

  const parsedEditDueTermValue =
    editDueTermValue.trim() !== "" && Number(editDueTermValue) >= 0
      ? Math.floor(Number(editDueTermValue))
      : 0;
  const invoiceIssueDateISO = invoice?.created_at
    ? todayJakartaISO(new Date(invoice.created_at))
    : todayJakartaISO();
  const previewEditDueDateISO = computeInvoiceDueDateISO(
    invoiceIssueDateISO,
    parsedEditDueTermValue,
    editDueTermUnit,
  );

  const handleUpdateTerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditDiscount || !isEditable) return;
    if (editDueTermValue.trim() === "" || Number(editDueTermValue) < 0) {
      toast.warning("Term jatuh tempo wajib diisi angka 0 atau lebih.");
      return;
    }
    setIsUpdatingTerms(true);
    try {
      const res = await updateInvoiceTermsAction(invoice.id, {
        deliveryTerm: editDeliveryTerm.trim() || null,
        paymentCategory: editPaymentCategory,
        dueTermValue: parsedEditDueTermValue,
        dueTermUnit: editDueTermUnit,
      });
      if (!res.success) throw new Error(res.error);
      setIsTermsModalOpen(false);
      toast.success(
        "Detail term & franco invoice berhasil diperbarui!",
        "Success",
      );
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal memperbarui term: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setIsUpdatingTerms(false);
    }
  };

  const handleUpdateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdatingAddress(true);
    try {
      const res = await updateInvoiceAddressAction(
        invoice.id,
        selectedAddressId,
      );
      if (res.success) {
        setIsAddressModalOpen(false);
        toast.success("Alamat tagihan berhasil diperbarui.", "Sukses");
        router.refresh();
      } else {
        toast.error(`Gagal : ${res.error}`);
      }
    } catch (error) {
      toast.error(`Gagal : ${getErrorMessage(error)}`);
    } finally {
      setIsUpdatingAddress(false);
    }
  };

  const pages = paginateItems(items);
  const totalPages = pages.length;

  const relatedCount =
    (documentChain.quotation ? 1 : 0) +
    (documentChain.salesOrder ? 1 : 0) +
    documentChain.deliveryOrders.length +
    Math.max(0, documentChain.invoices.length - 1) +
    documentChain.purchases.length;

  const printModeSelect = (
    <select
      aria-label="Mode dokumen cetak"
      value={printMode}
      onChange={(e) =>
        setPrintMode(e.target.value as "invoice" | "non_pkp" | "both")
      }
      className="bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg px-2.5 py-2 outline-none focus:border-blue-500 shadow-sm cursor-pointer"
    >
      <option value="invoice">Mode: Invoice</option>
      <option value="non_pkp">Mode: Surat Non-PKP</option>
      <option value="both">Mode: Cetak Semua</option>
    </select>
  );

  // ── MODE PRATINJAU CETAK (?print=1) ──
  if (isPrintPreview) {
    return (
      <div className="space-y-5 pb-10 print:m-0 print:p-0 print:space-y-0 text-black">
        <PrintPreviewToolbar
          title={`Pratinjau Cetak - ${invoice.invoice_number}`}
          subtitle={customer?.company_name || undefined}
          onExitPreview={exitPrintPreview}
          onPrint={handlePrint}
          canPrint={canPrint}
          extraControls={printModeSelect}
        />
        <div className="bg-slate-100/80 border border-slate-200 rounded-xl py-6 px-2 sm:px-6 print:bg-transparent print:border-none print:p-0 overflow-x-auto custom-scrollbar">
          <InvoicePrintSheets
            printMode={printMode}
            invoice={invoice}
            salesOrder={salesOrder}
            customer={customer}
            billingAddress={billingAddress}
            pages={pages}
            totalPages={totalPages}
            subTotal={subTotal}
            grandTotal={grandTotal}
            discountInput={discountInput}
            invoiceNote={invoiceNote}
            itemNotes={itemNotes}
            todayFormatted={todayFormatted}
            isCancelled={isCancelled}
            isPaid={isPaid}
            francoTerm={francoTerm}
          />
        </div>
      </div>
    );
  }

  const showPayAsPrimary = canRecordPayment && !isPaid && !isCancelled;

  return (
    <>
      <div className="print:hidden">
        <DetailLayout
          breadcrumbs={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "Invoice", href: "/dashboard/invoices" },
            { label: invoice.invoice_number },
          ]}
          backHref="/dashboard/invoices"
          backLabel="Kembali ke Daftar Invoice"
          title={invoice.invoice_number}
          subtitle={`${customer?.company_name || "-"} · PO: ${salesOrder?.po_number || "-"}`}
          statusBadge={
            <div className="flex flex-wrap items-center gap-1.5">
              <InvoiceStatusBadge status={invoice.status || "Unpaid"} />
              {site?.code && (
                <StatusBadge tone="info" className="font-mono" title={site.name}>
                  Site: {site.code} - {site.name}
                </StatusBadge>
              )}
              {isOverdue && (
                <StatusBadge tone="danger" className="font-bold">
                  OVERDUE
                </StatusBadge>
              )}
            </div>
          }
          actions={
            <>
              {showPayAsPrimary && (
                <button
                  type="button"
                  onClick={() => {
                    setPayAmount(balanceDue);
                    setIsPaymentModalOpen(true);
                  }}
                  className="btn-primary text-xs"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Catat Pembayaran
                </button>
              )}

              {isSuperAdmin && isCancelled && (
                <button
                  type="button"
                  disabled={isReopening}
                  onClick={handleReopenInvoice}
                  className="btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isReopening ? "Memproses..." : "Reopen Invoice"}
                </button>
              )}

              {canPrint && (
                <>
                  {printModeSelect}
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
                    className={
                      showPayAsPrimary
                        ? "btn-secondary text-xs"
                        : "btn-primary text-xs"
                    }
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak PDF
                  </button>
                </>
              )}

              {(((canCancelInvoice || canEditDiscount) && !isPaid && !isCancelled) ||
                !isCancelled ||
                isSuperAdmin) && (
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Aksi lainnya"
                    aria-expanded={isActionMenuOpen}
                    onClick={() => setIsActionMenuOpen((v) => !v)}
                    className="btn-secondary min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] px-2.5 py-2"
                  >
                    <MoreVertical className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {isActionMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setIsActionMenuOpen(false)}
                      />
                      <div className="absolute left-0 sm:left-auto sm:right-0 top-[calc(100%+6px)] z-50 w-56 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 text-xs">
                        {canEditDiscount && !isCancelled && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsActionMenuOpen(false);
                              setIsAddressModalOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <MapPin className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                            Ubah Alamat Tagihan
                          </button>
                        )}
                        {canEditDiscount && isEditable && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setIsActionMenuOpen(false);
                                handleOpenTermsModal();
                              }}
                              className="w-full flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
                              Ubah Term &amp; Franco
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsActionMenuOpen(false);
                                setDiscountDraft(discountInput);
                                setIsDiscountModalOpen(true);
                              }}
                              className="w-full flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Percent className="w-3.5 h-3.5 text-slate-600" />
                              Ubah Diskon
                            </button>
                          </>
                        )}
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsActionMenuOpen(false);
                              handleOpenDateModal();
                            }}
                            className="w-full flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Calendar className="w-3.5 h-3.5 text-slate-600" />
                            Koreksi Tanggal (Superadmin)
                          </button>
                        )}
                        {canCancelInvoice && !isPaid && !isCancelled && (
                          <>
                            <div className="my-1 border-t border-slate-100" />
                            <button
                              type="button"
                              disabled={hasPayments}
                              title={
                                hasPayments
                                  ? "Hapus seluruh pembayaran terlebih dahulu sebelum membatalkan invoice"
                                  : undefined
                              }
                              onClick={() => {
                                if (hasPayments) return;
                                setIsActionMenuOpen(false);
                                setIsCancelModalOpen(true);
                              }}
                              className={`w-full flex flex-col items-start gap-0.5 px-3.5 py-2 font-semibold text-left ${
                                hasPayments
                                  ? "text-slate-600 bg-slate-50/80 cursor-not-allowed"
                                  : "text-rose-600 hover:bg-rose-50"
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                Batalkan Invoice
                              </span>
                              {hasPayments && (
                                <span className="text-[11px] font-normal text-slate-600 pl-5">
                                  Hapus pembayaran dulu
                                </span>
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          }
          summaryCards={[
            {
              label: "Grand Total",
              value: fmtRp(grandTotal),
              hint:
                discountInput > 0
                  ? `Subtotal ${fmtRp(subTotal)} · Diskon ${fmtRp(discountInput)}`
                  : `${items.length} item ditagihkan`,
              tone: "accent",
            },
            {
              label: "Total Dibayar",
              value: fmtRp(totalPaid),
              hint: `${paymentsHistory.length} pembayaran tercatat`,
              tone: "success",
            },
            {
              label: "Sisa Tagihan",
              value: fmtRp(Math.max(0, balanceDue)),
              hint: isCancelled
                ? "Invoice dibatalkan"
                : isPaid
                  ? "Tagihan sudah lunas"
                  : isOverdue
                    ? "Melewati tanggal jatuh tempo"
                    : "Menunggu pelunasan",
              tone:
                isCancelled || isPaid
                  ? "default"
                  : balanceDue > 0
                    ? "danger"
                    : "success",
            },
            {
              label: "Jatuh Tempo",
              value: dueDateLabel,
              hint: `${paymentTermsLabel} · ${deliveryTermsLabel}`,
              tone: isOverdue ? "danger" : "default",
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
                      <div className="font-bold text-rose-800 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Invoice ini telah DIBATALKAN
                      </div>
                      <p className="text-rose-800">
                        Waktu batal:{" "}
                        {invoice.canceled_at
                          ? new Date(invoice.canceled_at).toLocaleString("id-ID")
                          : "-"}{" "}
                        · Alasan: {invoice.cancel_reason || "-"}
                      </p>
                    </div>
                  )}

                  {/* Info Admin non-atasan */}
                  {userRole === "admin" && !isPaid && !isCancelled && (
                    <div className="px-4 py-2.5 rounded-xl bg-slate-100/80 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                      <Info className="w-4 h-4 text-slate-600 shrink-0" />
                      Pencatatan pembayaran hanya dapat dilakukan oleh Atasan.
                    </div>
                  )}

                  {/* 2-Kolom Metadata + Tombol Ubah Alamat & Ubah Term (pindah dari surat) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Tagihan Kepada (Alamat Billing)
                        </h3>
                        {canEditDiscount && !isCancelled && (
                          <button
                            type="button"
                            onClick={() => setIsAddressModalOpen(true)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            Ubah Alamat
                          </button>
                        )}
                      </div>
                      <p className="font-bold text-slate-900 text-sm">
                        {customer?.company_name || "-"}
                      </p>
                      <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                        {billingAddress?.complete_address || "-"}
                      </p>
                      <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-slate-600 block">
                            Attn / PIC
                          </span>
                          <span className="font-semibold text-slate-700">
                            {billingAddress?.pic_name || "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Telp / Email
                          </span>
                          <span className="font-semibold text-slate-700">
                            {billingAddress?.pic_phone || customer?.email || "-"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Ketentuan &amp; Syarat Pembayaran
                        </h3>
                        {canEditDiscount && isEditable && (
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={handleOpenTermsModal}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Ubah Term
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDiscountDraft(discountInput);
                                setIsDiscountModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                            >
                              <Percent className="w-3.5 h-3.5" />
                              Ubah Diskon
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs pt-0.5">
                        <div>
                          <span className="text-slate-600 block">No. PO</span>
                          <span className="font-semibold text-slate-800">
                            {salesOrder?.po_number || "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Tanggal Terbit
                          </span>
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {invoice.created_at
                              ? fmtDateGB(invoice.created_at)
                              : "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Payment Terms
                          </span>
                          <span className="font-semibold text-slate-800">
                            {paymentTermsLabel}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Delivery Terms (Franco)
                          </span>
                          <span className="font-semibold text-slate-800">
                            {deliveryTermsLabel}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Tanggal Jatuh Tempo
                          </span>
                          <span
                            className={`font-semibold tabular-nums ${
                              isOverdue ? "text-rose-700" : "text-slate-800"
                            }`}
                          >
                            {dueDateLabel}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Diskon Invoice
                          </span>
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {discountInput > 0 ? fmtRp(discountInput) : "-"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Tabel Item Invoice + Catatan Item */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="erp-card-header">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Daftar Item Tagihan ({items.length})
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Catatan item &amp; instruksi pembayaran di bawah akan
                          ikut tercetak pada lembar Invoice.
                        </p>
                      </div>
                      {canEditDiscount && isEditable && (
                        <button
                          type="button"
                          disabled={isSavingAll}
                          onClick={() => handleSaveEdits()}
                          className="btn-secondary text-xs px-3 py-1.5"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isSavingAll ? "Menyimpan..." : "Simpan Catatan"}
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="erp-table min-w-[780px]">
                        <thead>
                          <tr>
                            <th className="w-10 text-center">No</th>
                            <th>Part Number</th>
                            <th>Deskripsi</th>
                            <th className="text-right">Qty</th>
                            <th className="text-right">Harga Satuan</th>
                            <th className="text-right">Jumlah</th>
                            <th className="w-44">Catatan Item</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {items.map((item, idx) => {
                            const product = item.products;
                            const qty = item.qty_billed ?? item.qty ?? 1;
                            const price = item.unit_price ?? 0;
                            const amount = item.total_price ?? qty * price;
                            const noteTargetId = item.invoice_item_id || item.id;

                            return (
                              <tr key={item.id || idx}>
                                <td className="text-center text-xs text-slate-600">
                                  {idx + 1}
                                </td>
                                <td className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                                  <div>
                                    {item.part_code || product?.part_code || "-"}
                                  </div>
                                  {item.sub_code && (
                                    <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                      {item.sub_code}
                                    </div>
                                  )}
                                </td>
                                <td className="font-medium text-slate-800">
                                  {item.part_name || product?.part_name || "-"}
                                </td>
                                <td className="text-right font-semibold">
                                  {qty}
                                </td>
                                <td className="text-right text-slate-700 whitespace-nowrap">
                                  {fmtRp(price)}
                                </td>
                                <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                                  {fmtRp(amount)}
                                </td>
                                <td>
                                  {canEditDiscount && isEditable ? (
                                    <input
                                      type="text"
                                      value={itemNotes[noteTargetId] ?? ""}
                                      onChange={(e) =>
                                        setItemNotes({
                                          ...itemNotes,
                                          [noteTargetId]: e.target.value,
                                        })
                                      }
                                      placeholder="Catatan opsional..."
                                      className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-md px-2 py-1 text-xs text-slate-700 outline-none"
                                    />
                                  ) : (
                                    <span className="text-xs text-slate-500">
                                      {itemNotes[noteTargetId] || "-"}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="tabular-nums">
                          <tr>
                            <td
                              colSpan={5}
                              className="text-right text-xs text-slate-500"
                            >
                              Sub Total
                            </td>
                            <td className="text-right font-semibold text-slate-800 whitespace-nowrap">
                              {fmtRp(subTotal)}
                            </td>
                            <td />
                          </tr>
                          {discountInput > 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                className="text-right text-xs text-slate-500"
                              >
                                Diskon
                              </td>
                              <td className="text-right font-semibold text-rose-600 whitespace-nowrap">
                                -{fmtRp(discountInput)}
                              </td>
                              <td />
                            </tr>
                          )}
                          <tr>
                            <td
                              colSpan={5}
                              className="text-right text-xs uppercase text-slate-600"
                            >
                              Grand Total
                            </td>
                            <td className="text-right font-bold text-slate-900 text-sm whitespace-nowrap">
                              {fmtRp(grandTotal)}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Instruksi Pembayaran / Catatan Invoice */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Instruksi Pembayaran / Catatan Invoice
                      </h3>
                      {canEditDiscount && isEditable && (
                        <button
                          type="button"
                          disabled={isSavingAll}
                          onClick={() => handleSaveEdits()}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isSavingAll ? "Menyimpan..." : "Simpan Catatan"}
                        </button>
                      )}
                    </div>
                    {canEditDiscount && isEditable ? (
                      <textarea
                        rows={3}
                        value={invoiceNote}
                        onChange={(e) => setInvoiceNote(e.target.value)}
                        placeholder="Tulis instruksi transfer di sini..."
                        className="input-modern text-xs leading-relaxed"
                      />
                    ) : (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {invoiceNote || "-"}
                      </p>
                    )}
                  </div>
                </div>
              ),
            },
            {
              id: "pembayaran",
              label: "Pembayaran",
              count: paymentsHistory.length,
              content: (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="erp-card-header">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Riwayat Pembayaran ({paymentsHistory.length})
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Total terbayar: {fmtRp(totalPaid)} · Sisa tagihan:{" "}
                        {fmtRp(Math.max(0, balanceDue))}
                      </p>
                    </div>
                    {canRecordPayment && !isPaid && !isCancelled && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayAmount(balanceDue);
                          setIsPaymentModalOpen(true);
                        }}
                        className="btn-primary text-xs px-3 py-1.5"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Catat Pembayaran
                      </button>
                    )}
                  </div>

                  {paymentsHistory.length === 0 ? (
                    <EmptyState
                      compact
                      icon={<CreditCard className="w-5 h-5" />}
                      title="Belum ada pembayaran tercatat"
                      description="Catatan pembayaran tunggal maupun massal untuk invoice ini akan muncul di sini."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="erp-table min-w-[600px]">
                        <thead>
                          <tr>
                            <th>Tanggal</th>
                            <th>Metode / Referensi</th>
                            <th className="text-center">Bukti</th>
                            <th className="text-right">Nominal</th>
                            {isSuperAdmin && (
                              <th className="text-center">Koreksi</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {paymentsHistory.map((pay, idx) => (
                            <tr key={pay.id ?? idx}>
                              <td className="text-xs text-slate-700 whitespace-nowrap">
                                {fmtDateGB(pay.payment_date)}
                              </td>
                              <td className="text-xs font-medium text-slate-800 whitespace-nowrap">
                                {pay.payment_method || "Transfer"}
                                {pay.reference_number
                                  ? ` · Ref: ${pay.reference_number}`
                                  : ""}
                              </td>
                              <td className="text-center">
                                {pay.payment_proof_url ? (
                                  <StatusBadge tone="neutral">
                                    Terlampir
                                  </StatusBadge>
                                ) : (
                                  <span className="text-xs text-slate-600">
                                    -
                                  </span>
                                )}
                              </td>
                              <td className="text-right font-semibold text-emerald-700 whitespace-nowrap">
                                {fmtRp(pay.amount_paid)}
                              </td>
                              {isSuperAdmin && (
                                <td className="text-center whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={deletingPaymentId === pay.id}
                                    onClick={() =>
                                      handleDeletePayment(
                                        pay.id,
                                        pay.amount_paid,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2 py-1 rounded-md transition-colors disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    {deletingPaymentId === pay.id
                                      ? "..."
                                      : "Hapus"}
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="tabular-nums">
                          <tr>
                            <td
                              colSpan={3}
                              className="text-right text-xs uppercase text-slate-600"
                            >
                              Total Dibayar
                            </td>
                            <td className="text-right font-bold text-slate-900 whitespace-nowrap">
                              {fmtRp(totalPaid)}
                            </td>
                            {isSuperAdmin && <td />}
                          </tr>
                          {!isPaid && !isCancelled && (
                            <tr>
                              <td
                                colSpan={3}
                                className="text-right text-xs uppercase text-slate-500"
                              >
                                Sisa Piutang
                              </td>
                              <td className="text-right font-bold text-rose-600 whitespace-nowrap">
                                {fmtRp(Math.max(0, balanceDue))}
                              </td>
                              {isSuperAdmin && <td />}
                            </tr>
                          )}
                        </tfoot>
                      </table>
                    </div>
                  )}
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
                  currentType="invoice"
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
      <div className="hidden print:block text-black">
        <InvoicePrintSheets
          printMode={printMode}
          invoice={invoice}
          salesOrder={salesOrder}
          customer={customer}
          billingAddress={billingAddress}
          pages={pages}
          totalPages={totalPages}
          subTotal={subTotal}
          grandTotal={grandTotal}
          discountInput={discountInput}
          invoiceNote={invoiceNote}
          itemNotes={itemNotes}
          todayFormatted={todayFormatted}
          isCancelled={isCancelled}
          isPaid={isPaid}
          francoTerm={francoTerm}
        />
      </div>

      {/* ── MODAL PEMBAYARAN ── */}
      {isPaymentModalOpen && canRecordPayment && !isCancelled && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex justify-center p-0 sm:p-6 print:hidden items-end sm:items-center overflow-y-auto">
          <form
            onSubmit={handlePaymentSubmit}
            className="bg-white rounded-t-3xl sm:rounded-xl w-full max-w-md shadow-2xl flex flex-col max-h-[90dvh] sm:my-auto overflow-hidden"
          >
            <div className="shrink-0 bg-emerald-600 p-4 sm:p-5 text-white flex justify-between items-center rounded-t-3xl sm:rounded-t-xl">
              <div>
                <h2 className="text-lg font-bold">Catat Uang Masuk</h2>
                <p className="text-emerald-100 text-xs font-mono mt-0.5">
                  {invoice?.invoice_number}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal pembayaran"
                onClick={() => setIsPaymentModalOpen(false)}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 text-emerald-100 hover:text-white bg-emerald-700/50 hover:bg-emerald-700 rounded-lg transition-colors text-sm"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="bg-amber-50 text-amber-800 p-3.5 rounded-lg text-center border border-amber-200 tabular-nums">
                <span className="label-modern block text-amber-800">
                  Sisa Tagihan (Piutang)
                </span>
                <span className="text-xl font-bold block mt-0.5">
                  {fmtRp(balanceDue)}
                </span>
              </div>
              <div>
                <label className="label-modern">Nominal Transfer (Rp)</label>
                <CurrencyInput
                  required
                  value={payAmount}
                  onValueChange={(num) => setPayAmount(num)}
                  prefixClassName="left-3 font-bold text-slate-600"
                  className="input-modern pl-10 text-base font-bold text-emerald-700"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label-modern">Tanggal Transfer</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="input-modern mt-1"
                  />
                </div>
                <div>
                  <label className="label-modern">No. Referensi Bank</label>
                  <input
                    type="text"
                    placeholder="Mis: TRF-BCA-01"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="input-modern mt-1"
                  />
                </div>
              </div>
              <div>
                <label className="label-modern">
                  Upload Bukti Transfer (Opsional)
                </label>
                <div className="mt-1 flex justify-center px-5 py-4 border-2 border-slate-200 border-dashed rounded-lg hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors cursor-pointer relative">
                  <div className="space-y-1 text-center">
                    <Upload className="mx-auto h-7 w-7 text-slate-600" />
                    <div className="flex text-xs text-slate-600 justify-center">
                      <label className="relative cursor-pointer font-semibold text-emerald-600 hover:text-emerald-700">
                        <span>Pilih Gambar / PDF</span>
                        <input
                          type="file"
                          className="sr-only"
                          accept="image/*,.pdf"
                          onChange={(e) =>
                            setPaymentProofFile(e.target.files?.[0] || null)
                          }
                        />
                      </label>
                    </div>
                    <p className="text-[10px] text-slate-600">Maks 2MB</p>
                  </div>
                  {paymentProofFile && (
                    <div className="absolute inset-0 bg-white/95 rounded-lg flex flex-col items-center justify-center p-3">
                      <span className="text-xs font-semibold text-emerald-700 truncate w-full text-center">
                        {paymentProofFile.name}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setPaymentProofFile(null);
                        }}
                        className="text-[11px] text-rose-600 font-semibold mt-1.5 hover:underline"
                      >
                        Hapus File
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5 rounded-b-none sm:rounded-b-xl">
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingPayment}
                className="btn-primary bg-emerald-600 hover:bg-emerald-700"
              >
                {isSubmittingPayment ? "Memproses..." : "Simpan Uang Masuk"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── MODAL UBAH TERM & FRANCO INVOICE ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isTermsModalOpen}
          onClose={() => {
            if (!isUpdatingTerms) setIsTermsModalOpen(false);
          }}
          title="Ubah Term & Franco Invoice"
        >
          <form onSubmit={handleUpdateTerms} className="space-y-4">
            <div>
              <label htmlFor="edit-inv-delivery-term" className="label-modern">
                Delivery Term (Franco)
              </label>
              <input
                id="edit-inv-delivery-term"
                name="deliveryTerm"
                type="text"
                list="edit-inv-franco-options"
                value={editDeliveryTerm}
                onChange={(e) => setEditDeliveryTerm(e.target.value)}
                placeholder="Pilih atau ketik Franco (mis. Franco Site)"
                className="input-modern mt-1"
              />
              <datalist id="edit-inv-franco-options">
                {FRANCO_SUGGESTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="edit-inv-payment-category"
                className="label-modern"
              >
                Kategori Pembayaran (Payment Terms)
              </label>
              <select
                id="edit-inv-payment-category"
                name="paymentCategory"
                required
                value={editPaymentCategory}
                onChange={(e) =>
                  setEditPaymentCategory(e.target.value as PaymentCategory)
                }
                className="input-modern mt-1"
              >
                {PAYMENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-inv-due-term-value"
                className="label-modern"
              >
                Durasi Jatuh Tempo (dari Tanggal Terbit)
              </label>
              <div className="grid grid-cols-2 gap-3 mt-1">
                <input
                  id="edit-inv-due-term-value"
                  name="dueTermValue"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={editDueTermValue}
                  onChange={(e) => setEditDueTermValue(e.target.value)}
                  className="input-modern"
                />
                <select
                  id="edit-inv-due-term-unit"
                  name="dueTermUnit"
                  aria-label="Satuan durasi jatuh tempo"
                  value={editDueTermUnit}
                  onChange={(e) =>
                    setEditDueTermUnit(e.target.value as DueTermUnit)
                  }
                  className="input-modern"
                >
                  {DUE_TERM_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              role="status"
              aria-live="polite"
              className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center justify-between"
            >
              <div>
                <span className="block text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                  Pratinjau Tanggal Jatuh Tempo
                </span>
                <span className="text-xs text-blue-700">
                  Terbit {fmtDateGB(invoiceIssueDateISO)} +{" "}
                  {parsedEditDueTermValue} {editDueTermUnit}
                </span>
              </div>
              <span className="text-sm font-bold text-blue-900 tabular-nums">
                {fmtDateGB(previewEditDueDateISO)}
              </span>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isUpdatingTerms}
                onClick={() => setIsTermsModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isUpdatingTerms}
                className="btn-primary"
              >
                {isUpdatingTerms ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </Modal>
      </div>

      {/* ── MODAL UBAH ALAMAT ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isAddressModalOpen}
          onClose={() => setIsAddressModalOpen(false)}
          title="Ubah Alamat Tagihan (PIC)"
        >
          <form
            onSubmit={handleUpdateAddress}
            className="flex flex-col gap-4 p-1"
          >
            <div>
              <label className="label-modern block mb-1.5">
                Pilih Alamat &amp; Kontak
              </label>
              <select
                value={selectedAddressId}
                onChange={(e) => setSelectedAddressId(e.target.value)}
                className="input-modern w-full"
              >
                {allAddresses.map((addr) => (
                  <option key={addr.id} value={addr.id}>
                    {addr.address_type} - {addr.pic_name} ({addr.pic_phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              <span className="font-semibold text-slate-700">
                Alamat Lengkap:
              </span>
              <br />
              {allAddresses.find((a) => a.id === selectedAddressId)
                ?.complete_address || "-"}
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsAddressModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isUpdatingAddress}
                className="btn-primary"
              >
                {isUpdatingAddress ? "Menyimpan..." : "Simpan Alamat"}
              </button>
            </div>
          </form>
        </Modal>
      </div>

      {/* ── MODAL UBAH DISKON ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isDiscountModalOpen && canEditDiscount && isEditable}
          onClose={() => setIsDiscountModalOpen(false)}
          title="Ubah Diskon Invoice"
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsDiscountModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  isSavingAll || discountDraft < 0 || discountDraft > subTotal
                }
                onClick={() => handleSaveEdits(discountDraft)}
                className="btn-primary"
              >
                {isSavingAll ? "Menyimpan..." : "Simpan Diskon"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-500 leading-relaxed">
              Diskon dipotong dari subtotal invoice{" "}
              <strong className="text-slate-700">
                {invoice?.invoice_number}
              </strong>
              . Perubahan langsung memengaruhi Grand Total dan sisa tagihan.
            </p>

            <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 tabular-nums">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Subtotal
              </span>
              <span className="text-sm font-bold text-slate-800">
                {fmtRp(subTotal)}
              </span>
            </div>

            <div>
              <label className="label-modern">Nominal Diskon (Rp)</label>
              <CurrencyInput
                value={discountDraft}
                onValueChange={(num) => setDiscountDraft(num)}
                placeholder="0"
                prefixClassName="left-3 font-bold text-slate-600"
                className="input-modern pl-10 text-base font-bold text-rose-600 mt-1"
              />
              {discountDraft > subTotal && (
                <p className="mt-1 text-xs font-semibold text-rose-600">
                  Diskon tidak boleh melebihi subtotal.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 tabular-nums">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Grand Total Baru
              </span>
              <span className="text-base font-bold text-blue-800">
                {fmtRp(Math.max(0, subTotal - discountDraft))}
              </span>
            </div>
          </div>
        </Modal>
      </div>

      {/* ── MODAL KOREKSI TANGGAL INVOICE (KHUSUS SUPERADMIN) ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isDateModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isUpdatingDates) setIsDateModalOpen(false);
          }}
          title="Koreksi Tanggal Invoice (Superadmin)"
        >
          <form onSubmit={handleSaveDates} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
              Perubahan tanggal terbit memengaruhi cetakan PDF, periode laporan
              omzet, serta target KPI bulanan. Tercatat otomatis di Audit Log.
            </div>

            <div>
              <label htmlFor="sa-inv-date" className="label-modern">
                Tanggal Terbit Invoice
              </label>
              <input
                id="sa-inv-date"
                type="date"
                required
                value={editInvoiceDate}
                onChange={(e) => setEditInvoiceDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>

            <div>
              <label htmlFor="sa-inv-due" className="label-modern">
                Tanggal Jatuh Tempo (Due Date)
              </label>
              <input
                id="sa-inv-due"
                type="date"
                required
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isUpdatingDates}
                onClick={() => setIsDateModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isUpdatingDates}
                className="btn-primary"
              >
                {isUpdatingDates ? "Menyimpan..." : "Simpan Tanggal"}
              </button>
            </div>
          </form>
        </Modal>
      </div>

      {/* ── MODAL PEMBATALAN ── */}
      {isCancelModalOpen && canCancelInvoice && !isCancelled && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[100] flex justify-center p-0 sm:p-6 print:hidden items-end sm:items-center overflow-y-auto">
          <form
            onSubmit={handleCancelSubmit}
            className="bg-white rounded-t-3xl sm:rounded-xl w-full max-w-md shadow-2xl flex flex-col max-h-[90dvh] sm:my-auto overflow-hidden"
          >
            <div className="shrink-0 bg-rose-600 p-4 sm:p-5 text-white flex justify-between items-center rounded-t-3xl sm:rounded-t-xl">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                  Batalkan Invoice
                </h2>
                <p className="text-rose-100 text-xs mt-0.5">
                  {invoice?.invoice_number}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal pembatalan"
                onClick={() => setIsCancelModalOpen(false)}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 text-rose-100 hover:text-white bg-rose-700/50 hover:bg-rose-700 rounded-lg transition-colors text-sm"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Invoice yang dibatalkan tidak akan dihitung ke dalam laporan KPI
                dan target pendapatan perusahaan.
              </p>
              <div>
                <label className="label-modern">
                  Alasan Pembatalan <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={4}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Berikan alasan detail (contoh: Salah input harga, retur barang, dll)"
                  className="input-modern mt-1 resize-none"
                />
              </div>
            </div>
            <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5 rounded-b-none sm:rounded-b-xl">
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(false)}
                className="btn-secondary"
              >
                Kembali
              </button>
              <button
                type="submit"
                disabled={isSubmittingCancel}
                className="btn-danger"
              >
                {isSubmittingCancel ? "Memproses..." : "Ya, Batalkan Invoice"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
