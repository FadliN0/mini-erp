"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calendar,
  Eye,
  FileEdit,
  Lock,
  MoreVertical,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  Truck,
} from "lucide-react";
import { useToast } from "@/components/ui/Alert";
import Modal from "@/components/ui/Modal";
import DetailLayout from "@/components/ui/DetailLayout";
import { SalesOrderStatusBadge, StatusBadge } from "@/components/ui/status-badges";
import DocumentRelatedTab from "@/components/document/DocumentRelatedTab";
import DocumentAuditTab from "@/components/document/DocumentAuditTab";
import PrintPreviewToolbar from "@/components/document/PrintPreviewToolbar";
import {
  updateSalesOrderStatusAction,
  createInvoiceFromSoAction,
  updateSalesOrderDateSuperAdminAction,
  markSalesOrderDeliveryOnlyAction,
  unmarkSalesOrderDeliveryOnlyAction,
  updateSalesOrderDeliveryOnlyMetaAction,
  shortCloseSalesOrderAction,
  closeSalesOrderPostInvoiceAction,
} from "./actions";
import {
  isSoNotBilled,
  type ReferenceSoOption,
} from "@/lib/sales-order-billing";
import EditSalesOrderItemsModal, {
  type SoProductOption,
} from "./EditSalesOrderItemsModal";
import { getErrorMessage } from "@/lib/errors";
import { fmtDateGB, fmtDateID, fmtRp } from "@/lib/format";
import {
  DUE_TERM_UNITS,
  FRANCO_SUGGESTIONS,
  PAYMENT_CATEGORIES,
  computeInvoiceDueDateISO,
  todayJakartaISO,
  type DueTermUnit,
  type PaymentCategory,
} from "@/lib/invoice-terms";
import type { Tables } from "@/lib/database.types";
import type {
  DocumentAuditRow,
  DocumentChain,
} from "@/lib/document-detail";
import SalesOrderPrintSheet from "./SalesOrderPrintSheet";

export type SalesOrderItemWithProduct = Tables<"sales_order_items"> & {
  products: Pick<
    Tables<"products">,
    "part_code" | "part_name" | "unit" | "remark"
  > | null;
};

type BillingAddressOption = Pick<
  Tables<"customer_addresses">,
  "id" | "address_type" | "complete_address" | "pic_name" | "pic_phone"
>;

export type RelatedPurchaseSummary = {
  id: string;
  purchase_date: string;
  vendor_name: string;
  vendor_invoice_no: string | null;
  grand_total: number;
};

export default function SalesOrderDetailClient({
  salesOrder: initialSalesOrder,
  customer,
  address,
  site = null,
  referenceSo = null,
  referenceInvoice = null,
  referenceSoOptions = [],
  items,
  hasDO,
  hasInvoice,
  initialFranco = "",
  customerAddresses = [],
  relatedPurchases = [],
  userRole = null,
  allProducts = [],
  deliveredQtyByItem = {},
  boughtQtyByItem = {},
  invoicedItemIds = [],
  documentChain,
  auditLogs = [],
  initialPrintPreview = false,
}: {
  salesOrder: Tables<"sales_orders">;
  customer: Tables<"customers"> | null;
  address: Tables<"customer_addresses"> | null;
  site?: { id: string; code: string; name: string } | null;
  referenceSo?: Pick<
    Tables<"sales_orders">,
    "id" | "so_number" | "po_number"
  > | null;
  referenceInvoice?: Pick<Tables<"invoices">, "id" | "invoice_number"> | null;
  referenceSoOptions?: ReferenceSoOption[];
  items: SalesOrderItemWithProduct[];
  hasDO: boolean;
  hasInvoice: boolean;
  initialFranco?: string;
  customerAddresses?: BillingAddressOption[];
  relatedPurchases?: RelatedPurchaseSummary[];
  userRole?: string | null;
  allProducts?: SoProductOption[];
  deliveredQtyByItem?: Record<string, number>;
  boughtQtyByItem?: Record<string, number>;
  invoicedItemIds?: string[];
  documentChain: DocumentChain;
  auditLogs?: DocumentAuditRow[];
  initialPrintPreview?: boolean;
}) {
  const isSuperAdmin = userRole === "superadmin";
  const canOperateAdmin = userRole === "admin" || isSuperAdmin;
  const router = useRouter();
  const [salesOrder, setSalesOrder] =
    useState<Tables<"sales_orders">>(initialSalesOrder);
  useEffect(() => {
    setSalesOrder(initialSalesOrder);
  }, [initialSalesOrder]);
  const [isPrintPreview, setIsPrintPreview] = useState(initialPrintPreview);
  const toast = useToast();
  const [isCreatingInvoice, startInvoiceTransition] = useTransition();
  const [isUpdatingStatus, startStatusTransition] = useTransition();

  // Modal Superadmin: Koreksi Tanggal SO & Edit Item SO
  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [editSoDate, setEditSoDate] = useState(
    initialSalesOrder.created_at
      ? todayJakartaISO(new Date(initialSalesOrder.created_at))
      : todayJakartaISO(),
  );
  const [isSavingDate, setIsSavingDate] = useState(false);
  const [isItemsModalOpen, setIsItemsModalOpen] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);

  const enterPrintPreview = () => {
    setIsPrintPreview(true);
    router.replace(`/dashboard/sales-orders/${salesOrder.id}?print=1`, {
      scroll: false,
    });
  };

  const exitPrintPreview = () => {
    setIsPrintPreview(false);
    router.replace(`/dashboard/sales-orders/${salesOrder.id}`, {
      scroll: false,
    });
  };

  const handleSaveSoDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setIsSavingDate(true);
    try {
      const res = await updateSalesOrderDateSuperAdminAction(
        salesOrder.id,
        editSoDate,
      );
      if (!res.success) throw new Error(res.error);
      setSalesOrder({ ...salesOrder, created_at: res.created_at });
      setIsDateModalOpen(false);
      toast.success("Tanggal Sales Order berhasil dikoreksi.", "Sukses");
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal mengoreksi tanggal: ${getErrorMessage(error)}`,
        "Error",
      );
    } finally {
      setIsSavingDate(false);
    }
  };

  const handlePrint = () => window.print();

  const handleUpdateStatus = (newStatus: string) => {
    if (newStatus === "Completed") {
      toast.error(
        "Status Completed hanya bisa diubah otomatis oleh sistem ketika semua Surat Jalan (DO) sudah terkirim!",
        "Error",
      );
      return;
    }
    if (newStatus === "Cancelled" && (hasDO || hasInvoice)) {
      toast.error(
        "Tidak bisa membatalkan SO ini karena Surat Jalan (DO) atau Invoice sudah diterbitkan!",
        "Error",
      );
      return;
    }
    startStatusTransition(async () => {
      try {
        await updateSalesOrderStatusAction(salesOrder.id, newStatus);
        setSalesOrder({ ...salesOrder, status: newStatus });
        router.refresh();
      } catch (error) {
        toast.error(
          `Gagal mengupdate status: ${getErrorMessage(error)}`,
          "Error",
        );
      }
    });
  };

  const addressOptions: BillingAddressOption[] =
    customerAddresses.length > 0
      ? customerAddresses
      : address
        ? [
            {
              id: address.id,
              address_type: address.address_type,
              complete_address: address.complete_address,
              pic_name: address.pic_name,
              pic_phone: address.pic_phone,
            },
          ]
        : [];

  const defaultBillingAddressId =
    addressOptions.find((a) => a.address_type?.toLowerCase() === "billing")?.id ||
    addressOptions.find((a) => a.id === salesOrder.address_id)?.id ||
    addressOptions[0]?.id ||
    salesOrder.address_id;

  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [invDeliveryTerm, setInvDeliveryTerm] = useState(initialFranco);
  const [invPaymentCategory, setInvPaymentCategory] = useState<PaymentCategory>(
    "Payment on Delivery (POD)",
  );
  const [invDueTermValue, setInvDueTermValue] = useState<string>("30");
  const [invDueTermUnit, setInvDueTermUnit] = useState<DueTermUnit>("Hari");
  const [invAddressId, setInvAddressId] = useState(defaultBillingAddressId);
  const [invDiscountAmount, setInvDiscountAmount] = useState<number>(0);

  const soItemsSubTotal = items.reduce(
    (sum, it) => sum + Number(it.total_price || 0),
    0,
  );

  const totalOrderedQty = items.reduce((s, it) => s + Number(it.qty || 0), 0);
  const totalDeliveredQty = items.reduce(
    (s, it) => s + Number(deliveredQtyByItem[it.id] ?? 0),
    0,
  );
  const totalBoughtQty = items.reduce(
    (s, it) => s + Number(boughtQtyByItem[it.id] ?? 0),
    0,
  );
  const totalRemainingQty = Math.max(0, totalOrderedQty - totalDeliveredQty);
  const deliveryPct =
    totalOrderedQty > 0
      ? Math.min(100, Math.round((totalDeliveredQty / totalOrderedQty) * 100))
      : 0;
  const totalPurchaseAmount = relatedPurchases.reduce(
    (s, p) => s + p.grand_total,
    0,
  );

  const parsedDueTermValue =
    invDueTermValue.trim() !== "" && Number(invDueTermValue) >= 0
      ? Math.floor(Number(invDueTermValue))
      : 0;
  const previewDueDateISO = computeInvoiceDueDateISO(
    todayJakartaISO(),
    parsedDueTermValue,
    invDueTermUnit,
  );

  const [isMarkDoModalOpen, setIsMarkDoModalOpen] = useState(false);
  const [markRefSoId, setMarkRefSoId] = useState("");
  const [markReason, setMarkReason] = useState("");
  const [isMarkingDo, setIsMarkingDo] = useState(false);

  const [isUnmarkDoModalOpen, setIsUnmarkDoModalOpen] = useState(false);
  const [unmarkReason, setUnmarkReason] = useState("");
  const [isUnmarkingDo, setIsUnmarkingDo] = useState(false);

  const [isShortCloseModalOpen, setIsShortCloseModalOpen] = useState(false);
  const [shortCloseReason, setShortCloseReason] = useState("");
  const [isShortClosing, setIsShortClosing] = useState(false);

  const [isPostInvoiceCloseModalOpen, setIsPostInvoiceCloseModalOpen] =
    useState(false);
  const [postInvoiceCloseReason, setPostInvoiceCloseReason] = useState("");
  const [isPostInvoiceClosing, setIsPostInvoiceClosing] = useState(false);

  const [isEditDoMetaModalOpen, setIsEditDoMetaModalOpen] = useState(false);
  const [editMetaRefSoId, setEditMetaRefSoId] = useState(
    salesOrder.reference_so_id ?? "",
  );
  const [editMetaReason, setEditMetaReason] = useState(
    salesOrder.delivery_only_reason ?? "",
  );
  const [isSavingDoMeta, setIsSavingDoMeta] = useState(false);

  const isNotBilled = isSoNotBilled(salesOrder, hasInvoice);
  const itemsLockReason = hasInvoice
    ? "Item terkunci (Invoice sudah terbit)"
    : salesOrder.is_delivery_only && hasDO
      ? "Item terkunci (DO sudah terbit)"
      : null;

  const handleSaveDeliveryOnlyMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMetaRefSoId || !editMetaReason.trim()) {
      toast.warning("SO Referensi dan alasan wajib diisi.");
      return;
    }
    setIsSavingDoMeta(true);
    try {
      const res = await updateSalesOrderDeliveryOnlyMetaAction(salesOrder.id, {
        referenceSoId: editMetaRefSoId,
        reason: editMetaReason.trim(),
      });
      if (!res.success) throw new Error(res.error);
      toast.success("Referensi & alasan Delivery-Only berhasil diperbarui.");
      setIsEditDoMetaModalOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), "Gagal");
    } finally {
      setIsSavingDoMeta(false);
    }
  };

  const handleMarkDeliveryOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markRefSoId || !markReason.trim()) {
      toast.warning("SO Referensi dan alasan wajib diisi.");
      return;
    }
    setIsMarkingDo(true);
    try {
      const res = await markSalesOrderDeliveryOnlyAction(salesOrder.id, {
        referenceSoId: markRefSoId,
        reason: markReason.trim(),
      });
      if (!res.success) throw new Error(res.error);
      toast.success("Sales Order berhasil ditandai sebagai Delivery-Only.");
      setIsMarkDoModalOpen(false);
      setMarkRefSoId("");
      setMarkReason("");
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), "Gagal");
    } finally {
      setIsMarkingDo(false);
    }
  };

  const handleUnmarkDeliveryOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unmarkReason.trim()) {
      toast.warning("Alasan pelepasan tanda Delivery-Only wajib diisi.");
      return;
    }
    setIsUnmarkingDo(true);
    try {
      const res = await unmarkSalesOrderDeliveryOnlyAction(salesOrder.id, {
        reason: unmarkReason.trim(),
      });
      if (!res.success) throw new Error(res.error);
      setSalesOrder((prev) => ({
        ...prev,
        is_delivery_only: false,
        reference_so_id: null,
        reference_invoice_id: null,
        delivery_only_reason: `Dilepas: ${unmarkReason.trim()}`,
        grand_total: res.grand_total,
      }));
      toast.success("Tanda Delivery-Only berhasil dilepas dan nilai SO dihitung ulang.");
      setIsUnmarkDoModalOpen(false);
      setUnmarkReason("");
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), "Gagal");
    } finally {
      setIsUnmarkingDo(false);
    }
  };

  const canShortClose =
    canOperateAdmin &&
    hasDO &&
    totalDeliveredQty > 0 &&
    totalRemainingQty > 0 &&
    !hasInvoice &&
    !salesOrder.short_closed_at &&
    salesOrder.status !== "Cancelled";

  const canPostInvoiceClose =
    isSuperAdmin &&
    hasInvoice &&
    hasDO &&
    totalDeliveredQty > 0 &&
    totalRemainingQty > 0 &&
    !salesOrder.short_closed_at &&
    salesOrder.status !== "Cancelled" &&
    salesOrder.status !== "Completed";

  const handlePostInvoiceCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postInvoiceCloseReason.trim()) {
      toast.warning("Alasan penutupan sisa kirim wajib diisi.");
      return;
    }
    setIsPostInvoiceClosing(true);
    try {
      const res = await closeSalesOrderPostInvoiceAction(salesOrder.id, {
        reason: postInvoiceCloseReason.trim(),
      });
      if (!res.success) throw new Error(res.error);
      setSalesOrder((prev) => ({
        ...prev,
        status: "Completed",
        short_closed_at: res.short_closed_at,
        short_closed_qty: res.short_closed_qty,
        short_close_reason: postInvoiceCloseReason.trim(),
      }));
      toast.success(
        `Sisa kirim (${res.short_closed_qty} unit) berhasil ditutup. Status SO menjadi Completed tanpa mengubah Invoice.`,
      );
      setIsPostInvoiceCloseModalOpen(false);
      setPostInvoiceCloseReason("");
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), "Gagal Menutup Sisa Kirim");
    } finally {
      setIsPostInvoiceClosing(false);
    }
  };

  const shortClosePreviewItems = items
    .map((it) => {
      const ordered = Number(it.qty || 0);
      const delivered = Math.min(ordered, Number(deliveredQtyByItem[it.id] ?? 0));
      const remaining = Math.max(0, ordered - delivered);
      const unitPrice = Number(it.unit_price || 0);
      const discount = Number(it.discount || 0);
      const nextTotal = salesOrder.is_delivery_only
        ? 0
        : Math.max(0, Math.round(delivered * unitPrice * (1 - discount / 100)));
      return {
        id: it.id,
        part_code: it.part_code || it.products?.part_code || "-",
        part_name: it.part_name || it.products?.part_name || "-",
        unit: it.unit || it.products?.unit || "PCS",
        ordered,
        delivered,
        remaining,
        nextTotal,
      };
    })
    .filter((row) => row.remaining > 0);

  const shortClosePreviewGrandTotal = items.reduce((sum, it) => {
    if (salesOrder.is_delivery_only) return 0;
    const ordered = Number(it.qty || 0);
    const delivered = Math.min(ordered, Number(deliveredQtyByItem[it.id] ?? 0));
    if (delivered <= 0) return sum;
    const unitPrice = Number(it.unit_price || 0);
    const discount = Number(it.discount || 0);
    return sum + Math.max(0, Math.round(delivered * unitPrice * (1 - discount / 100)));
  }, 0);

  const handleShortCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortCloseReason.trim()) {
      toast.warning("Alasan short-close wajib diisi.");
      return;
    }
    setIsShortClosing(true);
    try {
      const res = await shortCloseSalesOrderAction(salesOrder.id, {
        reason: shortCloseReason.trim(),
      });
      if (!res.success) throw new Error(res.error);
      setSalesOrder((prev) => ({
        ...prev,
        status: "Completed",
        grand_total: res.grand_total,
        short_closed_at: res.short_closed_at,
        short_closed_qty: res.short_closed_qty,
        short_close_reason: shortCloseReason.trim(),
      }));
      toast.success(
        `Short-close berhasil (${res.short_closed_qty} unit sisa ditutup). SO siap ditagihkan sesuai qty terkirim.`,
      );
      setIsShortCloseModalOpen(false);
      setShortCloseReason("");
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), "Gagal Short-Close");
    } finally {
      setIsShortClosing(false);
    }
  };

  const handleCreateDO = () => {
    router.push(`/dashboard/delivery-orders/create?so_id=${salesOrder.id}`);
  };

  const handleOpenInvoiceModal = () => {
    setInvDeliveryTerm(initialFranco);
    setInvPaymentCategory("Payment on Delivery (POD)");
    setInvDueTermValue("30");
    setInvDueTermUnit("Hari");
    setInvAddressId(defaultBillingAddressId);
    setInvDiscountAmount(0);
    setIsInvoiceModalOpen(true);
  };

  const handleCreateInvoiceSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (invDueTermValue.trim() === "" || Number(invDueTermValue) < 0) {
      toast.warning("Term jatuh tempo wajib diisi angka 0 atau lebih.");
      return;
    }
    if (!invAddressId) {
      toast.warning("Alamat billing wajib dipilih.");
      return;
    }

    startInvoiceTransition(async () => {
      try {
        const { invoice_id, invoice_number } = await createInvoiceFromSoAction(
          salesOrder.id,
          {
            deliveryTerm: invDeliveryTerm.trim() || null,
            paymentCategory: invPaymentCategory,
            dueTermValue: parsedDueTermValue,
            dueTermUnit: invDueTermUnit,
            addressId: invAddressId,
            discountAmount: invDiscountAmount,
          },
        );
        setIsInvoiceModalOpen(false);
        toast.success(
          `Luar biasa! Invoice ${invoice_number} berhasil digenerate oleh sistem.`,
          "Success",
        );
        router.push(
          invoice_id
            ? `/dashboard/invoices/${invoice_id}`
            : "/dashboard/invoices",
        );
      } catch (error) {
        toast.error(
          `Gagal membuat Invoice: ${getErrorMessage(error)}`,
          "Error",
        );
      }
    });
  };

  const isStatusLocked =
    salesOrder.status === "Completed" || hasDO || hasInvoice;
  const isActionable =
    salesOrder.status !== "Cancelled" && salesOrder.status !== "Completed";

  const relatedCount =
    (documentChain.quotation ? 1 : 0) +
    documentChain.deliveryOrders.length +
    documentChain.invoices.length +
    documentChain.purchases.length;

  // ── MODE PRATINJAU CETAK (?print=1) ──
  if (isPrintPreview) {
    return (
      <div className="space-y-5 pb-10 print:m-0 print:p-0 print:space-y-0 text-black">
        <PrintPreviewToolbar
          title={`Pratinjau Cetak (Form Cek Barang) - ${salesOrder.so_number}`}
          subtitle={`${customer?.company_name || "-"} · PO: ${salesOrder.po_number || "-"}`}
          onExitPreview={exitPrintPreview}
          onPrint={handlePrint}
        />
        <div className="bg-slate-100/80 border border-slate-200 rounded-xl py-6 px-2 sm:px-6 print:bg-transparent print:border-none print:p-0">
          <SalesOrderPrintSheet
            salesOrder={salesOrder}
            customer={customer}
            address={address}
            items={items}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="print:hidden">
        <DetailLayout
          breadcrumbs={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "Sales Order (SO)", href: "/dashboard/sales-orders" },
            { label: salesOrder.so_number },
          ]}
          backHref={
            canOperateAdmin
              ? "/dashboard/sales-orders"
              : "/dashboard/monitoring?tab=pesanan"
          }
          backLabel={
            canOperateAdmin
              ? "Kembali ke Daftar Sales Order"
              : "Kembali ke Monitoring"
          }
          title={salesOrder.so_number}
          subtitle={`${customer?.company_name || "-"} · PO: ${salesOrder.po_number || "-"}`}
          statusBadge={
            <div className="flex flex-wrap items-center gap-2">
              <SalesOrderStatusBadge
                status={salesOrder.status}
                hasInvoice={hasInvoice}
              />
              {salesOrder.is_delivery_only ? (
                <StatusBadge tone="neutral" dot>
                  Delivery-Only - Tidak Ditagih
                </StatusBadge>
              ) : isNotBilled ? (
                <StatusBadge tone="neutral" dot>
                  Tidak Ditagih
                </StatusBadge>
              ) : null}
              {salesOrder.short_closed_at && (
                <StatusBadge
                  tone="warning"
                  dot
                  title={salesOrder.short_close_reason || "Sisa pesanan ditutup (Short-Closed)"}
                >
                  Short-Closed ({Number(salesOrder.short_closed_qty ?? 0)} ditutup)
                </StatusBadge>
              )}
              {site?.code && (
                <StatusBadge
                  tone="info"
                  className="font-mono"
                  title={site.name}
                >
                  Site: {site.code} - {site.name}
                </StatusBadge>
              )}
              {canOperateAdmin && !isStatusLocked && (
                <select
                  aria-label="Ubah status Sales Order"
                  value={salesOrder.status || ""}
                  onChange={(e) => handleUpdateStatus(e.target.value)}
                  disabled={isUpdatingStatus}
                  className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
                >
                  <option value="Open">Open</option>
                  <option value="Processing">Processing</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              )}
            </div>
          }
          actions={
            <>
              {canOperateAdmin && isActionable ? (
                <button
                  type="button"
                  onClick={handleCreateDO}
                  className="btn-secondary min-h-[44px] sm:min-h-[38px] text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                >
                  <Truck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Buat DO</span>
                </button>
              ) : null}

              {canOperateAdmin &&
              !hasInvoice &&
              !salesOrder.is_delivery_only &&
              salesOrder.status !== "Cancelled" ? (
                <button
                  type="button"
                  disabled={isCreatingInvoice}
                  onClick={handleOpenInvoiceModal}
                  className="btn-secondary min-h-[44px] sm:min-h-[38px] text-xs text-blue-700 border-blue-200 hover:bg-blue-50"
                >
                  <Receipt className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isCreatingInvoice ? "Memproses..." : "Buat Invoice"}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={handlePrint}
                className="btn-primary min-h-[44px] sm:min-h-[38px] text-xs"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Cetak PDF</span>
              </button>

              {/* Menu Overflow untuk aksi sekunder & Superadmin agar action bar rapi di HP/Tablet */}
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
                {isActionMenuOpen ? (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setIsActionMenuOpen(false)}
                    />
                    <div className="absolute left-0 sm:left-auto sm:right-0 top-[calc(100%+6px)] z-50 w-60 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setIsActionMenuOpen(false);
                          enterPrintPreview();
                        }}
                        className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 text-left"
                      >
                        <Eye className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                        <span>Pratinjau Cetak</span>
                      </button>

                      {canOperateAdmin && salesOrder.status !== "Cancelled" ? (
                        <Link
                          href={`/dashboard/purchases/tambah?so_id=${salesOrder.id}`}
                          onClick={() => setIsActionMenuOpen(false)}
                          className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                          <span>Catat Pembelian</span>
                        </Link>
                      ) : null}

                      {canShortClose ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionMenuOpen(false);
                            setIsShortCloseModalOpen(true);
                          }}
                          className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-amber-800 hover:bg-amber-50 text-left"
                        >
                          <PackageCheck className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                          <span>Short-Close Sisa ({totalRemainingQty})</span>
                        </button>
                      ) : null}

                      {isSuperAdmin ? (
                        <div className="border-t border-slate-100 mt-1 pt-1">
                          {canPostInvoiceClose ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsActionMenuOpen(false);
                                setIsPostInvoiceCloseModalOpen(true);
                              }}
                              className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-amber-800 hover:bg-amber-50 text-left"
                            >
                              <PackageCheck
                                className="w-4 h-4 text-amber-700 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                Tutup Sisa Kirim ({totalRemainingQty})
                              </span>
                            </button>
                          ) : null}
                          {itemsLockReason ? (
                            <div
                              title={itemsLockReason}
                              className="px-3.5 py-2 text-[11px] font-medium text-slate-500 flex items-start gap-2"
                            >
                              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{itemsLockReason}</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setIsActionMenuOpen(false);
                                setIsItemsModalOpen(true);
                              }}
                              className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 text-left"
                            >
                              <FileEdit className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                              <span>Edit Item</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setIsActionMenuOpen(false);
                              setEditSoDate(
                                salesOrder.created_at
                                  ? todayJakartaISO(new Date(salesOrder.created_at))
                                  : todayJakartaISO(),
                              );
                              setIsDateModalOpen(true);
                            }}
                            className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 text-left"
                          >
                            <Calendar className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                            <span>Koreksi Tanggal</span>
                          </button>

                          {!salesOrder.is_delivery_only &&
                          !hasInvoice &&
                          salesOrder.status !== "Cancelled" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsActionMenuOpen(false);
                                setIsMarkDoModalOpen(true);
                              }}
                              className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 text-left"
                            >
                              <Truck className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                              <span>Tandai Delivery-Only</span>
                            </button>
                          ) : null}

                          {salesOrder.is_delivery_only &&
                          salesOrder.status !== "Cancelled" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsActionMenuOpen(false);
                                setIsUnmarkDoModalOpen(true);
                              }}
                              className="w-full min-h-[40px] flex items-center gap-2 px-3.5 py-2 font-semibold text-amber-800 hover:bg-amber-50 text-left"
                            >
                              <Truck className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                              <span>Lepas Delivery-Only</span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            </>
          }
          summaryCards={[
            {
              label: "Nilai Pesanan (SO)",
              value: fmtRp(Number(salesOrder.grand_total ?? soItemsSubTotal)),
              hint: `${items.length} baris · ${totalOrderedQty} total qty`,
              tone: "accent",
            },
            {
              label: "Progress Pengiriman",
              value: `${totalDeliveredQty} / ${totalOrderedQty} (${deliveryPct}%)`,
              hint:
                totalRemainingQty > 0
                  ? `Sisa kirim: ${totalRemainingQty} unit`
                  : "Seluruh item sudah terkirim",
              tone: totalRemainingQty === 0 ? "success" : "warning",
            },
            {
              label: "Progress Pembelian Vendor",
              value: `${totalBoughtQty} / ${totalOrderedQty} unit`,
              hint:
                relatedPurchases.length > 0
                  ? `${relatedPurchases.length} transaksi · ${fmtRp(totalPurchaseAmount)}`
                  : "Belum ada pembelian vendor",
            },
            {
              label: "Status Penagihan",
              value: isNotBilled
                ? "Tidak Ditagih"
                : hasInvoice
                  ? "Sudah Ditagih"
                  : "Belum Ditagih",
              hint: salesOrder.is_delivery_only
                ? `Delivery-Only · ${documentChain.deliveryOrders.length} DO`
                : `${documentChain.deliveryOrders.length} DO · ${documentChain.invoices.length} Invoice`,
              tone: isNotBilled
                ? "default"
                : hasInvoice
                  ? "success"
                  : "default",
            },
          ]}
          tabs={[
            {
              id: "ringkasan",
              label: "Ringkasan & Item",
              count: items.length,
              content: (
                <div className="space-y-4">
                  {/* Banner Info Short-Closed */}
                  {salesOrder.short_closed_at && (
                    <div className="bg-amber-50/70 rounded-xl border border-amber-200 shadow-sm p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                          Pesanan Ditutup Sebagian (Short-Closed Sebelum Invoice)
                        </span>
                        <StatusBadge tone="warning">
                          {Number(salesOrder.short_closed_qty ?? 0)} unit sisa ditutup ·{" "}
                          {fmtDateGB(salesOrder.short_closed_at)}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        <span className="font-semibold">Alasan:</span>{" "}
                        {salesOrder.short_close_reason || "-"}
                      </p>
                    </div>
                  )}

                  {/* Banner Referensi Delivery-Only */}
                  {salesOrder.is_delivery_only && (
                    <div className="bg-slate-50 rounded-xl border border-slate-300 shadow-sm p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          Pengiriman Pengganti (Delivery-Only - Tidak Ditagih)
                        </span>
                        <div className="flex items-center gap-2">
                          <StatusBadge tone="neutral">Rp 0 (Non-Omset)</StatusBadge>
                          {isSuperAdmin && salesOrder.status !== "Cancelled" && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditMetaRefSoId(salesOrder.reference_so_id ?? "");
                                setEditMetaReason(salesOrder.delivery_only_reason ?? "");
                                setIsEditDoMetaModalOpen(true);
                              }}
                              className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline"
                            >
                              Ubah Referensi / Alasan
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                        <div>
                          <span className="text-slate-600 block">
                            SO Referensi
                          </span>
                          {referenceSo ? (
                            <Link
                              href={`/dashboard/sales-orders/${referenceSo.id}`}
                              className="font-mono font-bold text-blue-700 hover:underline"
                            >
                              {referenceSo.so_number} (PO: {referenceSo.po_number})
                            </Link>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Invoice Referensi
                          </span>
                          {referenceInvoice ? (
                            <Link
                              href={`/dashboard/invoices/${referenceInvoice.id}`}
                              className="font-mono font-bold text-blue-700 hover:underline"
                            >
                              {referenceInvoice.invoice_number}
                            </Link>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-600 block">Alasan</span>
                          <span className="text-slate-700 font-medium">
                            {salesOrder.delivery_only_reason || "-"}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Info 2 Kolom */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Pelanggan &amp; Alamat Pengiriman (Ship To)
                      </h3>
                      <div className="space-y-1 text-sm">
                        <p className="font-bold text-slate-900">
                          {customer?.company_name || "-"}
                        </p>
                        <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                          {address?.complete_address || "-"}
                        </p>
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                          <span className="text-slate-600">ATTN: </span>
                          <span className="font-semibold text-slate-800">
                            {address?.pic_name || "-"}
                          </span>
                          {address?.pic_phone ? ` · ${address.pic_phone}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Detail Pesanan
                      </h3>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-slate-600 block">Nomor SO</span>
                          <span className="font-mono font-bold text-slate-800">
                            {salesOrder.so_number}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Customer PO
                          </span>
                          <span className="font-semibold text-slate-800">
                            {salesOrder.po_number || "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Tanggal SO
                          </span>
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {salesOrder.created_at
                              ? fmtDateID(salesOrder.created_at)
                              : "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 block">
                            Franco (dari QO)
                          </span>
                          <span className="font-semibold text-slate-800">
                            {initialFranco || "-"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* TABEL PROGRESS PER ITEM (UNTUK SEMUA ROLE YANG BERHAK) */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="erp-card-header">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Progress Item Sales Order ({items.length})
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Perbandingan Qty SO terhadap pembelian vendor,
                          pengiriman DO, dan sisa kirim.
                        </p>
                      </div>
                    </div>

                    <div
                      tabIndex={0}
                      role="region"
                      aria-label="Daftar progress barang Sales Order"
                      className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                    >
                      <table className="erp-table min-w-[920px]">
                        <thead>
                          <tr>
                            <th className="w-10 text-center">No</th>
                            <th>Part Number</th>
                            <th>Deskripsi</th>
                            <th className="text-right">Qty SO</th>
                            <th className="text-right">Sudah Dibeli</th>
                            <th className="text-right">Sudah Dikirim</th>
                            <th className="text-right">Sisa Kirim</th>
                            <th className="text-right">Harga Satuan</th>
                            <th className="text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {items.map((item, idx) => {
                            const qtySo = Number(item.qty || 0);
                            const qtyBought = Number(
                              boughtQtyByItem[item.id] ?? 0,
                            );
                            const qtyDelivered = Number(
                              deliveredQtyByItem[item.id] ?? 0,
                            );
                            const qtyRemaining = Math.max(
                              0,
                              qtySo - qtyDelivered,
                            );
                            const unit =
                              item.unit || item.products?.unit || "PCS";
                            const remark =
                              item.remark || item.products?.remark || "";

                            return (
                              <tr key={item.id}>
                                <td className="text-center text-xs text-slate-600">
                                  {idx + 1}
                                </td>
                                <td className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                                  <div>
                                    {item.part_code ||
                                      item.products?.part_code ||
                                      "-"}
                                  </div>
                                  {item.sub_code && (
                                    <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                      {item.sub_code}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <p className="font-medium text-slate-800">
                                    {item.part_name ||
                                      item.products?.part_name ||
                                      "-"}
                                  </p>
                                  {remark && (
                                    <p className="text-[11px] text-slate-600">
                                      {remark}
                                    </p>
                                  )}
                                </td>
                                <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                                  {qtySo}{" "}
                                  <span className="text-[11px] font-normal text-slate-600">
                                    {unit}
                                  </span>
                                </td>
                                <td className="text-right whitespace-nowrap">
                                  <span
                                    className={`font-semibold ${
                                      qtyBought >= qtySo
                                        ? "text-emerald-700"
                                        : qtyBought > 0
                                          ? "text-blue-700"
                                          : "text-slate-600"
                                    }`}
                                  >
                                    {qtyBought}
                                  </span>
                                </td>
                                <td className="text-right font-semibold text-emerald-700 whitespace-nowrap">
                                  {qtyDelivered}
                                </td>
                                <td className="text-right whitespace-nowrap">
                                  {qtyRemaining > 0 ? (
                                    <StatusBadge tone="warning">
                                      {qtyRemaining} {unit}
                                    </StatusBadge>
                                  ) : (
                                    <StatusBadge tone="success">
                                      0 (Selesai)
                                    </StatusBadge>
                                  )}
                                </td>
                                <td className="text-right text-slate-700 whitespace-nowrap">
                                  {fmtRp(item.unit_price || 0)}
                                </td>
                                <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                                  {fmtRp(item.total_price || 0)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="tabular-nums">
                          <tr>
                            <td
                              colSpan={3}
                              className="text-right text-xs uppercase text-slate-500"
                            >
                              Total
                            </td>
                            <td className="text-right font-bold text-slate-900">
                              {totalOrderedQty}
                            </td>
                            <td className="text-right font-bold text-slate-700">
                              {totalBoughtQty}
                            </td>
                            <td className="text-right font-bold text-emerald-700">
                              {totalDeliveredQty}
                            </td>
                            <td className="text-right font-bold text-amber-700">
                              {totalRemainingQty}
                            </td>
                            <td />
                            <td className="text-right font-bold text-slate-900 whitespace-nowrap">
                              {fmtRp(
                                Number(
                                  salesOrder.grand_total ?? soItemsSubTotal,
                                ),
                              )}
                            </td>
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
                  currentType="sales_order"
                  currentId={salesOrder.id}
                  deliveryActionSlot={
                    canOperateAdmin && isActionable ? (
                      <button
                        type="button"
                        onClick={handleCreateDO}
                        className="btn-secondary text-xs px-2.5 py-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Buat DO
                      </button>
                    ) : undefined
                  }
                  invoiceActionSlot={
                    canOperateAdmin &&
                    !hasInvoice &&
                    !salesOrder.is_delivery_only &&
                    salesOrder.status !== "Cancelled" ? (
                      <button
                        type="button"
                        onClick={handleOpenInvoiceModal}
                        className="btn-secondary text-xs px-2.5 py-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Buat Invoice
                      </button>
                    ) : undefined
                  }
                  purchaseActionSlot={
                    canOperateAdmin && salesOrder.status !== "Cancelled" ? (
                      <Link
                        href={`/dashboard/purchases/tambah?so_id=${salesOrder.id}`}
                        className="btn-secondary text-xs px-2.5 py-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Catat Pembelian
                      </Link>
                    ) : undefined
                  }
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

      {/* ── LEMBAR CETAK KHUSUS PRINT (FORM CEK TANPA NOMINAL - TETAP UTUH) ── */}
      <div className="hidden print:block text-black">
        <SalesOrderPrintSheet
          salesOrder={salesOrder}
          customer={customer}
          address={address}
          items={items}
        />
      </div>

      {/* ── MODAL BUAT INVOICE PENAGIHAN (FASE C) ── */}
      <div className="print:hidden">
        <Modal
          isOpen={isInvoiceModalOpen}
          onClose={() => {
            if (!isCreatingInvoice) setIsInvoiceModalOpen(false);
          }}
          title="Terbitkan Invoice Penagihan"
        >
          <form onSubmit={handleCreateInvoiceSubmit} className="space-y-4">
            <div>
              <label htmlFor="inv-delivery-term" className="label-modern">
                Delivery Term (Franco)
              </label>
              <input
                id="inv-delivery-term"
                name="deliveryTerm"
                type="text"
                list="so-inv-franco-options"
                value={invDeliveryTerm}
                onChange={(e) => setInvDeliveryTerm(e.target.value)}
                placeholder="Pilih atau ketik Franco (mis. Franco Site)"
                className="input-modern mt-1"
              />
              <datalist id="so-inv-franco-options">
                {FRANCO_SUGGESTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="inv-payment-category" className="label-modern">
                Kategori Pembayaran
              </label>
              <select
                id="inv-payment-category"
                name="paymentCategory"
                required
                value={invPaymentCategory}
                onChange={(e) =>
                  setInvPaymentCategory(e.target.value as PaymentCategory)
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
              <label htmlFor="inv-due-term-value" className="label-modern">
                Term Jatuh Tempo
              </label>
              <div className="grid grid-cols-2 gap-3 mt-1">
                <input
                  id="inv-due-term-value"
                  name="dueTermValue"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={invDueTermValue}
                  onChange={(e) => setInvDueTermValue(e.target.value)}
                  placeholder="Contoh: 30"
                  className="input-modern"
                />
                <select
                  id="inv-due-term-unit"
                  name="dueTermUnit"
                  aria-label="Satuan term jatuh tempo"
                  value={invDueTermUnit}
                  onChange={(e) =>
                    setInvDueTermUnit(e.target.value as DueTermUnit)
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
                  Terbit hari ini + {parsedDueTermValue} {invDueTermUnit}
                </span>
              </div>
              <span className="text-sm font-bold text-blue-900 tabular-nums">
                {fmtDateGB(previewDueDateISO)}
              </span>
            </div>

            <div>
              <label htmlFor="inv-billing-address" className="label-modern">
                Alamat Billing
              </label>
              <select
                id="inv-billing-address"
                name="addressId"
                required
                value={invAddressId}
                onChange={(e) => setInvAddressId(e.target.value)}
                className="input-modern mt-1"
              >
                {addressOptions.map((addr) => (
                  <option key={addr.id} value={addr.id}>
                    {addr.address_type} - {addr.pic_name}
                    {addr.pic_phone ? ` (${addr.pic_phone})` : ""}
                  </option>
                ))}
              </select>
              {invAddressId && (
                <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">
                    Alamat Lengkap:
                  </span>{" "}
                  {addressOptions.find((a) => a.id === invAddressId)
                    ?.complete_address || "-"}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="inv-initial-discount" className="label-modern">
                Diskon Awal (Rp)
              </label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-2.5 font-semibold text-slate-600 text-sm">
                  Rp
                </span>
                <input
                  id="inv-initial-discount"
                  name="discountAmount"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={
                    invDiscountAmount
                      ? invDiscountAmount.toLocaleString("id-ID")
                      : ""
                  }
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    let num = digits ? parseInt(digits, 10) : 0;
                    if (soItemsSubTotal > 0 && num > soItemsSubTotal) {
                      num = soItemsSubTotal;
                    }
                    setInvDiscountAmount(num);
                  }}
                  className="input-modern pl-10 font-semibold text-slate-800"
                />
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Kosongkan atau isi 0 bila tanpa diskon awal.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isCreatingInvoice}
                onClick={() => setIsInvoiceModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCreatingInvoice}
                className="btn-primary"
              >
                {isCreatingInvoice ? "Menerbitkan..." : "Terbitkan Invoice"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL KOREKSI TANGGAL SO (KHUSUS SUPERADMIN) */}
        <Modal
          isOpen={isDateModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isSavingDate) setIsDateModalOpen(false);
          }}
          title="Koreksi Tanggal Sales Order (Superadmin)"
        >
          <form onSubmit={handleSaveSoDate} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
              Mengubah tanggal pesanan pada cetakan SO{" "}
              <strong>{salesOrder.so_number}</strong>, Monitoring, dan laporan.
              Tercatat otomatis di Audit Log.
            </div>
            <div>
              <label htmlFor="sa-so-date" className="label-modern">
                Tanggal Sales Order
              </label>
              <input
                id="sa-so-date"
                type="date"
                required
                value={editSoDate}
                onChange={(e) => setEditSoDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isSavingDate}
                onClick={() => setIsDateModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingDate}
                className="btn-primary"
              >
                {isSavingDate ? "Menyimpan..." : "Simpan Tanggal"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL TANDAI DELIVERY-ONLY (KHUSUS SUPERADMIN) */}
        <Modal
          isOpen={isMarkDoModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isMarkingDo) setIsMarkDoModalOpen(false);
          }}
          title="Tandai SO sebagai Delivery-Only (Superadmin)"
        >
          <form onSubmit={handleMarkDeliveryOnly} className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800 leading-relaxed">
              SO ini akan diubah menjadi <strong>Tidak Ditagih (Rp 0)</strong>.
              Harga satuan per item tetap tersimpan sebagai referensi, tetapi{" "}
              <code className="font-mono">total_price</code> dan{" "}
              <code className="font-mono">grand_total</code> dinolkan dan SO
              tidak dapat diterbitkan Invoice. DO yang sudah ada tetap sah.
            </div>
            <div>
              <label className="label-modern">
                SO Referensi (Ber-Invoice Aktif) *
              </label>
              {referenceSoOptions.length === 0 ? (
                <div className="mt-1 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  Pelanggan ini belum memiliki SO lain dengan Invoice aktif untuk
                  dijadikan referensi.
                </div>
              ) : (
                <select
                  required
                  value={markRefSoId}
                  onChange={(e) => setMarkRefSoId(e.target.value)}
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
              <label className="label-modern">Alasan *</label>
              <textarea
                required
                rows={3}
                value={markReason}
                onChange={(e) => setMarkReason(e.target.value)}
                placeholder="Misal: SO pengganti atas item yang sudah lunas di SO referensi..."
                className="input-modern mt-1 text-xs"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isMarkingDo}
                onClick={() => setIsMarkDoModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isMarkingDo || referenceSoOptions.length === 0}
                className="btn-primary"
              >
                {isMarkingDo ? "Menyimpan..." : "Tandai Delivery-Only"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL TUTUP SISA KIRIM PASCA-INVOICE (KHUSUS SUPERADMIN) */}
        <Modal
          isOpen={isPostInvoiceCloseModalOpen && canPostInvoiceClose}
          onClose={() => {
            if (!isPostInvoiceClosing) setIsPostInvoiceCloseModalOpen(false);
          }}
          title={`Tutup Sisa Kirim (Pasca-Invoice) - ${salesOrder.so_number}`}
          maxWidthClass="md:max-w-2xl"
        >
          <form onSubmit={handlePostInvoiceCloseSubmit} className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-950 leading-relaxed space-y-1">
              <p>
                Status SO akan diubah menjadi <strong>Completed</strong> dan
                sisa kirim sebanyak <strong>{totalRemainingQty} unit</strong>{" "}
                akan ditutup <strong>tanpa membuat DO baru</strong>.
              </p>
              <p>
                Daftar item SO, nilai pesanan (
                <strong>
                  {fmtRp(Number(salesOrder.grand_total ?? soItemsSubTotal))}
                </strong>
                ), dan <strong>Invoice yang sudah terbit tidak diubah</strong>.
              </p>
            </div>

            {shortClosePreviewItems.length > 0 ? (
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  Rincian Sisa Kirim yang Ditutup ({shortClosePreviewItems.length})
                </div>
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Rincian sisa kirim yang ditutup"
                  className="overflow-x-auto max-h-48 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                >
                  <table className="erp-table text-xs">
                    <thead>
                      <tr>
                        <th>Part</th>
                        <th className="text-right">Qty SO</th>
                        <th className="text-right">Terkirim DO</th>
                        <th className="text-right">Sisa Ditutup</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {shortClosePreviewItems.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <div className="font-mono font-semibold text-slate-900">
                              {row.part_code}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {row.part_name}
                            </div>
                          </td>
                          <td className="text-right text-slate-700">
                            {row.ordered} {row.unit}
                          </td>
                          <td className="text-right font-semibold text-emerald-700">
                            {row.delivered} {row.unit}
                          </td>
                          <td className="text-right font-semibold text-amber-800">
                            {row.remaining} {row.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <div>
              <label
                htmlFor="post-invoice-close-reason"
                className="label-modern"
              >
                Alasan Penutupan Sisa Kirim *
              </label>
              <textarea
                id="post-invoice-close-reason"
                required
                rows={3}
                value={postInvoiceCloseReason}
                onChange={(e) => setPostInvoiceCloseReason(e.target.value)}
                placeholder="Misal: Sisa 1 item dikirim beda brand lewat SO pengganti (Delivery-Only), harga Invoice tetap sama."
                className="input-modern mt-1 text-xs"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isPostInvoiceClosing}
                onClick={() => setIsPostInvoiceCloseModalOpen(false)}
                className="btn-secondary min-h-[44px] sm:min-h-[38px]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  isPostInvoiceClosing || !postInvoiceCloseReason.trim()
                }
                className="btn-primary min-h-[44px] sm:min-h-[38px]"
              >
                {isPostInvoiceClosing
                  ? "Menyimpan..."
                  : "Tutup Sisa & Selesaikan SO"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL SHORT-CLOSE SISA QTY SO SEBELUM INVOICE */}
        <Modal
          isOpen={isShortCloseModalOpen && canShortClose}
          onClose={() => {
            if (!isShortClosing) setIsShortCloseModalOpen(false);
          }}
          title={`Short-Close Sisa Pesanan - ${salesOrder.so_number}`}
          maxWidthClass="md:max-w-2xl"
        >
          <form onSubmit={handleShortCloseSubmit} className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 leading-relaxed space-y-1">
              <p>
                Sisa kirim sebanyak <strong>{totalRemainingQty} unit</strong> akan
                ditutup, qty SO disesuaikan ke qty yang sudah terkirim (
                <strong>{totalDeliveredQty} unit</strong>), dan status SO menjadi{" "}
                <strong>Completed</strong>.
              </p>
              {!salesOrder.is_delivery_only && (
                <p>
                  Nilai SO akan disesuaikan dari{" "}
                  <strong>
                    {fmtRp(Number(salesOrder.grand_total ?? soItemsSubTotal))}
                  </strong>{" "}
                  menjadi{" "}
                  <strong>{fmtRp(shortClosePreviewGrandTotal)}</strong> agar
                  Invoice yang diterbitkan berikutnya hanya menagih barang yang
                  sudah terkirim.
                </p>
              )}
            </div>

            {shortClosePreviewItems.length > 0 && (
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Rincian Item yang Disesuaikan ({shortClosePreviewItems.length})
                </div>
                <div className="overflow-x-auto max-h-48">
                  <table className="erp-table text-xs">
                    <thead>
                      <tr>
                        <th>Part</th>
                        <th className="text-right">Qty Awal</th>
                        <th className="text-right">Terkirim (Final)</th>
                        <th className="text-right">Ditutup</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {shortClosePreviewItems.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <div className="font-mono font-semibold text-slate-800">
                              {row.part_code}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.part_name}
                            </div>
                          </td>
                          <td className="text-right text-slate-600">
                            {row.ordered} {row.unit}
                          </td>
                          <td className="text-right font-semibold text-emerald-700">
                            {row.delivered > 0 ? (
                              `${row.delivered} ${row.unit}`
                            ) : (
                              <span className="text-rose-600">
                                0 (Dihapus dari SO)
                              </span>
                            )}
                          </td>
                          <td className="text-right font-semibold text-amber-700">
                            −{row.remaining} {row.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="short-close-reason" className="label-modern">
                Alasan Short-Close *
              </label>
              <textarea
                id="short-close-reason"
                required
                rows={3}
                value={shortCloseReason}
                onChange={(e) => setShortCloseReason(e.target.value)}
                placeholder="Misal: Sisa 2 pcs tidak jadi dipenuhi vendor / disepakati tutup pesanan dengan customer pada qty terkirim..."
                className="input-modern mt-1 text-xs"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isShortClosing}
                onClick={() => setIsShortCloseModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isShortClosing}
                className="btn-primary"
              >
                {isShortClosing ? "Memproses..." : "Konfirmasi Short-Close"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL LEPAS TANDA DELIVERY-ONLY (KHUSUS SUPERADMIN) */}
        <Modal
          isOpen={isUnmarkDoModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isUnmarkingDo) setIsUnmarkDoModalOpen(false);
          }}
          title="Lepas Tanda Delivery-Only (Superadmin)"
        >
          <form onSubmit={handleUnmarkDeliveryOnly} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
              Status Delivery-Only akan dilepas dan{" "}
              <code className="font-mono">grand_total</code> SO{" "}
              <strong>{salesOrder.so_number}</strong> akan dihitung ulang dari
              qty × harga satuan item sehingga SO kembali dapat diterbitkan
              Invoice. Surat Jalan (DO) maupun catatan pembelian yang sudah ada
              tetap sah dan tercatat di audit trail.
            </div>
            <div>
              <label htmlFor="unmark-do-reason" className="label-modern">
                Alasan Pelepasan *
              </label>
              <textarea
                id="unmark-do-reason"
                required
                rows={3}
                value={unmarkReason}
                onChange={(e) => setUnmarkReason(e.target.value)}
                placeholder="Jelaskan alasan pelepasan status Delivery-Only..."
                className="input-modern mt-1 text-xs"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isUnmarkingDo}
                onClick={() => setIsUnmarkDoModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isUnmarkingDo}
                className="btn-primary"
              >
                {isUnmarkingDo ? "Memproses..." : "Lepas Delivery-Only"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL UBAH REFERENSI & ALASAN DELIVERY-ONLY (KHUSUS SUPERADMIN) */}
        <Modal
          isOpen={isEditDoMetaModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isSavingDoMeta) setIsEditDoMetaModalOpen(false);
          }}
          title="Ubah Referensi & Alasan Delivery-Only (Superadmin)"
        >
          <form onSubmit={handleSaveDeliveryOnlyMeta} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
              Perubahan SO referensi dan alasan pengiriman pengganti tercatat
              otomatis pada audit trail dokumen.
            </div>
            <div>
              <label className="label-modern">SO Referensi (Sudah Berinvoice) *</label>
              <select
                required
                value={editMetaRefSoId}
                onChange={(e) => setEditMetaRefSoId(e.target.value)}
                className="input-modern mt-1 text-xs"
              >
                <option value="">-- Pilih SO Referensi --</option>
                {referenceSoOptions.map((opt) => (
                  <option key={opt.so_id} value={opt.so_id}>
                    {opt.so_number} · INV {opt.invoice_number} (PO: {opt.po_number})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-modern">Alasan Delivery-Only *</label>
              <textarea
                required
                rows={3}
                value={editMetaReason}
                onChange={(e) => setEditMetaReason(e.target.value)}
                placeholder="Jelaskan alasan pengiriman pengganti..."
                className="input-modern mt-1 text-xs"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isSavingDoMeta}
                onClick={() => setIsEditDoMetaModalOpen(false)}
                className="btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingDoMeta}
                className="btn-primary"
              >
                {isSavingDoMeta ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </Modal>

        {/* MODAL EDIT / GANTI ITEM SO (KHUSUS SUPERADMIN) */}
        {isSuperAdmin && (
          <EditSalesOrderItemsModal
            isOpen={isItemsModalOpen}
            onClose={() => setIsItemsModalOpen(false)}
            soId={salesOrder.id}
            soNumber={salesOrder.so_number}
            initialItems={items}
            initialGrandTotal={Number(salesOrder.grand_total ?? soItemsSubTotal)}
            hasDO={hasDO}
            hasInvoice={hasInvoice}
            isDeliveryOnly={Boolean(salesOrder.is_delivery_only)}
            products={allProducts}
            deliveredQtyByItem={deliveredQtyByItem}
            invoicedItemIds={invoicedItemIds}
            onSaved={({ grand_total, status }) => {
              setSalesOrder((prev) => ({ ...prev, grand_total, status }));
              router.refresh();
            }}
          />
        )}
      </div>
    </>
  );
}
