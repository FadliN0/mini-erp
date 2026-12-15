'use client';

import Link from 'next/link';
import { Pencil } from 'lucide-react';
import DetailLayout, {
  type DetailSummaryCard,
  type DetailTabItem,
} from '@/components/ui/DetailLayout';
import { StatusBadge } from '@/components/ui/status-badges';
import DocumentRelatedTab from '@/components/document/DocumentRelatedTab';
import DocumentAuditTab from '@/components/document/DocumentAuditTab';
import type { DocumentAuditRow, DocumentChain } from '@/lib/document-detail';
import { fmtDateID, fmtRp } from '@/lib/format';
import DeletePurchaseButton from './DeletePurchaseButton';
import EditPurchaseDateButton from './EditPurchaseDateButton';
import { PrintPOButton } from './PrintPOControls';

export type PurchaseDetailVendor = {
  id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  npwp: string | null;
  payment_terms: string | null;
};

export type PurchaseDetailSO = {
  id: string;
  so_number: string;
  customer_name: string | null;
};

export type PurchaseDetailItemRow = {
  id: string;
  product_id: string;
  part_code: string;
  sub_code: string | null;
  part_name: string;
  unit: string;
  remark: string | null;
  qty: number;
  unit_price: number;
  total_price: number;
};

type PurchaseDetailClientProps = {
  purchase: {
    id: string;
    po_number: string | null;
    purchase_date: string;
    vendor_invoice_no: string | null;
    subtotal: number;
    ppn_rate: number;
    ppn_amount: number;
    grand_total: number;
    notes: string | null;
    recorded_by: string | null;
  };
  vendor: PurchaseDetailVendor | null;
  salesOrder: PurchaseDetailSO | null;
  items: PurchaseDetailItemRow[];
  isSuperAdmin: boolean;
  documentChain: DocumentChain;
  auditLogs: DocumentAuditRow[];
};

export default function PurchaseDetailClient({
  purchase,
  vendor,
  salesOrder,
  items,
  isSuperAdmin,
  documentChain,
  auditLogs,
}: PurchaseDetailClientProps) {
  const hasPpn = purchase.ppn_amount > 0;
  const docTitle =
    purchase.po_number || purchase.vendor_invoice_no || 'Detail Pembelian';

  const relatedCount =
    (documentChain.quotation ? 1 : 0) +
    (documentChain.salesOrder ? 1 : 0) +
    documentChain.deliveryOrders.length +
    documentChain.invoices.length +
    documentChain.purchases.length;

  const summaryCards: DetailSummaryCard[] = [
    {
      label: 'Grand Total',
      value: fmtRp(purchase.grand_total),
      hint: hasPpn
        ? `Subtotal ${fmtRp(purchase.subtotal)} · PPN ${purchase.ppn_rate}% (${fmtRp(purchase.ppn_amount)})`
        : `${items.length} baris item · Tanpa PPN`,
      tone: 'accent',
    },
    {
      label: 'Vendor',
      value: vendor ? (
        <Link
          href={`/dashboard/vendors/${vendor.id}`}
          className="text-slate-900 hover:text-blue-600 transition-colors truncate block"
        >
          {vendor.name}
        </Link>
      ) : (
        '—'
      ),
      hint: vendor?.payment_terms
        ? `Termin: ${vendor.payment_terms}`
        : vendor?.contact_person
          ? `PIC: ${vendor.contact_person}`
          : 'Data vendor tercatat',
    },
    {
      label: 'Referensi Sales Order',
      value: salesOrder ? (
        <Link
          href={`/dashboard/sales-orders/${salesOrder.id}`}
          className="font-mono text-blue-700 hover:underline truncate block"
        >
          {salesOrder.so_number}
        </Link>
      ) : (
        <span className="text-slate-400">Tanpa SO</span>
      ),
      hint: salesOrder?.customer_name || 'Pembelian umum (tidak terikat SO)',
    },
    {
      label: 'Tanggal & Nota Vendor',
      value: fmtDateID(purchase.purchase_date),
      hint: `Inv. Vendor: ${purchase.vendor_invoice_no || '—'} · Oleh ${purchase.recorded_by || '—'}`,
    },
  ];

  const tabs: DetailTabItem[] = [
    {
      id: 'ringkasan',
      label: 'Ringkasan & Item',
      count: items.length,
      content: (
        <div className="space-y-4">
          {/* Metadata 2 Kolom */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Informasi Vendor
              </h2>
              <div className="space-y-1.5 text-sm">
                <p className="font-bold text-slate-900">
                  {vendor ? (
                    <Link
                      href={`/dashboard/vendors/${vendor.id}`}
                      className="hover:text-blue-600 transition-colors"
                    >
                      {vendor.name}
                    </Link>
                  ) : (
                    '—'
                  )}
                </p>
                {vendor?.address && (
                  <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">
                    {vendor.address}
                  </p>
                )}
                <div className="pt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span>
                    PIC:{' '}
                    <strong className="text-slate-700">
                      {vendor?.contact_person || '—'}
                    </strong>
                  </span>
                  <span>
                    Telp:{' '}
                    <strong className="text-slate-700">
                      {vendor?.phone || '—'}
                    </strong>
                  </span>
                  {vendor?.npwp && (
                    <span>
                      NPWP:{' '}
                      <strong className="font-mono text-slate-700">
                        {vendor.npwp}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Detail Transaksi &amp; Catatan
              </h2>
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <dt className="text-slate-400">No. PO</dt>
                  <dd className="font-mono font-semibold text-slate-800 mt-0.5">
                    {purchase.po_number || 'Belum dicetak'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">No. Invoice Vendor</dt>
                  <dd className="font-mono font-semibold text-slate-800 mt-0.5">
                    {purchase.vendor_invoice_no || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Syarat Pembayaran</dt>
                  <dd className="font-semibold text-slate-800 mt-0.5">
                    {vendor?.payment_terms || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Dicatat Oleh</dt>
                  <dd className="font-semibold text-slate-800 mt-0.5">
                    {purchase.recorded_by || '—'}
                  </dd>
                </div>
              </dl>
              {purchase.notes && (
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Catatan
                  </span>
                  <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-line leading-relaxed">
                    {purchase.notes}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Tabel Item ERP */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Rincian Barang Dibeli ({items.length} Item)
              </h2>
              <span className="text-xs text-slate-400 tabular-nums">
                Total Qty:{' '}
                <strong className="text-slate-700">
                  {items
                    .reduce((acc, r) => acc + r.qty, 0)
                    .toLocaleString('id-ID')}
                </strong>
              </span>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Rincian barang pembelian"
              className="overflow-x-auto max-h-[65vh] overflow-y-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <table className="erp-table w-full min-w-[700px]">
                <thead className="sticky top-0 z-10 bg-slate-50">
                  <tr>
                    <th className="w-10 text-center">No</th>
                    <th>Part Code</th>
                    <th>Nama Part</th>
                    <th className="text-right">Qty</th>
                    <th>Satuan</th>
                    <th className="text-right">Harga Beli Satuan</th>
                    <th className="text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {items.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="text-center text-xs text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        <Link
                          href={`/dashboard/products/${item.product_id}`}
                          className="hover:underline block"
                        >
                          {item.part_code}
                        </Link>
                        {item.sub_code && (
                          <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                            {item.sub_code}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="font-medium text-slate-800">
                          {item.part_name}
                        </div>
                        {item.remark && (
                          <div className="text-[11px] text-slate-400">
                            {item.remark}
                          </div>
                        )}
                      </td>
                      <td className="text-right font-semibold text-slate-900">
                        {item.qty.toLocaleString('id-ID')}
                      </td>
                      <td className="text-xs text-slate-500">{item.unit}</td>
                      <td className="text-right text-slate-700 whitespace-nowrap">
                        {fmtRp(item.unit_price)}
                      </td>
                      <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                        {fmtRp(item.total_price)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="tabular-nums">
                  <tr className="border-t border-slate-200 bg-white">
                    <td
                      colSpan={6}
                      className="px-3.5 py-2 text-right text-xs font-semibold uppercase tracking-wider text-slate-500"
                    >
                      Subtotal Barang
                    </td>
                    <td className="px-3.5 py-2 text-right text-xs font-bold text-slate-800 whitespace-nowrap">
                      {fmtRp(purchase.subtotal)}
                    </td>
                  </tr>
                  <tr className="border-t border-slate-100 bg-white">
                    <td
                      colSpan={6}
                      className="px-3.5 py-2 text-right text-xs font-semibold uppercase tracking-wider text-slate-500"
                    >
                      PPN ({purchase.ppn_rate}%)
                    </td>
                    <td
                      className={`px-3.5 py-2 text-right text-xs font-bold whitespace-nowrap ${
                        hasPpn ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      {fmtRp(purchase.ppn_amount)}
                    </td>
                  </tr>
                  <tr className="border-t-2 border-slate-200 bg-slate-50">
                    <td
                      colSpan={6}
                      className="px-3.5 py-3 text-right text-xs font-bold uppercase tracking-wider text-slate-700"
                    >
                      Grand Total
                    </td>
                    <td className="px-3.5 py-3 text-right text-base font-bold text-slate-900 whitespace-nowrap">
                      {fmtRp(purchase.grand_total)}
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
      id: 'terkait',
      label: 'Dokumen Terkait',
      count: relatedCount,
      content: (
        <DocumentRelatedTab
          chain={documentChain}
          currentType="purchase"
          currentId={purchase.id}
        />
      ),
    },
    {
      id: 'riwayat',
      label: 'Riwayat',
      count: auditLogs.length,
      content: <DocumentAuditTab entries={auditLogs} />,
    },
  ];

  return (
    <DetailLayout
      breadcrumbs={[
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Pembelian', href: '/dashboard/purchases' },
        { label: docTitle },
      ]}
      backHref="/dashboard/purchases"
      backLabel="Kembali ke Daftar Pembelian"
      title={docTitle}
      subtitle={`${vendor?.name || 'Vendor tidak diketahui'} · ${fmtDateID(purchase.purchase_date)}`}
      statusBadge={
        <div className="flex flex-wrap items-center gap-1.5">
          {purchase.po_number && (
            <StatusBadge tone="info">PO Tercatat</StatusBadge>
          )}
          {hasPpn && (
            <StatusBadge tone="warning">PPN {purchase.ppn_rate}%</StatusBadge>
          )}
        </div>
      }
      actions={
        <>
          {isSuperAdmin && (
            <>
              <Link
                href={`/dashboard/purchases/${purchase.id}/edit`}
                className="btn-secondary text-xs"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </Link>
              <EditPurchaseDateButton
                purchaseId={purchase.id}
                initialDate={purchase.purchase_date}
              />
              <DeletePurchaseButton purchaseId={purchase.id} />
            </>
          )}
          <PrintPOButton
            purchaseId={purchase.id}
            poNumber={purchase.po_number}
          />
        </>
      }
      summaryCards={summaryCards}
      tabs={tabs}
    />
  );
}
