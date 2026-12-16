'use client';

import { useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { AlertBanner, useToast } from '@/components/ui/Alert';
import { fetchAuditLogsAction, type AuditLogEntry } from './actions';

const TABLE_OPTIONS = [
  { value: 'all', label: 'Semua Tabel' },
  { value: 'quotations', label: 'quotations (Penawaran)' },
  { value: 'quotation_items', label: 'quotation_items' },
  { value: 'sales_orders', label: 'sales_orders (Pesanan)' },
  { value: 'sales_order_items', label: 'sales_order_items' },
  { value: 'delivery_orders', label: 'delivery_orders (Surat Jalan)' },
  { value: 'delivery_order_items', label: 'delivery_order_items' },
  { value: 'invoices', label: 'invoices (Tagihan)' },
  { value: 'payments', label: 'payments (Pembayaran)' },
  { value: 'products', label: 'products (Master Produk)' },
  { value: 'customers', label: 'customers (Master Pelanggan)' },
  { value: 'customer_addresses', label: 'customer_addresses (Alamat & Site)' },
  { value: 'customer_activities', label: 'customer_activities (Aktivitas)' },
  { value: 'vendors', label: 'vendors (Master Vendor)' },
  { value: 'purchases', label: 'purchases (Pembelian)' },
  { value: 'purchase_items', label: 'purchase_items' },
];

function fmtTimestampID(ts: string | null): string {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatVal(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function getActionBadgeClass(action: string): string {
  if (action === 'INSERT') return 'badge-success';
  if (action === 'UPDATE') return 'badge-warning';
  if (action === 'DELETE') return 'badge-danger';
  return 'badge-neutral';
}

function summarizeRecord(entry: AuditLogEntry): string {
  const src = entry.new_data ?? entry.old_data;
  if (!src) return '-';
  const keys = [
    'quotation_number',
    'so_number',
    'do_number',
    'invoice_number',
    'part_code',
    'name',
    'vendor_invoice_no',
    'reference_number',
  ];
  for (const k of keys) {
    if (src[k] && String(src[k]).trim() !== '') {
      return String(src[k]);
    }
  }
  return entry.doc_id ? `${entry.doc_id.slice(0, 12)}…` : '-';
}

export default function AuditLogClient({
  initialLogs,
  initialError,
}: {
  initialLogs: AuditLogEntry[];
  initialError: string | null;
}) {
  const toast = useToast();
  const [logs, setLogs] = useState<AuditLogEntry[]>(initialLogs);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);

  const [tableFilter, setTableFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(
    null,
  );

  const handleRefresh = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetchAuditLogsAction({
      tableName: tableFilter,
      action: actionFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      search,
      limit: 300,
    });
    if (res.success) {
      setLogs(res.data);
    } else {
      setError(res.error);
      toast.error(res.error, 'Gagal Memuat Audit Log');
    }
    setLoading(false);
  };

  const handleExportCsv = () => {
    if (logs.length === 0) {
      toast.warning('Tidak ada data audit log untuk diekspor.');
      return;
    }
    const esc = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const headers = [
      'Waktu (WIB)',
      'User',
      'Tabel',
      'Aksi',
      'Referensi',
      'Doc ID',
      'Record ID',
      'Data Lama',
      'Data Baru',
    ];
    const rows = logs.map((entry) => [
      esc(fmtTimestampID(entry.timestamp)),
      esc(entry.changed_by || '-'),
      esc(entry.table_name),
      esc(entry.action),
      esc(summarizeRecord(entry)),
      esc(entry.doc_id || ''),
      esc(entry.record_id || ''),
      esc(entry.old_data ? JSON.stringify(entry.old_data) : ''),
      esc(entry.new_data ? JSON.stringify(entry.new_data) : ''),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Audit_Log_${startDate || 'all'}_${endDate || 'latest'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const diffKeys = selectedEntry
    ? Array.from(
        new Set([
          ...Object.keys(selectedEntry.old_data ?? {}),
          ...Object.keys(selectedEntry.new_data ?? {}),
        ]),
      ).sort()
    : [];

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10 animate-in fade-in duration-500">
      {/* HEADER */}
      <div className="flex items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm border-l-4 border-l-purple-600">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-black text-slate-800">
              Audit Log Sistem
            </h1>
            <span className="bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider">
              Khusus Superadmin
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Rekaman otomatis seluruh perubahan data (`INSERT`, `UPDATE`, `DELETE`) beserta nilai lama dan baru ({logs.length} log ditampilkan).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            title="Export CSV Audit Log"
            aria-label="Export CSV Audit Log"
            className="btn-secondary btn-icon-mobile shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline">Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading}
            title="Segarkan Audit Log"
            aria-label="Segarkan Audit Log"
            className="btn-secondary btn-icon-mobile shrink-0 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`}
            />
            <span className="hidden lg:inline">Segarkan</span>
          </button>
        </div>
      </div>

      {error && (
        <AlertBanner
          variant="error"
          title="Gagal Memuat Audit Log"
          message={error}
          onClose={() => setError(null)}
        />
      )}

      {/* FILTER */}
      <form
        onSubmit={handleRefresh}
        className="card-modern p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
      >
        <div className="lg:col-span-3">
          <label className="label-modern">Tabel</label>
          <select
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            className="input-modern"
          >
            {TABLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="label-modern">Aksi</label>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="input-modern"
          >
            <option value="all">Semua Aksi</option>
            <option value="INSERT">INSERT</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="label-modern">Dari Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="input-modern"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="label-modern">Sampai Tanggal</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input-modern"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="label-modern">Cari User / No. Dokumen</label>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="User, No. QO/SO/INV, Part..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-modern flex-1"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn-primary shrink-0 px-3.5"
              title="Terapkan Filter"
            >
              <Search className="w-4 h-4" />
              <span className="hidden xl:inline">
                {loading ? 'Memuat...' : 'Cari'}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* TABEL AUDIT LOG */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Tidak ada catatan audit log yang cocok dengan filter ini.
          </div>
        ) : (
          <div className="overflow-auto custom-scrollbar max-h-[68vh]">
            <table className="w-full text-left text-sm border-collapse min-w-[820px]">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="p-3.5 label-modern">Waktu (WIB)</th>
                  <th className="p-3.5 label-modern">User</th>
                  <th className="p-3.5 label-modern">Tabel</th>
                  <th className="p-3.5 label-modern text-center">Aksi</th>
                  <th className="p-3.5 label-modern">Referensi / Ringkasan</th>
                  <th className="p-3.5 label-modern text-center">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="p-3.5 text-xs font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {fmtTimestampID(entry.timestamp)}
                    </td>
                    <td className="p-3.5 font-bold text-slate-800 whitespace-nowrap">
                      {entry.changed_by || '-'}
                    </td>
                    <td className="p-3.5 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {entry.table_name}
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      <span className={getActionBadgeClass(entry.action)}>
                        {entry.action}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-xs text-slate-600 max-w-[260px] truncate">
                      {summarizeRecord(entry)}
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedEntry(entry)}
                        className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors"
                      >
                        Lihat Diff
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL DIFF DETAIL */}
      <Modal
        isOpen={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title={
          selectedEntry
            ? `Detail Audit: ${selectedEntry.table_name} (${selectedEntry.action})`
            : 'Detail Audit'
        }
        maxWidthClass="md:max-w-4xl"
        footer={
          <button
            type="button"
            onClick={() => setSelectedEntry(null)}
            className="btn-secondary"
          >
            Tutup
          </button>
        }
      >
        {selectedEntry && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-400 font-bold uppercase block">
                  Waktu (WIB)
                </span>
                <span className="font-mono font-semibold text-slate-800 mt-0.5 block">
                  {fmtTimestampID(selectedEntry.timestamp)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-bold uppercase block">
                  Diubah Oleh
                </span>
                <span className="font-bold text-slate-800 mt-0.5 block">
                  {selectedEntry.changed_by || '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 font-bold uppercase block">
                  Doc / Record ID
                </span>
                <span className="font-mono text-slate-600 mt-0.5 block break-all">
                  {selectedEntry.doc_id || selectedEntry.record_id || '-'}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-auto custom-scrollbar max-h-[52vh]">
              <table className="w-full text-left text-xs border-collapse min-w-[560px]">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-3 font-bold text-slate-500 uppercase w-44">
                      Kolom
                    </th>
                    <th className="p-3 font-bold text-slate-500 uppercase">
                      Nilai Lama (old_data)
                    </th>
                    <th className="p-3 font-bold text-slate-500 uppercase">
                      Nilai Baru (new_data)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {diffKeys.map((key) => {
                    const oldVal = formatVal(selectedEntry.old_data?.[key]);
                    const newVal = formatVal(selectedEntry.new_data?.[key]);
                    const changed =
                      selectedEntry.action === 'UPDATE' && oldVal !== newVal;
                    return (
                      <tr
                        key={key}
                        className={changed ? 'bg-amber-50/70' : 'bg-white'}
                      >
                        <td className="p-2.5 font-bold text-slate-700 align-top">
                          {key}
                          {changed && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[9px] font-sans uppercase">
                              Berubah
                            </span>
                          )}
                        </td>
                        <td
                          className={`p-2.5 align-top break-all ${
                            changed
                              ? 'text-rose-700 line-through'
                              : 'text-slate-500'
                          }`}
                        >
                          {oldVal}
                        </td>
                        <td
                          className={`p-2.5 align-top break-all ${
                            changed
                              ? 'text-emerald-800 font-bold'
                              : 'text-slate-700'
                          }`}
                        >
                          {newVal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
