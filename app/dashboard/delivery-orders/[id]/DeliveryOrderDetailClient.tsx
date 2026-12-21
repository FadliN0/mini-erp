'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calendar, Eye, Printer, Trash2 } from 'lucide-react';
import type { Tables } from '@/lib/database.types';
import type {
  DocumentAuditRow,
  DocumentChain,
} from '@/lib/document-detail';
import { fmtDateID } from '@/lib/format';
import { useToast } from '@/components/ui/Alert';
import Modal from '@/components/ui/Modal';
import DetailLayout from '@/components/ui/DetailLayout';
import {
  DeliveryStatusBadge,
  StatusBadge,
} from '@/components/ui/status-badges';
import DocumentRelatedTab from '@/components/document/DocumentRelatedTab';
import DocumentAuditTab from '@/components/document/DocumentAuditTab';
import PrintPreviewToolbar from '@/components/document/PrintPreviewToolbar';
import { getErrorMessage } from '@/lib/errors';
import DeliveryOrderPrintSheet from './DeliveryOrderPrintSheet';
import {
  deleteDeliveryOrderSuperAdminAction,
  updateDeliveryOrderDateSuperAdminAction,
} from './actions';

/* ─── Konfigurasi Pagination Pintar ─── */
const ROWS_FULL_PAGE = 15; // Kapasitas halaman penuh (tanpa Total & TTD)
const ROWS_LAST_PAGE = 9; // Kapasitas halaman terakhir (berbagi ruang dengan Total & TTD)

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

export type DeliveryOrderItemRow = {
  id: string;
  qty_delivered: number;
  so_item_id: string;
  sub_code?: string | null;
  sales_order_items: {
    part_code: string | null;
    part_name: string | null;
    unit: string | null;
    remark: string | null;
    products: Pick<
      Tables<'products'>,
      'part_code' | 'part_name' | 'unit' | 'remark'
    > | null;
  } | null;
};

export default function DeliveryOrderDetailClient({
  deliveryOrder,
  salesOrder,
  customer,
  billingAddress,
  shippingAddress,
  site = null,
  items,
  isPartialDelivery,
  invoiceNumber,
  deliveryOnlyRefInvoiceNumber = null,
  isSuperAdmin = false,
  soItemQtyById = {},
  deliveredBySoItem = {},
  documentChain,
  auditLogs = [],
  initialPrintPreview = false,
}: {
  deliveryOrder: Tables<'delivery_orders'>;
  salesOrder: Tables<'sales_orders'> | null;
  customer: Tables<'customers'> | null;
  billingAddress: Tables<'customer_addresses'> | null;
  shippingAddress: Tables<'customer_addresses'> | null;
  site?: { id: string; code: string; name: string } | null;
  items: DeliveryOrderItemRow[];
  isPartialDelivery: boolean;
  invoiceNumber: string | null;
  deliveryOnlyRefInvoiceNumber?: string | null;
  isSuperAdmin?: boolean;
  soItemQtyById?: Record<string, number>;
  deliveredBySoItem?: Record<string, number>;
  documentChain: DocumentChain;
  auditLogs?: DocumentAuditRow[];
  initialPrintPreview?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPrintPreview, setIsPrintPreview] = useState(initialPrintPreview);
  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [editDate, setEditDate] = useState(
    deliveryOrder.delivery_date
      ? String(deliveryOrder.delivery_date).slice(0, 10)
      : '',
  );
  const [isSavingDate, setIsSavingDate] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const enterPrintPreview = () => {
    setIsPrintPreview(true);
    router.replace(`/dashboard/delivery-orders/${deliveryOrder.id}?print=1`, {
      scroll: false,
    });
  };

  const exitPrintPreview = () => {
    setIsPrintPreview(false);
    router.replace(`/dashboard/delivery-orders/${deliveryOrder.id}`, {
      scroll: false,
    });
  };

  const handlePrint = () => window.print();

  const handleSaveDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setIsSavingDate(true);
    try {
      const res = await updateDeliveryOrderDateSuperAdminAction(
        deliveryOrder.id,
        editDate,
      );
      if (!res.success) throw new Error(res.error);
      toast.success('Tanggal Surat Jalan berhasil dikoreksi.', 'Sukses');
      setIsDateModalOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal mengoreksi tanggal: ${getErrorMessage(error)}`,
        'Error',
      );
    } finally {
      setIsSavingDate(false);
    }
  };

  const handleDeleteDO = async () => {
    if (!isSuperAdmin) return;
    if (
      !window.confirm(
        `HAPUS Surat Jalan ${deliveryOrder.do_number} secara permanen?\n\nSemua rincian pengiriman DO ini akan dihapus dan status Sales Order terkait akan disinkronkan ulang otomatis.`,
      )
    ) {
      return;
    }
    setIsDeleting(true);
    try {
      const res = await deleteDeliveryOrderSuperAdminAction(deliveryOrder.id);
      if (!res.success) throw new Error(res.error);
      toast.success(
        `Surat Jalan ${deliveryOrder.do_number} berhasil dihapus.`,
        'Sukses',
      );
      router.push('/dashboard/delivery-orders');
      router.refresh();
    } catch (error) {
      toast.error(
        `Gagal menghapus Surat Jalan: ${getErrorMessage(error)}`,
        'Error',
      );
      setIsDeleting(false);
    }
  };

  const totalQty = items.reduce(
    (sum, item) => sum + (item.qty_delivered || 0),
    0,
  );
  const pages = paginateItems(items || []);
  const totalPages = pages.length;

  const relatedCount =
    (documentChain.quotation ? 1 : 0) +
    (documentChain.salesOrder ? 1 : 0) +
    Math.max(0, documentChain.deliveryOrders.length - 1) +
    documentChain.invoices.length +
    documentChain.purchases.length;

  // ── MODE PRATINJAU CETAK (?print=1) ──
  if (isPrintPreview) {
    return (
      <div className="space-y-5 pb-10 print:m-0 print:p-0 print:space-y-0 text-black">
        <PrintPreviewToolbar
          title={`Pratinjau Cetak - ${deliveryOrder.do_number}`}
          subtitle={customer?.company_name || undefined}
          onExitPreview={exitPrintPreview}
          onPrint={handlePrint}
          printLabel="Cetak Surat Jalan"
        />
        <div className="bg-slate-100/80 border border-slate-200 rounded-xl py-6 px-2 sm:px-6 print:bg-transparent print:border-none print:p-0">
          <DeliveryOrderPrintSheet
            deliveryOrder={deliveryOrder}
            salesOrder={salesOrder}
            customer={customer}
            billingAddress={billingAddress}
            shippingAddress={shippingAddress}
            pages={pages}
            totalPages={totalPages}
            totalQty={totalQty}
            invoiceNumber={invoiceNumber}
            deliveryOnlyRefInvoiceNumber={deliveryOnlyRefInvoiceNumber}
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
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Delivery Order (DO)', href: '/dashboard/delivery-orders' },
            { label: deliveryOrder.do_number },
          ]}
          backHref="/dashboard/delivery-orders"
          backLabel="Kembali ke Daftar Surat Jalan"
          title={deliveryOrder.do_number}
          subtitle={customer?.company_name || 'Pelanggan tidak diketahui'}
          statusBadge={
            <div className="flex flex-wrap items-center gap-1.5">
              <DeliveryStatusBadge
                status={isPartialDelivery ? 'Partial' : 'Completed'}
              />
              {site?.code && (
                <StatusBadge tone="info" className="font-mono" title={site.name}>
                  Site: {site.code} - {site.name}
                </StatusBadge>
              )}
            </div>
          }
          actions={
            <>
              {isSuperAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditDate(
                        deliveryOrder.delivery_date
                          ? String(deliveryOrder.delivery_date).slice(0, 10)
                          : '',
                      );
                      setIsDateModalOpen(true);
                    }}
                    className="btn-secondary text-xs"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Koreksi Tanggal
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleDeleteDO}
                    className="btn-secondary text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isDeleting ? 'Menghapus...' : 'Hapus DO'}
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
              label: 'Tanggal Pengiriman',
              value: fmtDateID(deliveryOrder.delivery_date),
              hint: `Dibuat oleh: ${deliveryOrder.created_by || 'Fatin'}`,
            },
            {
              label: 'Total Qty DO Ini',
              value: `${totalQty} unit`,
              hint: `${items.length} baris item dikirim`,
              tone: 'accent',
            },
            {
              label: 'Referensi Sales Order',
              value: salesOrder ? (
                <Link
                  href={`/dashboard/sales-orders/${salesOrder.id}`}
                  className="text-blue-700 hover:underline font-mono text-base"
                >
                  {salesOrder.so_number}
                </Link>
              ) : (
                '-'
              ),
              hint: `PO: ${salesOrder?.po_number || '-'}`,
            },
            {
              label: 'Status Pengiriman SO',
              value: isPartialDelivery ? 'Partial (Sebagian)' : 'Selesai (Full)',
              hint: invoiceNumber
                ? `Ref INV: ${invoiceNumber}`
                : 'Akumulasi lintas seluruh DO pada SO',
              tone: isPartialDelivery ? 'warning' : 'success',
            },
          ]}
          tabs={[
            {
              id: 'ringkasan',
              label: 'Ringkasan & Item',
              count: items.length,
              content: (
                <div className="space-y-4">
                  {/* Alamat Billing (To) & Pengiriman (Deliver To) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Ditujukan Kepada (To / Billing)
                      </h3>
                      <p className="font-bold text-slate-900 text-sm">
                        {customer?.company_name || '-'}
                      </p>
                      <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                        {billingAddress?.complete_address ||
                          shippingAddress?.complete_address ||
                          '-'}
                      </p>
                      <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                        Attn:{' '}
                        <strong className="text-slate-700">
                          {billingAddress?.pic_name ||
                            shippingAddress?.pic_name ||
                            '-'}
                        </strong>
                        {billingAddress?.pic_phone || shippingAddress?.pic_phone
                          ? ` · ${billingAddress?.pic_phone || shippingAddress?.pic_phone}`
                          : ''}
                      </p>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Alamat Pengiriman (Deliver To)
                      </h3>
                      <p className="font-bold text-slate-900 text-sm">
                        {customer?.company_name || '-'}
                      </p>
                      <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                        {shippingAddress?.complete_address || '-'}
                      </p>
                      <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">
                        Attn:{' '}
                        <strong className="text-slate-700">
                          {shippingAddress?.pic_name || '-'}
                        </strong>
                        {shippingAddress?.pic_phone
                          ? ` · ${shippingAddress.pic_phone}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  {/* Tabel Item Dikirim */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="erp-card-header">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Daftar Barang Dikirim ({items.length})
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Menampilkan qty pada Surat Jalan ini beserta akumulasi
                          terkirim terhadap qty SO.
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="erp-table min-w-[760px]">
                        <thead>
                          <tr>
                            <th className="w-10 text-center">No</th>
                            <th>Part Number</th>
                            <th>Deskripsi</th>
                            <th className="text-right">Qty DO Ini</th>
                            <th className="text-right">Akumulasi Terkirim</th>
                            <th className="text-right">Qty SO</th>
                            <th>Unit</th>
                            <th>Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {items.map((item, idx) => {
                            const product = item.sales_order_items?.products;
                            const soItem = item.sales_order_items;
                            const qtySo = soItemQtyById[item.so_item_id] ?? 0;
                            const accDelivered =
                              deliveredBySoItem[item.so_item_id] ??
                              item.qty_delivered;
                            return (
                              <tr key={item.id}>
                                <td className="text-center text-xs text-slate-600">
                                  {idx + 1}
                                </td>
                                <td className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                                  <div>
                                    {soItem?.part_code || product?.part_code || '-'}
                                  </div>
                                  {item.sub_code && (
                                    <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                      {item.sub_code}
                                    </div>
                                  )}
                                </td>
                                <td className="font-medium text-slate-800">
                                  {soItem?.part_name || product?.part_name || '-'}
                                </td>
                                <td className="text-right font-bold text-slate-900">
                                  {item.qty_delivered}
                                </td>
                                <td className="text-right font-semibold text-emerald-700">
                                  {accDelivered}
                                </td>
                                <td className="text-right text-slate-600">
                                  {qtySo > 0 ? qtySo : '-'}
                                </td>
                                <td className="text-xs text-slate-500">
                                  {soItem?.unit || product?.unit || 'PCS'}
                                </td>
                                <td className="text-xs text-slate-500">
                                  {soItem?.remark || product?.remark || '-'}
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
                              Total Qty Dikirim (DO Ini)
                            </td>
                            <td className="text-right font-bold text-slate-900">
                              {totalQty}
                            </td>
                            <td colSpan={4} />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </div>
              ),
            },
            {
              id: 'terkait',
              label: 'Dokumen Terkait',
              count: relatedCount,
              content: (
                <DocumentRelatedTab
                  chain={documentChain}
                  currentType="delivery_order"
                  currentId={deliveryOrder.id}
                />
              ),
            },
            {
              id: 'riwayat',
              label: 'Riwayat',
              count: auditLogs.length,
              content: <DocumentAuditTab entries={auditLogs} />,
            },
          ]}
        />
      </div>

      {/* ── LEMBAR CETAK KHUSUS PRINT (TERSEMBUNYI DI LAYAR, TAMPIL SAAT CETAK PDF) ── */}
      <div className="hidden print:block text-black">
        <DeliveryOrderPrintSheet
          deliveryOrder={deliveryOrder}
          salesOrder={salesOrder}
          customer={customer}
          billingAddress={billingAddress}
          shippingAddress={shippingAddress}
          pages={pages}
          totalPages={totalPages}
          totalQty={totalQty}
          invoiceNumber={invoiceNumber}
          deliveryOnlyRefInvoiceNumber={deliveryOnlyRefInvoiceNumber}
        />
      </div>

      {/* MODAL KOREKSI TANGGAL DO (KHUSUS SUPERADMIN) */}
      <div className="print:hidden">
        <Modal
          isOpen={isDateModalOpen && isSuperAdmin}
          onClose={() => {
            if (!isSavingDate) setIsDateModalOpen(false);
          }}
          title="Koreksi Tanggal Surat Jalan (Superadmin)"
        >
          <form onSubmit={handleSaveDate} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
              Mengubah tanggal kirim pada cetakan Surat Jalan{' '}
              <strong>{deliveryOrder.do_number}</strong> dan laporan pengiriman.
              Perubahan tercatat di Audit Log.
            </div>

            <div>
              <label htmlFor="sa-do-date" className="label-modern">
                Tanggal Pengiriman (Delivery Date)
              </label>
              <input
                id="sa-do-date"
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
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
                {isSavingDate ? 'Menyimpan...' : 'Simpan Tanggal'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </>
  );
}
