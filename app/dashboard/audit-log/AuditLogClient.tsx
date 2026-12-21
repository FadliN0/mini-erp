'use client';

import { memo, useCallback, useId, useMemo, useState } from 'react';
import { Download, RefreshCw, RotateCcw, Search } from 'lucide-react';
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
] as const;

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5] as const;

const RECORD_SUMMARY_KEYS = [
  'quotation_number',
  'so_number',
  'do_number',
  'invoice_number',
  'part_code',
  'name',
  'vendor_invoice_no',
  'reference_number',
] as const;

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
  if (val === null || val === undefined) return '-';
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
  for (const key of RECORD_SUMMARY_KEYS) {
    if (src[key] && String(src[key]).trim() !== '') {
      return String(src[key]);
    }
  }
  return entry.doc_id ? `${entry.doc_id.slice(0, 12)}...` : '-';
}

interface AuditLogListProps {
  logs: AuditLogEntry[];
  loading: boolean;
  hasActiveFilters: boolean;
  onSelectEntry: (entry: AuditLogEntry) => void;
  onResetFilters: () => void;
}

const AuditLogList = memo(function AuditLogList({
  logs,
  loading,
  hasActiveFilters,
  onSelectEntry,
  onResetFilters,
}: AuditLogListProps) {
  if (loading) {
    return (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Memuat data audit log...</span>

        {/* Skeleton Desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-xs font-semibold text-slate-600">
                  Waktu (WIB)
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-600">
                  User
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-600">
                  Tabel
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-600 text-center">
                  Aksi
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-600">
                  Referensi
                </th>
                <th className="px-4 py-3 text-xs font-semibold text-slate-600 text-right">
                  Detail
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {SKELETON_ROWS.map((idx) => (
                <tr key={idx}>
                  <td className="px-4 py-3.5">
                    <div className="h-4 w-36 rounded skeleton-block" />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="h-4 w-28 rounded skeleton-block" />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="h-4 w-24 rounded skeleton-block" />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="h-5 w-16 mx-auto rounded skeleton-block" />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="h-4 w-32 rounded skeleton-block" />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="h-8 w-20 ml-auto rounded-lg skeleton-block" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Skeleton Mobile */}
        <div className="md:hidden divide-y divide-slate-200">
          {SKELETON_ROWS.slice(0, 4).map((idx) => (
            <div key={idx} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="h-4 w-32 rounded skeleton-block" />
                <div className="h-5 w-16 rounded skeleton-block" />
              </div>
              <div className="h-3.5 w-44 rounded skeleton-block" />
              <div className="h-11 w-full rounded-lg skeleton-block" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="px-6 py-12 text-center space-y-3">
        <p className="text-sm font-medium text-slate-700">
          Tidak ada catatan audit log yang cocok dengan filter ini.
        </p>
        <p className="text-xs text-slate-600">
          Ubah rentang tanggal, jenis aksi, atau kata kunci pencarian untuk melihat rekaman lain.
        </p>
        {hasActiveFilters ? (
          <div className="pt-1">
            <button
              type="button"
              onClick={onResetFilters}
              className="btn-secondary min-h-[44px]"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {/* Tampilan Tabel Desktop */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Daftar rekaman audit log"
        className="hidden md:block overflow-auto custom-scrollbar max-h-[68vh] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
      >
        <table className="w-full text-left text-sm border-collapse min-w-[780px]">
          <caption className="sr-only">
            Daftar rekaman perubahan data audit log sistem
          </caption>
          <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
            <tr>
              <th
                scope="col"
                className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap"
              >
                Waktu (WIB)
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap"
              >
                User
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap"
              >
                Tabel
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-xs font-semibold text-slate-600 text-center whitespace-nowrap"
              >
                Aksi
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap"
              >
                Referensi
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-xs font-semibold text-slate-600 text-right whitespace-nowrap"
              >
                Detail
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((entry) => {
              const formattedTime = fmtTimestampID(entry.timestamp);
              const summary = summarizeRecord(entry);
              const actor = entry.changed_by || '-';
              return (
                <tr
                  key={entry.id}
                  style={{
                    contentVisibility: 'auto',
                    containIntrinsicSize: '0 52px',
                  }}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="px-4 py-3 text-xs font-mono text-slate-700 whitespace-nowrap tabular-nums">
                    {formattedTime}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                    {actor}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                    {entry.table_name}
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <span className={getActionBadgeClass(entry.action)}>
                      {entry.action}
                    </span>
                  </td>
                  <td
                    className="px-4 py-3 font-mono text-xs text-slate-700 max-w-[260px] truncate"
                    title={summary}
                  >
                    {summary}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectEntry(entry)}
                      aria-label={`Lihat diff ${entry.table_name} ${entry.action} oleh ${actor}`}
                      className="inline-flex items-center justify-center min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1"
                    >
                      Lihat Diff
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tampilan Stacked Responsif Mobile */}
      <div
        role="region"
        aria-label="Daftar rekaman audit log"
        className="md:hidden divide-y divide-slate-200"
      >
        {logs.map((entry) => {
          const formattedTime = fmtTimestampID(entry.timestamp);
          const summary = summarizeRecord(entry);
          const actor = entry.changed_by || '-';
          return (
            <article
              key={entry.id}
              style={{
                contentVisibility: 'auto',
                containIntrinsicSize: '0 148px',
              }}
              className="p-4 space-y-2.5 bg-white"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-slate-900 break-all">
                    {entry.table_name}
                  </p>
                  <p className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                    {formattedTime}
                  </p>
                </div>
                <span className={`${getActionBadgeClass(entry.action)} shrink-0`}>
                  {entry.action}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="min-w-0">
                  <dt className="text-slate-600 font-medium">User</dt>
                  <dd className="text-slate-900 font-semibold truncate">
                    {actor}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-slate-600 font-medium">Referensi</dt>
                  <dd className="font-mono text-slate-800 truncate">
                    {summary}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => onSelectEntry(entry)}
                aria-label={`Lihat diff ${entry.table_name} ${entry.action} oleh ${actor}`}
                className="w-full inline-flex items-center justify-center min-h-[44px] px-3 py-2 text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Lihat Diff
              </button>
            </article>
          );
        })}
      </div>
    </>
  );
});

const AuditDiffContent = memo(function AuditDiffContent({
  entry,
}: {
  entry: AuditLogEntry;
}) {
  const diffRows = useMemo(() => {
    const keys = Array.from(
      new Set([
        ...Object.keys(entry.old_data ?? {}),
        ...Object.keys(entry.new_data ?? {}),
      ]),
    ).sort();

    return keys.map((key) => {
      const oldVal = formatVal(entry.old_data?.[key]);
      const newVal = formatVal(entry.new_data?.[key]);
      const changed = entry.action === 'UPDATE' && oldVal !== newVal;
      return { key, oldVal, newVal, changed };
    });
  }, [entry]);

  const changedCount = useMemo(
    () => diffRows.filter((row) => row.changed).length,
    [diffRows],
  );

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200">
        <div>
          <dt className="text-slate-600 font-semibold">Waktu (WIB)</dt>
          <dd className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
            {fmtTimestampID(entry.timestamp)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-600 font-semibold">Diubah Oleh</dt>
          <dd className="font-semibold text-slate-900 mt-0.5">
            {entry.changed_by || '-'}
          </dd>
        </div>
        <div>
          <dt className="text-slate-600 font-semibold">Doc / Record ID</dt>
          <dd className="font-mono text-slate-800 mt-0.5 break-all">
            {entry.doc_id || entry.record_id || '-'}
          </dd>
        </div>
      </dl>

      <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {entry.action === 'UPDATE'
            ? `${changedCount} dari ${diffRows.length} kolom berubah`
            : `${diffRows.length} kolom tercatat`}
        </span>
        <span className={getActionBadgeClass(entry.action)}>{entry.action}</span>
      </div>

      {/* Tabel Diff Desktop */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Perbandingan nilai lama dan nilai baru"
        className="hidden sm:block rounded-lg border border-slate-200 overflow-auto custom-scrollbar max-h-[50vh] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
      >
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
            <tr>
              <th
                scope="col"
                className="p-3 font-semibold text-slate-700 w-44"
              >
                Kolom
              </th>
              <th scope="col" className="p-3 font-semibold text-slate-700">
                Nilai Lama (old_data)
              </th>
              <th scope="col" className="p-3 font-semibold text-slate-700">
                Nilai Baru (new_data)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono">
            {diffRows.map(({ key, oldVal, newVal, changed }) => (
              <tr
                key={key}
                className={changed ? 'bg-amber-50/70' : 'bg-white'}
              >
                <td className="p-2.5 font-semibold text-slate-800 align-top">
                  <span>{key}</span>
                  {changed ? (
                    <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-sans font-semibold">
                      Berubah
                    </span>
                  ) : null}
                </td>
                <td
                  className={`p-2.5 align-top break-all ${
                    changed
                      ? 'text-rose-700 line-through'
                      : 'text-slate-600'
                  }`}
                >
                  {oldVal}
                </td>
                <td
                  className={`p-2.5 align-top break-all ${
                    changed
                      ? 'text-emerald-800 font-semibold'
                      : 'text-slate-800'
                  }`}
                >
                  {newVal}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Daftar Diff Stacked Mobile */}
      <div className="sm:hidden rounded-lg border border-slate-200 divide-y divide-slate-200 max-h-[50vh] overflow-y-auto">
        {diffRows.map(({ key, oldVal, newVal, changed }) => (
          <div
            key={key}
            className={`p-3 space-y-1.5 text-xs ${
              changed ? 'bg-amber-50/70' : 'bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-slate-900 break-all">
                {key}
              </span>
              {changed ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-semibold shrink-0">
                  Berubah
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-1 font-mono">
              <div>
                <span className="font-sans text-slate-600 font-medium">
                  Lama:{' '}
                </span>
                <span
                  className={`break-all ${
                    changed
                      ? 'text-rose-700 line-through'
                      : 'text-slate-600'
                  }`}
                >
                  {oldVal}
                </span>
              </div>
              <div>
                <span className="font-sans text-slate-600 font-medium">
                  Baru:{' '}
                </span>
                <span
                  className={`break-all ${
                    changed
                      ? 'text-emerald-800 font-semibold'
                      : 'text-slate-800'
                  }`}
                >
                  {newVal}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

export default function AuditLogClient({
  initialLogs,
  initialError,
}: {
  initialLogs: AuditLogEntry[];
  initialError: string | null;
}) {
  const toast = useToast();
  const idPrefix = useId();
  const tableId = `${idPrefix}-table`;
  const actionId = `${idPrefix}-action`;
  const startDateId = `${idPrefix}-start-date`;
  const endDateId = `${idPrefix}-end-date`;
  const searchId = `${idPrefix}-search`;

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

  const hasActiveFilters =
    tableFilter !== 'all' ||
    actionFilter !== 'all' ||
    startDate !== '' ||
    endDate !== '' ||
    search.trim() !== '';

  const runFetch = useCallback(
    async (params: {
      tableName: string;
      action: string;
      startDate?: string;
      endDate?: string;
      search: string;
    }) => {
      setLoading(true);
      setError(null);
      const res = await fetchAuditLogsAction({
        ...params,
        limit: 300,
      });
      if (res.success) {
        setLogs(res.data);
      } else {
        setError(res.error);
        toast.error(res.error, 'Gagal Memuat Audit Log');
      }
      setLoading(false);
    },
    [toast],
  );

  const handleRefresh = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      await runFetch({
        tableName: tableFilter,
        action: actionFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search,
      });
    },
    [runFetch, tableFilter, actionFilter, startDate, endDate, search],
  );

  const handleResetFilters = useCallback(() => {
    setTableFilter('all');
    setActionFilter('all');
    setStartDate('');
    setEndDate('');
    setSearch('');
    void runFetch({
      tableName: 'all',
      action: 'all',
      startDate: undefined,
      endDate: undefined,
      search: '',
    });
  }, [runFetch]);

  const handleSelectEntry = useCallback((entry: AuditLogEntry) => {
    setSelectedEntry(entry);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedEntry(null);
  }, []);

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

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto pb-10">
      {/* HEADER HALAMAN */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Audit Log Sistem
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Rekaman perubahan data (INSERT, UPDATE, DELETE) beserta nilai lama dan baru untuk akses Superadmin.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0 || loading}
            aria-label="Export CSV Audit Log"
            className="btn-secondary min-h-[44px] min-w-[44px] px-3 sm:px-4 shrink-0 whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading}
            aria-label="Segarkan Audit Log"
            className="btn-secondary min-h-[44px] min-w-[44px] px-3 sm:px-4 shrink-0 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${loading ? 'motion-safe:animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Segarkan</span>
          </button>
        </div>
      </header>

      {error ? (
        <AlertBanner
          variant="error"
          title="Gagal Memuat Audit Log"
          message={error}
          onClose={() => setError(null)}
        />
      ) : null}

      {/* WORKBENCH: FILTER + STATUS + DATA */}
      <section
        aria-label="Filter dan daftar audit log"
        className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
      >
        <form
          onSubmit={handleRefresh}
          className="p-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
        >
          <div className="lg:col-span-3">
            <label
              htmlFor={tableId}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Tabel
            </label>
            <select
              id={tableId}
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="input-modern min-h-[44px]"
            >
              {TABLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor={actionId}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Aksi
            </label>
            <select
              id={actionId}
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="input-modern min-h-[44px]"
            >
              <option value="all">Semua Aksi</option>
              <option value="INSERT">INSERT</option>
              <option value="UPDATE">UPDATE</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor={startDateId}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Dari Tanggal
            </label>
            <input
              id={startDateId}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-modern min-h-[44px]"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor={endDateId}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Sampai Tanggal
            </label>
            <input
              id={endDateId}
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input-modern min-h-[44px]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label
              htmlFor={searchId}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Cari User / No. Dokumen
            </label>
            <div className="flex gap-2">
              <input
                id={searchId}
                type="search"
                placeholder="User, QO/SO/INV, Part..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-modern min-h-[44px] flex-1 min-w-0"
              />
              <button
                type="submit"
                disabled={loading}
                aria-label="Terapkan filter audit log"
                className="btn-primary min-h-[44px] min-w-[44px] px-3.5 shrink-0"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">
                  {loading ? 'Memuat...' : 'Terapkan'}
                </span>
              </button>
            </div>
          </div>
        </form>

        {/* BAR RINGKASAN & RESET */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="tabular-nums">
            {loading
              ? 'Memuat rekaman audit log...'
              : `${logs.length} rekaman ditampilkan`}
          </span>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={loading}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          ) : null}
        </div>

        <AuditLogList
          logs={logs}
          loading={loading}
          hasActiveFilters={hasActiveFilters}
          onSelectEntry={handleSelectEntry}
          onResetFilters={handleResetFilters}
        />
      </section>

      {/* MODAL DIFF DETAIL */}
      <Modal
        isOpen={Boolean(selectedEntry)}
        onClose={handleCloseModal}
        title={
          selectedEntry
            ? `Detail Audit: ${selectedEntry.table_name} (${selectedEntry.action})`
            : 'Detail Audit'
        }
        maxWidthClass="md:max-w-4xl"
        footer={
          <button
            type="button"
            onClick={handleCloseModal}
            className="btn-secondary min-h-[44px]"
          >
            Tutup
          </button>
        }
      >
        {selectedEntry ? <AuditDiffContent entry={selectedEntry} /> : null}
      </Modal>
    </div>
  );
}
