"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calendar,
  Eye,
  FileEdit,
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
} from "./actions";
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
          title={`Pratinjau Cetak (Form Cek Barang) — ${salesOrder.so_number}`}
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
              {site?.code && (
                <StatusBadge
                  tone="info"
                  className="font-mono"
                  title={site.name}
                >
                  Site: {site.code} — {site.name}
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
              {canOperateAdmin && isActionable && (
                <button
                  type="button"
                  onClick={handleCreateDO}
                  className="btn-secondary text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                >
                  <Truck className="w-3.5 h-3.5" />
                  Buat DO
                </button>
              )}

              {canOperateAdmin &&
                !hasInvoice &&
                salesOrder.status !== "Cancelled" && (
                  <button
                    type="button"
                    disabled={isCreatingInvoice}
                    onClick={handleOpenInvoiceModal}
                    className="btn-secondary text-xs text-blue-700 border-blue-200 hover:bg-blue-50"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    {isCreatingInvoice ? "Memproses..." : "Buat Invoice"}
                  </button>
                )}

              {canOperateAdmin && salesOrder.status !== "Cancelled" && (
                <Link
                  href={`/dashboard/purchases/tambah?so_id=${salesOrder.id}`}
                  className="btn-secondary text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Pembelian
                </Link>
              )}

              {isSuperAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsItemsModalOpen(true)}
                    className="btn-secondary text-xs"
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    Edit Item
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditSoDate(
                        salesOrder.created_at
                          ? todayJakartaISO(new Date(salesOrder.created_at))
                          : todayJakartaISO(),
                      );
                      setIsDateModalOpen(true);
                    }}
                    className="btn-secondary text-xs"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Koreksi Tanggal
                  </button>
                </>
              )}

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
              value: hasInvoice ? "Sudah Ditagih" : "Belum Ditagih",
              hint: `${documentChain.deliveryOrders.length} DO · ${documentChain.invoices.length} Invoice`,
              tone: hasInvoice ? "success" : "default",
            },
          ]}
          tabs={[
            {
              id: "ringkasan",
              label: "Ringkasan & Item",
              count: items.length,
              content: (
                <div className="space-y-4">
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
                          <span className="text-slate-400">ATTN: </span>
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
                          <span className="text-slate-400 block">Nomor SO</span>
                          <span className="font-mono font-bold text-slate-800">
                            {salesOrder.so_number}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">
                            Customer PO
                          </span>
                          <span className="font-semibold text-slate-800">
                            {salesOrder.po_number || "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">
                            Tanggal SO
                          </span>
                          <span className="font-semibold text-slate-800 tabular-nums">
                            {salesOrder.created_at
                              ? fmtDateID(salesOrder.created_at)
                              : "-"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">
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

                    <div className="overflow-x-auto">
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
                                <td className="text-center text-xs text-slate-400">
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
                                    <p className="text-[11px] text-slate-400">
                                      {remark}
                                    </p>
                                  )}
                                </td>
                                <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                                  {qtySo}{" "}
                                  <span className="text-[11px] font-normal text-slate-400">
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
                                          : "text-slate-400"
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

      {/* ── LEMBAR CETAK KHUSUS PRINT (FORM CEK TANPA NOMINAL — TETAP UTUH) ── */}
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
                <span className="absolute left-3 top-2.5 font-semibold text-slate-400 text-sm">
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
              <p className="text-[11px] text-slate-400 mt-1">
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

        {/* MODAL EDIT / GANTI ITEM SO (KHUSUS SUPERADMIN) */}
        {isSuperAdmin && (
          <EditSalesOrderItemsModal
            isOpen={isItemsModalOpen}
            onClose={() => setIsItemsModalOpen(false)}
            soId={salesOrder.id}
            soNumber={salesOrder.so_number}
            initialItems={items}
            initialGrandTotal={Number(salesOrder.grand_total ?? soItemsSubTotal)}
            hasInvoice={hasInvoice}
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
