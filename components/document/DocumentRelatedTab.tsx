'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  FileText,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { fmtDateID, fmtRp } from '@/lib/format';
import type { DocumentChain } from '@/lib/document-detail';
import {
  DeliveryStatusBadge,
  InvoiceStatusBadge,
  QuotationStatusBadge,
  SalesOrderStatusBadge,
  StatusBadge,
} from '@/components/ui/status-badges';

export type DocumentKind =
  | 'quotation'
  | 'sales_order'
  | 'delivery_order'
  | 'invoice'
  | 'purchase';

interface DocumentRelatedTabProps {
  chain: DocumentChain;
  currentType: DocumentKind;
  currentId: string;
  purchaseActionSlot?: React.ReactNode;
  deliveryActionSlot?: React.ReactNode;
  invoiceActionSlot?: React.ReactNode;
}

export default function DocumentRelatedTab({
  chain,
  currentType,
  currentId,
  purchaseActionSlot,
  deliveryActionSlot,
  invoiceActionSlot,
}: DocumentRelatedTabProps) {
  const hasActiveInvoice = chain.invoices.some(
    (inv) =>
      inv.status?.toLowerCase() !== 'cancelled' &&
      inv.status?.toLowerCase() !== 'canceled',
  );

  return (
    <div className="space-y-4">
      {/* 1. QUOTATION & SALES ORDER (INDUK RANTAI) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Quotation */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Quotation (Penawaran)</span>
            </div>
            {currentType === 'quotation' && (
              <StatusBadge tone="info">Dokumen Ini</StatusBadge>
            )}
          </div>

          {chain.quotation ? (
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="min-w-0">
                <Link
                  href={`/dashboard/quotations/${chain.quotation.id}`}
                  className="font-mono text-sm font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  {chain.quotation.quotation_number}
                  {currentType !== 'quotation' && (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  )}
                </Link>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {chain.quotation.created_at
                    ? fmtDateID(chain.quotation.created_at)
                    : '-'}{' '}
                  · {fmtRp(chain.quotation.grand_total)}
                </p>
              </div>
              <QuotationStatusBadge status={chain.quotation.status} />
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Tidak terhubung ke dokumen Quotation.
            </p>
          )}
        </div>

        {/* Sales Order */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <ShoppingBag className="w-4 h-4 text-blue-600" />
              <span>Sales Order (Pesanan)</span>
            </div>
            {currentType === 'sales_order' && (
              <StatusBadge tone="info">Dokumen Ini</StatusBadge>
            )}
          </div>

          {chain.salesOrder ? (
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="min-w-0">
                <Link
                  href={`/dashboard/sales-orders/${chain.salesOrder.id}`}
                  className="font-mono text-sm font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                >
                  {chain.salesOrder.so_number}
                  {currentType !== 'sales_order' && (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  )}
                </Link>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  PO: {chain.salesOrder.po_number || '-'} ·{' '}
                  {chain.salesOrder.created_at
                    ? fmtDateID(chain.salesOrder.created_at)
                    : '-'}{' '}
                  · {fmtRp(chain.salesOrder.grand_total)}
                </p>
              </div>
              <SalesOrderStatusBadge
                status={chain.salesOrder.status}
                hasInvoice={hasActiveInvoice}
              />
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Belum diterbitkan Sales Order.
            </p>
          )}
        </div>
      </div>

      {/* 2. SURAT JALAN (DELIVERY ORDER) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="erp-card-header">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900">
              Surat Jalan / Delivery Order ({chain.deliveryOrders.length})
            </h3>
          </div>
          {deliveryActionSlot}
        </div>
        {chain.deliveryOrders.length === 0 ? (
          <p className="px-4 py-5 text-xs text-slate-400">
            Belum ada Surat Jalan diterbitkan untuk pesanan ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-table min-w-[520px]">
              <thead>
                <tr>
                  <th>No. Surat Jalan</th>
                  <th>Tanggal Kirim</th>
                  <th className="text-center">Status Pengiriman SO</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {chain.deliveryOrders.map((d) => {
                  const isCurrent =
                    currentType === 'delivery_order' && currentId === d.id;
                  return (
                    <tr key={d.id}>
                      <td className="font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        <Link
                          href={`/dashboard/delivery-orders/${d.id}`}
                          className="hover:underline inline-flex items-center gap-1.5"
                        >
                          {d.do_number}
                          {isCurrent && (
                            <StatusBadge tone="info">Dokumen Ini</StatusBadge>
                          )}
                        </Link>
                      </td>
                      <td className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {fmtDateID(d.delivery_date)}
                      </td>
                      <td className="text-center whitespace-nowrap">
                        <DeliveryStatusBadge status={d.calculatedStatus} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <Link
                          href={`/dashboard/delivery-orders/${d.id}`}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                        >
                          Buka
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. INVOICE (PENAGIHAN) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="erp-card-header">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900">
              Invoice / Tagihan ({chain.invoices.length})
            </h3>
          </div>
          {invoiceActionSlot}
        </div>
        {chain.invoices.length === 0 ? (
          <p className="px-4 py-5 text-xs text-slate-400">
            Belum ada Invoice diterbitkan untuk pesanan ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-table min-w-[620px]">
              <thead>
                <tr>
                  <th>No. Invoice</th>
                  <th>Jatuh Tempo</th>
                  <th className="text-right">Grand Total</th>
                  <th className="text-right">Terbayar</th>
                  <th className="text-center">Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {chain.invoices.map((inv) => {
                  const isCurrent =
                    currentType === 'invoice' && currentId === inv.id;
                  return (
                    <tr key={inv.id}>
                      <td className="font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        <Link
                          href={`/dashboard/invoices/${inv.id}`}
                          className="hover:underline inline-flex items-center gap-1.5"
                        >
                          {inv.invoice_number}
                          {isCurrent && (
                            <StatusBadge tone="info">Dokumen Ini</StatusBadge>
                          )}
                        </Link>
                      </td>
                      <td className="text-xs text-slate-600 whitespace-nowrap">
                        {fmtDateID(inv.due_date)}
                      </td>
                      <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                        {fmtRp(inv.grand_total)}
                      </td>
                      <td className="text-right text-emerald-700 font-semibold whitespace-nowrap">
                        {fmtRp(inv.amount_paid)}
                      </td>
                      <td className="text-center whitespace-nowrap">
                        <InvoiceStatusBadge status={inv.status || 'Unpaid'} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <Link
                          href={`/dashboard/invoices/${inv.id}`}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                        >
                          Buka
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. PEMBELIAN VENDOR TERKAIT */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="erp-card-header">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900">
              Pembelian Vendor Terkait ({chain.purchases.length})
            </h3>
          </div>
          {purchaseActionSlot}
        </div>
        {chain.purchases.length === 0 ? (
          <p className="px-4 py-5 text-xs text-slate-400">
            Belum ada pembelian vendor tercatat untuk pesanan ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="erp-table min-w-[560px]">
              <thead>
                <tr>
                  <th>Tanggal Beli</th>
                  <th>Vendor</th>
                  <th>No. Invoice Vendor</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {chain.purchases.map((p) => (
                  <tr key={p.id}>
                    <td className="text-xs text-slate-600 whitespace-nowrap">
                      {fmtDateID(p.purchase_date)}
                    </td>
                    <td className="font-semibold text-slate-800">
                      {p.vendor_name}
                    </td>
                    <td className="font-mono text-xs text-slate-600">
                      {p.vendor_invoice_no || '-'}
                    </td>
                    <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                      {fmtRp(p.grand_total)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Link
                        href={`/dashboard/purchases/${p.id}`}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        Buka
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
