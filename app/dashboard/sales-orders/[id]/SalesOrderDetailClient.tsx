"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/components/ui/Alert";
import { IS_PURCHASING_ENABLED } from "@/lib/feature-flags";
import Modal from "@/components/ui/Modal";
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
import SalesOrderPrintSheet from "./SalesOrderPrintSheet";

export type SalesOrderItemWithProduct = Tables<"sales_order_items"> & {
  products: Pick<Tables<"products">, "part_code" | "part_name" | "unit" | "remark"> | null;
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
  items,
  hasDO,
  hasInvoice,
  initialFranco = "",
  customerAddresses = [],
  relatedPurchases = [],
  userRole = null,
  allProducts = [],
  deliveredQtyByItem = {},
  invoicedItemIds = [],
}: {
  salesOrder: Tables<"sales_orders">;
  customer: Tables<"customers"> | null;
  address: Tables<"customer_addresses"> | null;
  items: SalesOrderItemWithProduct[];
  hasDO: boolean;
  hasInvoice: boolean;
  initialFranco?: string;
  customerAddresses?: BillingAddressOption[];
  relatedPurchases?: RelatedPurchaseSummary[];
  userRole?: string | null;
  allProducts?: SoProductOption[];
  deliveredQtyByItem?: Record<string, number>;
  invoicedItemIds?: string[];
}) {
  const isSuperAdmin = userRole === "superadmin";
  const canOperateAdmin = userRole === "admin" || isSuperAdmin;
  const router = useRouter();
  const [salesOrder, setSalesOrder] = useState<Tables<"sales_orders">>(initialSalesOrder);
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
      toast.error(`Gagal mengoreksi tanggal: ${getErrorMessage(error)}`, "Error");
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
        toast.error(`Gagal mengupdate status: ${getErrorMessage(error)}`, "Error");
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
          invoice_id ? `/dashboard/invoices/${invoice_id}` : "/dashboard/invoices",
        );
      } catch (error) {
        toast.error(`Gagal membuat Invoice: ${getErrorMessage(error)}`, "Error");
      }
    });
  };
  const isStatusLocked =
    salesOrder.status === "Completed" || hasDO || hasInvoice;
  const isActionable =
    salesOrder.status !== "Cancelled" && salesOrder.status !== "Completed";
  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-6 pb-10 print:m-0 print:p-0 print:max-w-none text-black relative">
      {/* KONTROL UI (GAYA MODERN FIT TO A4) */}
      <div className="print:hidden w-full max-w-[210mm] mx-auto card-modern p-4 sm:p-5 md:p-6 border-l-4 border-l-slate-800 animate-in fade-in slide-in-from-top-4 duration-500 mb-6">
        <div className="doc-header-row">
          {/* Kiri: Tombol Kembali & Status (sejajar di mobile) */}
          <div className="flex flex-row items-center gap-2 sm:gap-4 min-w-0">
            <Link
              href={canOperateAdmin ? "/dashboard/sales-orders" : "/dashboard/monitoring?tab=pesanan"}
              aria-label="Kembali"
              title={canOperateAdmin ? "Kembali" : "Kembali ke Monitoring"}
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
            <div className="min-w-0">
              <span className="hidden sm:block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                Status SO
              </span>
              <select
                value={salesOrder.status || ""}
                onChange={(e) => handleUpdateStatus(e.target.value)}
                disabled={!canOperateAdmin || isStatusLocked || isUpdatingStatus}
                title="Status Sales Order"
                className={`input-modern font-bold h-10 sm:h-[42px] w-[112px] text-[10px] px-2 sm:text-sm sm:px-3 sm:w-44 ${!canOperateAdmin || isStatusLocked ? "opacity-80 cursor-not-allowed" : ""
                  }`}
              >
                <option value="Open">Open</option>
                <option value="Processing">Processing</option>
                {salesOrder.status === "Completed" && (
                  <option value="Completed">Completed</option>
                )}
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          {/* Kanan: Action Buttons */}
          <div className="flex flex-row items-center sm:flex-wrap md:justify-end gap-2 sm:gap-2.5 shrink-0">
            {canOperateAdmin && (isActionable || hasDO || hasInvoice) && (
              <div className="flex items-center gap-2 sm:gap-2.5">
                {/* Tombol Buat DO: tetap tersedia selama SO belum Completed/Cancelled → mendukung DO partial */}
                {isActionable && (
                  <button
                    onClick={handleCreateDO}
                    title="Buat Surat Jalan (DO)"
                    aria-label="Buat Surat Jalan (DO)"
                    className="btn-icon-mobile inline-flex items-center justify-center sm:h-[42px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm transition-colors shadow-sm"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17a2 2 0 11-4 0 2 2 0 014 0zm10 0a2 2 0 11-4 0 2 2 0 014 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1h-3m3 0h2a1 1 0 001-1v-3.586a1 1 0 00-.293-.707l-2.414-2.414A1 1 0 0016.586 8H13v8z" />
                    </svg>
                    <span className="btn-label">Buat DO</span>
                  </button>
                )}
                {/* Tombol Lihat DO: muncul kalau sudah ada minimal 1 DO */}
                {hasDO && (
                  <Link
                    href="/dashboard/delivery-orders"
                    title="Lihat Surat Jalan (DO)"
                    aria-label="Lihat Surat Jalan (DO)"
                    className="btn-icon-mobile inline-flex items-center justify-center sm:h-[42px] sm:gap-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl font-bold text-sm transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="btn-label">Lihat DO</span>
                  </Link>
                )}
                {!hasInvoice && salesOrder.status !== "Cancelled" ? (
                  <button
                    onClick={handleOpenInvoiceModal}
                    disabled={isCreatingInvoice}
                    title="Buat Invoice"
                    aria-label="Buat Invoice"
                    className="btn-icon-mobile inline-flex items-center justify-center sm:h-[42px] bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-60"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <span className="btn-label">
                      {isCreatingInvoice ? "Memproses…" : "Buat INV"}
                    </span>
                  </button>
                ) : hasInvoice ? (
                  <Link href="/dashboard/invoices"
                    title="Lihat Invoice"
                    aria-label="Lihat Invoice"
                    className="btn-icon-mobile inline-flex items-center justify-center sm:h-[42px] sm:gap-1.5 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-xl font-bold text-sm transition-colors">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="btn-label">Lihat INV</span>
                  </Link>
                ) : null}
              </div>
            )}
            {/* Tombol Print */}
            <button
              onClick={handlePrint}
              title="Cetak PDF"
              aria-label="Cetak PDF"
              className="btn-icon-mobile inline-flex items-center justify-center sm:h-[42px] bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-sm transition-colors shadow-sm"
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
          </div>
        </div>

        {/* BAR KOREKSI KHUSUS SUPERADMIN (RAPI & TIDAK MEMADATI HEADER) */}
        {isSuperAdmin && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-600" />
              Koreksi Superadmin
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsItemsModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-colors shadow-sm"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Edit / Ganti Item SO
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-bold transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Koreksi Tanggal SO
              </button>
            </div>
          </div>
        )}
      </div>
      <SalesOrderPrintSheet
        salesOrder={salesOrder}
        customer={customer}
        address={address}
        items={items}
      />

      {/* DAFTAR RINGKAS PEMBELIAN TERKAIT — HANYA DI LAYAR (TIDAK IKUT CETAKAN SO) */}
      {IS_PURCHASING_ENABLED && (
      <div className="print:hidden w-full max-w-[210mm] mx-auto card-modern overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-800">
              Pembelian Terkait ({relatedPurchases.length})
            </h2>
            <p className="text-xs text-slate-500">
              Daftar pembelian vendor untuk pesanan ini (hanya tampil di layar,
              tidak ikut dicetak).
            </p>
          </div>
          {canOperateAdmin && salesOrder.status !== "Cancelled" && (
            <Link
              href={`/dashboard/purchases/tambah?so_id=${salesOrder.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 rounded-xl transition-colors shadow-sm"
            >
              + Catat Pembelian
            </Link>
          )}
        </div>

        {relatedPurchases.length === 0 ? (
          <div className="p-6 text-center text-xs sm:text-sm text-slate-500">
            Belum ada pembelian vendor tercatat untuk Sales Order ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse min-w-[540px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-3.5 label-modern">Tanggal</th>
                  <th className="p-3.5 label-modern">Vendor</th>
                  <th className="p-3.5 label-modern">No. Invoice Vendor</th>
                  <th className="p-3.5 label-modern text-right">Total</th>
                  <th className="p-3.5 label-modern text-center">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {relatedPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5 font-semibold text-slate-800 whitespace-nowrap">
                      {fmtDateID(p.purchase_date)}
                    </td>
                    <td className="p-3.5 font-bold text-slate-800">
                      {p.vendor_name}
                    </td>
                    <td className="p-3.5 font-mono text-xs text-slate-700">
                      {p.vendor_invoice_no || "-"}
                    </td>
                    <td className="p-3.5 text-right font-black text-slate-900 tabular-nums whitespace-nowrap">
                      {fmtRp(p.grand_total)}
                    </td>
                    <td className="p-3.5 text-center">
                      <Link
                        href={`/dashboard/purchases/${p.id}`}
                        className="text-blue-600 hover:text-blue-800 font-bold text-xs uppercase tracking-wide"
                      >
                        Lihat
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* MODAL BUAT INVOICE PENAGIHAN (FASE C) */}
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
              <label
                htmlFor="inv-delivery-term"
                className="label-modern"
              >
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
              <label
                htmlFor="inv-payment-category"
                className="label-modern"
              >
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
                className="input-modern font-bold mt-1"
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
                htmlFor="inv-due-term-value"
                className="label-modern"
              >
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
                  placeholder="Contoh: 2"
                  className="input-modern font-bold"
                />
                <select
                  id="inv-due-term-unit"
                  name="dueTermUnit"
                  aria-label="Satuan term jatuh tempo"
                  value={invDueTermUnit}
                  onChange={(e) =>
                    setInvDueTermUnit(e.target.value as DueTermUnit)
                  }
                  className="input-modern font-bold"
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
              className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex items-center justify-between"
            >
              <div>
                <span className="block text-[10px] font-black text-blue-600 uppercase tracking-wider">
                  Pratinjau Tanggal Jatuh Tempo
                </span>
                <span className="text-xs text-blue-700">
                  Terbit hari ini + {parsedDueTermValue} {invDueTermUnit}
                </span>
              </div>
              <span className="text-base font-black text-blue-900">
                {fmtDateGB(previewDueDateISO)}
              </span>
            </div>

            <div>
              <label
                htmlFor="inv-billing-address"
                className="label-modern"
              >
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
                <div className="mt-2 p-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-600">
                  <span className="font-bold text-slate-700">Alamat Lengkap:</span>{" "}
                  {addressOptions.find((a) => a.id === invAddressId)
                    ?.complete_address || "-"}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="inv-initial-discount"
                className="label-modern"
              >
                Diskon Awal (Rp)
              </label>
              <div className="relative mt-1">
                <span className="absolute left-4 top-3 font-bold text-slate-400 text-sm">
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
                  className="input-modern pl-11 font-bold text-slate-800"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Kosongkan atau isi 0 bila tanpa diskon awal. Diskon dan alamat tetap dapat dikoreksi di halaman detail invoice setelah terbit.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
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
                className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:bg-blue-300 transition-colors"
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
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs text-purple-800 leading-relaxed">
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
                className="input-modern mt-1 font-bold"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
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
                className="inline-flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm disabled:opacity-50 transition-colors"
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
    </div>
  );
}
