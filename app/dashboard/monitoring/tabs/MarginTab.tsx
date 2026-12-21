'use client';

import React, { memo, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { fmtRp, fmtRpCompact } from '@/lib/format';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import { StatusBadge } from '@/components/ui/status-badges';
import type {
  MarginCustomerAggregate,
  MarginMonthAggregate,
  MonitoringMarginRow,
} from '../queries';
import { fmtMonthKey } from './shared';

const MarginByMonthChart = dynamic(
  () =>
    import('@/components/MonitoringCharts').then((m) => m.MarginByMonthChart),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="h-4 w-56 rounded skeleton-block" />
        <div className="h-[250px] w-full rounded-lg skeleton-block" />
      </div>
    ),
  },
);

interface MarginTabProps {
  margins: MonitoringMarginRow[];
  marginByMonth: MarginMonthAggregate[];
  marginByCustomer: MarginCustomerAggregate[];
}

export const MarginTab = memo(function MarginTab({
  margins,
  marginByMonth,
  marginByCustomer,
}: MarginTabProps) {
  const [marginSearch, setMarginSearch] = useState('');
  const [marginMonthFilter, setMarginMonthFilter] = useState<string>('all');
  const [marginStatusFilter, setMarginStatusFilter] = useState<
    'all' | 'complete' | 'incomplete'
  >('all');

  const filteredMargins = useMemo(() => {
    const q = marginSearch.trim().toLowerCase();
    return margins.filter((m) => {
      if (marginMonthFilter !== 'all' && m.month_key !== marginMonthFilter) {
        return false;
      }
      if (marginStatusFilter === 'complete') {
        if (!m.has_invoice || !m.has_purchase) return false;
      } else if (marginStatusFilter === 'incomplete') {
        if (m.has_purchase && m.has_invoice) return false;
      }
      if (
        q &&
        !m.so_number.toLowerCase().includes(q) &&
        !m.customer_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [margins, marginMonthFilter, marginStatusFilter, marginSearch]);

  const marginColumns = useMemo<DataTableColumnDef<MonitoringMarginRow>[]>(
    () => [
      {
        accessorKey: 'so_number',
        header: 'No. SO & Customer',
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex items-center gap-2.5 min-w-0">
              <CustomerAvatar
                companyName={m.customer_name}
                logoPath={m.customer_logo_path}
                size="list"
              />
              <div className="min-w-0">
                <Link
                  href={`/dashboard/sales-orders/${m.so_id}`}
                  className="font-mono text-xs font-semibold text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                >
                  {m.so_number}
                </Link>
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {m.customer_name}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'month_key',
        header: 'Bulan',
        cell: ({ row }) => (
          <span className="text-xs text-slate-700 whitespace-nowrap">
            {fmtMonthKey(row.original.month_key)}
          </span>
        ),
      },
      {
        accessorKey: 'sell_value',
        header: 'Nilai Jual (INV)',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const m = row.original;
          return m.has_invoice ? (
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {fmtRp(m.sell_value)}
            </span>
          ) : (
            <span className="text-xs text-slate-600">Belum ada invoice</span>
          );
        },
      },
      {
        accessorKey: 'buy_value',
        header: 'Nilai Beli (Vendor)',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const m = row.original;
          return m.has_purchase ? (
            <span className="font-semibold text-slate-700 whitespace-nowrap">
              {fmtRp(m.buy_value)}
            </span>
          ) : (
            <span className="text-xs text-amber-800 font-semibold">-</span>
          );
        },
      },
      {
        accessorKey: 'margin_amount',
        header: 'Margin',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const m = row.original;
          if (!m.has_purchase) {
            return (
              <StatusBadge tone="warning">Data beli belum lengkap</StatusBadge>
            );
          }
          if (!m.has_invoice) {
            return <StatusBadge tone="neutral">Menunggu invoice</StatusBadge>;
          }
          return (
            <span
              className={`font-bold whitespace-nowrap ${
                (m.margin_amount ?? 0) < 0
                  ? 'text-rose-700'
                  : (m.margin_pct ?? 0) < 10
                    ? 'text-amber-800'
                    : 'text-emerald-700'
              }`}
            >
              {fmtRp(m.margin_amount ?? 0)}
              {m.margin_pct !== null ? ` (${m.margin_pct.toFixed(1)}%)` : ''}
            </span>
          );
        },
      },
    ],
    [],
  );

  const hasFilters =
    marginMonthFilter !== 'all' ||
    marginStatusFilter !== 'all' ||
    marginSearch.trim() !== '';

  return (
    <div className="space-y-5">
      <MarginByMonthChart
        marginByMonth={marginByMonth}
        selectedMonthKey={marginMonthFilter}
        onSelectMonth={setMarginMonthFilter}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Per Bulan (klik baris untuk memfilter detail) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="erp-card-header">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Agregat Margin per Bulan
              </h2>
              <p className="text-xs text-slate-600">
                Klik bulan untuk memfilter tabel detail di bawah.
              </p>
            </div>
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label="Agregat margin per bulan"
            className="overflow-auto max-h-64 custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="erp-table text-xs">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th>Bulan</th>
                  <th className="text-right">Jual</th>
                  <th className="text-right">Beli</th>
                  <th className="text-right">Margin</th>
                  <th className="text-center">SO</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {marginByMonth.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-slate-600"
                    >
                      Belum ada data invoice.
                    </td>
                  </tr>
                ) : (
                  marginByMonth.map((m) => {
                    const isSelected = marginMonthFilter === m.month_key;
                    return (
                      <tr
                        key={m.month_key}
                        className={isSelected ? 'bg-blue-50/70' : undefined}
                      >
                        <td className="font-semibold text-slate-900 whitespace-nowrap">
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() =>
                              setMarginMonthFilter(
                                isSelected ? 'all' : m.month_key,
                              )
                            }
                            className={`text-left hover:text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded ${
                              isSelected ? 'text-blue-700 underline' : ''
                            }`}
                          >
                            {fmtMonthKey(m.month_key)}
                          </button>
                        </td>
                        <td className="text-right text-slate-700 whitespace-nowrap">
                          {m.complete_count > 0
                            ? fmtRpCompact(m.sell_total)
                            : '-'}
                        </td>
                        <td className="text-right text-slate-700 whitespace-nowrap">
                          {m.complete_count > 0
                            ? fmtRpCompact(m.buy_total)
                            : '-'}
                        </td>
                        <td className="text-right font-bold whitespace-nowrap">
                          {m.complete_count > 0 ? (
                            <span
                              className={
                                m.margin_total < 0
                                  ? 'text-rose-700'
                                  : 'text-emerald-700'
                              }
                            >
                              {fmtRpCompact(m.margin_total)}
                              {m.margin_pct !== null
                                ? ` (${m.margin_pct.toFixed(1)}%)`
                                : ''}
                            </span>
                          ) : (
                            <span className="text-slate-600 font-normal">
                              Belum lengkap
                            </span>
                          )}
                        </td>
                        <td className="text-center text-slate-600 whitespace-nowrap">
                          {m.complete_count}
                          {m.incomplete_count > 0
                            ? ` (+${m.incomplete_count} blm)`
                            : ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Per Customer */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="erp-card-header">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Agregat Margin per Customer
              </h2>
              <p className="text-xs text-slate-600">
                SO tanpa data pembelian tidak dimasukkan ke kalkulasi margin.
              </p>
            </div>
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label="Agregat margin per customer"
            className="overflow-auto max-h-64 custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="erp-table text-xs">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th>Customer</th>
                  <th className="text-right">Jual</th>
                  <th className="text-right">Margin</th>
                  <th className="text-center">SO</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {marginByCustomer.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 text-center text-slate-600"
                    >
                      Belum ada data margin.
                    </td>
                  </tr>
                ) : (
                  marginByCustomer.map((c) => (
                    <tr key={c.customer_id}>
                      <td className="font-semibold text-slate-900 max-w-[220px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CustomerAvatar
                            companyName={c.customer_name}
                            logoPath={c.customer_logo_path}
                            size="list"
                          />
                          <Link
                            href={`/dashboard/customers/${c.customer_id}`}
                            className="hover:text-blue-700 hover:underline truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                          >
                            {c.customer_name}
                          </Link>
                        </div>
                      </td>
                      <td className="text-right text-slate-700 whitespace-nowrap">
                        {c.complete_count > 0
                          ? fmtRpCompact(c.sell_total)
                          : '-'}
                      </td>
                      <td className="text-right font-bold whitespace-nowrap">
                        {c.complete_count > 0 ? (
                          <span
                            className={
                              c.margin_total < 0
                                ? 'text-rose-700'
                                : 'text-emerald-700'
                            }
                          >
                            {fmtRpCompact(c.margin_total)}
                            {c.margin_pct !== null
                              ? ` (${c.margin_pct.toFixed(1)}%)`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-slate-600 font-normal">
                            Belum lengkap
                          </span>
                        )}
                      </td>
                      <td className="text-center text-slate-600 whitespace-nowrap">
                        {c.complete_count}
                        {c.incomplete_count > 0
                          ? ` (+${c.incomplete_count} blm)`
                          : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* DETAIL MARGIN PER SO */}
      <div className="space-y-3">
        <FilterBar
          searchValue={marginSearch}
          onSearchChange={setMarginSearch}
          searchPlaceholder="Cari No. SO / Customer..."
          hasActiveFilters={hasFilters}
          onReset={() => {
            setMarginSearch('');
            setMarginMonthFilter('all');
            setMarginStatusFilter('all');
          }}
          rightSlot={
            <span className="text-xs text-slate-600">
              Jual = invoice non-Cancelled · Beli = pembelian terhubung SO
            </span>
          }
        >
          <select
            aria-label="Filter bulan margin"
            value={marginMonthFilter}
            onChange={(e) => setMarginMonthFilter(e.target.value)}
            className="min-h-[40px] bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <option value="all">Semua Bulan</option>
            {marginByMonth.map((m) => (
              <option key={m.month_key} value={m.month_key}>
                {fmtMonthKey(m.month_key)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter kelengkapan margin"
            value={marginStatusFilter}
            onChange={(e) =>
              setMarginStatusFilter(
                e.target.value as 'all' | 'complete' | 'incomplete',
              )
            }
            className="min-h-[40px] bg-slate-50 focus:bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <option value="all">Semua Pesanan</option>
            <option value="complete">Data Lengkap Saja</option>
            <option value="incomplete">Data Beli Belum Lengkap</option>
          </select>
        </FilterBar>

        <DataTable
          data={filteredMargins}
          columns={marginColumns}
          getRowId={(r) => r.so_id}
          minWidthClass="min-w-[780px]"
          maxHeightClass="max-h-[55vh]"
          stickyHeader
          pageSize={25}
          emptyTitle="Tidak ada data margin pada filter ini"
          emptyDescription="Ubah filter bulan, pencarian, atau status kelengkapan untuk melihat pesanan lain."
        />
      </div>
    </div>
  );
});
