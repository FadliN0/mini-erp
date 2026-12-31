'use client';

import React from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, CheckCircle2, Users } from 'lucide-react';
import { fmtRp, fmtRpCompact } from '@/lib/format';
import EmptyState from '@/components/ui/EmptyState';
import CustomerAvatar from '@/components/ui/CustomerAvatar';

export interface MonthlyTrendPoint {
  bulan: string;
  omset: number;
  uangMasuk: number;
  piutang: number;
  soCount: number;
}

export interface CustomerCashInPoint {
  customerId?: string | null;
  customer: string;
  logoPath?: string | null;
  amount: number;
}

export interface AgingSummary {
  not_due: number;
  d1_30: number;
  d31_60: number;
  d60_plus: number;
  total: number;
}

function fmtAxisRp(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${Math.round(val / 1_000_000)}jt`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}rb`;
  return String(val);
}

function truncateLabel(label: string, max = 18): string {
  if (label.length <= max) return label;
  return `${label.slice(0, max - 1)}…`;
}

// =====================================================================
// 1. MINI SPARKLINE (KPI CARD) — AreaChart tanpa sumbu, fillOpacity <= 0.15
// =====================================================================
export function KpiSparkline({
  values,
  color = '#2563eb',
}: {
  values: number[];
  color?: string;
}) {
  const data = values.map((v, idx) => ({ idx, v }));
  const hasData = values.some((v) => v > 0);
  if (!hasData) {
    return (
      <div className="h-9 flex items-end">
        <div className="w-full h-px bg-slate-200" />
      </div>
    );
  }

  return (
    <div className="h-9 w-full" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 3, right: 2, left: 2, bottom: 2 }}>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={1.75}
            fill={color}
            fillOpacity={0.12}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// =====================================================================
// 2. TREN 6 BULAN: OMSET (BLUE) vs UANG MASUK (EMERALD) — ComposedChart
// =====================================================================
type ComposedTooltipProps = {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
  }>;
  label?: string;
};

function TrendTooltip({ active, payload, label }: ComposedTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-lg px-3.5 py-2.5 text-xs space-y-1.5">
      <p className="font-semibold text-slate-600">{label}</p>
      {payload.map((entry) => (
        <div
          key={entry.dataKey ?? entry.name}
          className="flex items-center justify-between gap-4 tabular-nums"
        >
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color }}
            />
            {entry.name}
          </span>
          <span className="font-bold text-slate-900">
            {fmtRp(Number(entry.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function RevenueCashTrendChart({
  data,
}: {
  data: MonthlyTrendPoint[];
}) {
  const totalOmset = data.reduce((s, d) => s + d.omset, 0);
  const totalCash = data.reduce((s, d) => s + d.uangMasuk, 0);
  const maxOmset = Math.max(...data.map((d) => d.omset), 0);
  const hasAny = totalOmset > 0 || totalCash > 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Tren Omset vs Uang Masuk
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Perbandingan nilai invoice dan pembayaran diterima 6 bulan terakhir
          </p>
        </div>
        {hasAny && (
          <div className="flex items-center gap-4 text-xs tabular-nums">
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">
                Total Omset (6 Bln)
              </span>
              <span className="font-bold text-slate-800">
                {fmtRpCompact(totalOmset)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">
                Uang Masuk (6 Bln)
              </span>
              <span className="font-bold text-emerald-700">
                {fmtRpCompact(totalCash)}
              </span>
            </div>
          </div>
        )}
      </div>

      {!hasAny ? (
        <EmptyState
          compact
          icon={<BarChart3 className="w-5 h-5" />}
          title="Belum ada data penjualan 6 bulan terakhir"
          description="Grafik tren omset dan uang masuk akan muncul setelah ada invoice aktif."
        />
      ) : (
        <>
          <div className="w-full h-[250px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                  vertical={false}
                />
                <XAxis
                  dataKey="bulan"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={fmtAxisRp}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  content={<TrendTooltip />}
                  cursor={{ fill: '#f8fafc' }}
                />
                <Legend
                  verticalAlign="top"
                  align="left"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '12px', paddingBottom: '12px' }}
                />
                <Bar
                  dataKey="omset"
                  name="Omset (Invoice)"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
                <Area
                  type="monotone"
                  dataKey="uangMasuk"
                  name="Uang Masuk"
                  stroke="#059669"
                  strokeWidth={2.25}
                  fill="#059669"
                  fillOpacity={0.12}
                  dot={{ r: 3.5, fill: '#059669', stroke: '#fff', strokeWidth: 1.5 }}
                  activeDot={{ r: 5, fill: '#059669', stroke: '#fff', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs tabular-nums">
            <div>
              <p className="text-[11px] text-slate-400">Omset Tertinggi</p>
              <p className="font-bold text-slate-900 mt-0.5">
                {fmtRp(maxOmset)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Rata-rata / Bulan</p>
              <p className="font-bold text-slate-800 mt-0.5">
                {fmtRp(Math.round(totalOmset / (data.length || 1)))}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Rasio Tertagih</p>
              <p className="font-bold text-emerald-700 mt-0.5">
                {totalOmset > 0
                  ? `${Math.min(100, Math.round((totalCash / totalOmset) * 100))}%`
                  : '0%'}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// =====================================================================
// 3. UANG MASUK PER CUSTOMER (TOP 8) — Horizontal BarChart
// =====================================================================
type CustomerTooltipProps = {
  active?: boolean;
  payload?: Array<{
    value?: number;
    payload?: CustomerCashInPoint;
  }>;
};

function CustomerCashTooltip({ active, payload }: CustomerTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-lg px-3.5 py-2.5 text-xs">
      <p className="font-semibold text-slate-700 mb-1">{item.customer}</p>
      <p className="font-bold text-emerald-700 tabular-nums">
        {fmtRp(item.amount)}
      </p>
    </div>
  );
}

export function CashInByCustomerChart({
  data,
}: {
  data: CustomerCashInPoint[];
}) {
  const totalTop = data.reduce((s, d) => s + d.amount, 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Uang Masuk per Customer
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Top 8 pelanggan berdasarkan pembayaran diterima
          </p>
        </div>
        {data.length > 0 && (
          <div className="text-right tabular-nums shrink-0">
            <span className="text-[11px] text-slate-400 block">
              Total Top {data.length}
            </span>
            <span className="text-xs font-bold text-emerald-700">
              {fmtRpCompact(totalTop)}
            </span>
          </div>
        )}
      </div>

      {data.length === 0 ? (
        <EmptyState
          compact
          icon={<Users className="w-5 h-5" />}
          title="Belum ada uang masuk"
          description="Peringkat pelanggan akan tampil setelah pembayaran invoice tercatat."
        />
      ) : (
        <>
          <div
            className="w-full"
            style={{ height: Math.max(170, data.length * 28 + 20) }}
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 4, right: 14, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e2e8f0"
                  vertical={false}
                />
                <XAxis
                  type="number"
                  tickFormatter={fmtAxisRp}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="customer"
                  width={136}
                  tickFormatter={(v: string) => truncateLabel(v, 18)}
                  tick={{ fontSize: 12, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<CustomerCashTooltip />}
                  cursor={{ fill: '#f8fafc' }}
                />
                <Bar
                  dataKey="amount"
                  fill="#059669"
                  radius={[0, 4, 4, 0]}
                  barSize={16}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {data.slice(0, 6).map((item, idx) => (
              <div
                key={`${item.customerId ?? item.customer}-${idx}`}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-slate-50/70 border border-slate-100 min-w-0"
              >
                <CustomerAvatar
                  companyName={item.customer}
                  logoPath={item.logoPath}
                  size="list"
                />
                <div className="min-w-0 flex-1">
                  {item.customerId ? (
                    <Link
                      href={`/dashboard/customers/${item.customerId}`}
                      className="text-xs font-semibold text-slate-800 hover:text-blue-600 truncate block"
                      title={item.customer}
                    >
                      {item.customer}
                    </Link>
                  ) : (
                    <span
                      className="text-xs font-semibold text-slate-800 truncate block"
                      title={item.customer}
                    >
                      {item.customer}
                    </span>
                  )}
                  <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                    {fmtRpCompact(item.amount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// =====================================================================
// 4. AGING PIUTANG — SATU STACKED BAR HORIZONTAL (BUKAN PIE)
// =====================================================================
const AGING_BUCKETS = [
  {
    key: 'not_due' as const,
    label: 'Belum Jatuh Tempo',
    color: '#94a3b8',
    textCls: 'text-slate-700',
  },
  {
    key: 'd1_30' as const,
    label: 'Telat 1–30 Hari',
    color: '#f59e0b',
    textCls: 'text-amber-700',
  },
  {
    key: 'd31_60' as const,
    label: 'Telat 31–60 Hari',
    color: '#fb7185',
    textCls: 'text-rose-600',
  },
  {
    key: 'd60_plus' as const,
    label: 'Telat >60 Hari',
    color: '#e11d48',
    textCls: 'text-rose-700',
  },
];

type AgingTooltipProps = {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
  }>;
};

function AgingTooltip({ active, payload }: AgingTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const nonZero = payload.filter((p) => Number(p.value ?? 0) > 0);
  if (nonZero.length === 0) return null;

  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-lg px-3.5 py-2.5 text-xs space-y-1.5">
      <p className="font-semibold text-slate-700">Sebaran Umur Piutang</p>
      {nonZero.map((entry) => (
        <div
          key={entry.dataKey ?? entry.name}
          className="flex items-center justify-between gap-4 tabular-nums"
        >
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span
              className="w-2 h-2 rounded-sm shrink-0"
              style={{ backgroundColor: entry.color }}
            />
            {entry.name}
          </span>
          <span className="font-bold text-slate-900">
            {fmtRp(Number(entry.value ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AgingStackedBar({
  aging,
  title = 'Komposisi Umur Piutang (Aging)',
  subtitle = 'Distribusi sisa tagihan aktif berdasarkan keterlambatan jatuh tempo',
}: {
  aging: AgingSummary;
  title?: string;
  subtitle?: string;
}) {
  const chartRows = [
    {
      name: 'Aging',
      not_due: aging.not_due,
      d1_30: aging.d1_30,
      d31_60: aging.d31_60,
      d60_plus: aging.d60_plus,
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {aging.total > 0 && (
          <div className="text-right tabular-nums">
            <span className="text-[11px] text-slate-400 block">
              Total Piutang Aktif
            </span>
            <span className="text-sm font-bold text-slate-900">
              {fmtRp(aging.total)}
            </span>
          </div>
        )}
      </div>

      {aging.total <= 0 ? (
        <EmptyState
          compact
          icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
          title="Tidak ada piutang berjalan"
          description="Seluruh tagihan aktif sudah lunas."
        />
      ) : (
        <>
          <div className="w-full h-[46px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={chartRows}
                layout="vertical"
                margin={{ top: 4, right: 0, left: 0, bottom: 4 }}
              >
                <XAxis type="number" hide domain={[0, aging.total]} />
                <YAxis type="category" dataKey="name" hide />
                <Tooltip content={<AgingTooltip />} cursor={false} />
                {AGING_BUCKETS.map((b) => (
                  <Bar
                    key={b.key}
                    dataKey={b.key}
                    name={b.label}
                    stackId="aging"
                    fill={b.color}
                    barSize={24}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            {AGING_BUCKETS.map((b) => {
              const amount = aging[b.key];
              const pct =
                aging.total > 0 ? Math.round((amount / aging.total) * 100) : 0;
              return (
                <div
                  key={b.key}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5 tabular-nums"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: b.color }}
                      />
                      {b.label}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                      {pct}%
                    </span>
                  </div>
                  <p className={`text-sm font-bold mt-1 ${b.textCls}`}>
                    {fmtRp(amount)}
                  </p>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
