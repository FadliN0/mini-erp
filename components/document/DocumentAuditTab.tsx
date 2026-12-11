'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, History } from 'lucide-react';
import type { DocumentAuditRow } from '@/lib/document-detail';
import EmptyState from '@/components/ui/EmptyState';
import { StatusBadge } from '@/components/ui/status-badges';

const TABLE_LABELS: Record<string, string> = {
  quotations: 'Quotation',
  quotation_items: 'Item Quotation',
  sales_orders: 'Sales Order',
  sales_order_items: 'Item Sales Order',
  delivery_orders: 'Surat Jalan (DO)',
  delivery_order_items: 'Item Surat Jalan',
  invoices: 'Invoice',
  invoice_items: 'Item Invoice',
  payments: 'Pembayaran',
  purchases: 'Pembelian',
  purchase_items: 'Item Pembelian',
};

const IGNORED_DIFF_KEYS = new Set(['updated_at']);

function formatTimestamp(ts: string | null): string {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizeChange(row: DocumentAuditRow): string {
  const act = row.action.toUpperCase();
  if (act === 'INSERT') {
    const label = TABLE_LABELS[row.table_name] ?? row.table_name;
    return `${label} dibuat`;
  }
  if (act === 'DELETE') {
    const label = TABLE_LABELS[row.table_name] ?? row.table_name;
    return `${label} dihapus`;
  }
  if (act === 'UPDATE' && row.old_data && row.new_data) {
    const changed: string[] = [];
    const keys = new Set([
      ...Object.keys(row.old_data),
      ...Object.keys(row.new_data),
    ]);
    for (const k of keys) {
      if (IGNORED_DIFF_KEYS.has(k)) continue;
      if (JSON.stringify(row.old_data[k]) !== JSON.stringify(row.new_data[k])) {
        changed.push(k);
      }
    }
    if (changed.length === 0) return 'Pembaruan data';
    const preview = changed.slice(0, 4).join(', ');
    return changed.length > 4
      ? `Ubah: ${preview} (+${changed.length - 4} kolom)`
      : `Ubah: ${preview}`;
  }
  return `${row.action} pada ${TABLE_LABELS[row.table_name] ?? row.table_name}`;
}

function actionTone(action: string): 'success' | 'info' | 'danger' | 'neutral' {
  const a = action.toUpperCase();
  if (a === 'INSERT') return 'success';
  if (a === 'UPDATE') return 'info';
  if (a === 'DELETE') return 'danger';
  return 'neutral';
}

export default function DocumentAuditTab({
  entries,
}: {
  entries: DocumentAuditRow[];
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (entries.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <EmptyState
          compact
          icon={<History className="w-5 h-5" />}
          title="Belum ada riwayat perubahan"
          description="Aktivitas pencatatan, perubahan status, dan koreksi pada dokumen ini akan tampil di sini."
        />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="erp-card-header">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Riwayat Perubahan Dokumen ({entries.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Catatan otomatis dari <code>document_audit_log</code> untuk dokumen
            ini.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="erp-table min-w-[680px]">
          <thead>
            <tr>
              <th className="w-8" />
              <th>Waktu</th>
              <th>Aktor</th>
              <th>Entitas</th>
              <th className="text-center">Aksi</th>
              <th>Ringkasan Perubahan</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const isOpen = expandedId === entry.id;
              return (
                <React.Fragment key={entry.id}>
                  <tr>
                    <td className="text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isOpen ? null : entry.id)
                        }
                        aria-expanded={isOpen}
                        title="Lihat detail JSON"
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                    <td className="text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                    <td className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {entry.changed_by || 'Sistem'}
                    </td>
                    <td className="text-xs text-slate-600 whitespace-nowrap">
                      {TABLE_LABELS[entry.table_name] ?? entry.table_name}
                    </td>
                    <td className="text-center whitespace-nowrap">
                      <StatusBadge tone={actionTone(entry.action)}>
                        {entry.action}
                      </StatusBadge>
                    </td>
                    <td className="text-xs text-slate-700">
                      {summarizeChange(entry)}
                    </td>
                  </tr>

                  {isOpen && (
                    <tr className="bg-slate-50/90 hover:bg-slate-50/90">
                      <td colSpan={6} className="p-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                          <div className="bg-white border border-slate-200 rounded-lg p-3 overflow-auto max-h-56">
                            <p className="font-sans font-semibold text-slate-500 uppercase text-[10px] mb-1.5">
                              Data Sebelumnya (old_data)
                            </p>
                            <pre className="whitespace-pre-wrap break-all text-slate-600">
                              {entry.old_data
                                ? JSON.stringify(entry.old_data, null, 2)
                                : '—'}
                            </pre>
                          </div>
                          <div className="bg-white border border-slate-200 rounded-lg p-3 overflow-auto max-h-56">
                            <p className="font-sans font-semibold text-slate-500 uppercase text-[10px] mb-1.5">
                              Data Terbaru (new_data)
                            </p>
                            <pre className="whitespace-pre-wrap break-all text-slate-800">
                              {entry.new_data
                                ? JSON.stringify(entry.new_data, null, 2)
                                : '—'}
                            </pre>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
