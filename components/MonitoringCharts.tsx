'use client';

import React, { memo, useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, PieChart as PieChartIcon } from 'lucide-react';
import { fmtRp, fmtRpCompact } from '@/lib/format';
import EmptyState from '@/components/ui/EmptyState';
import type {
  MarginMonthAggregate,
  MonitoringOrderRow,
} from '@/app/dashboard/monitoring/queries';

export type OrderStatusBucket =
  | 'lunas'
  | 'waiting_pay'
  | 'in_progress'
  | 'waiting_do'
  | 'overdue';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ags',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

function fmtShortMonth(key: string): string {
  const [y, m] = key.split('-');
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12) return `${MONTH_LABELS[idx]} ${y.slice(-2)}`;
  return key;
}

function fmtAxisRp(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${Math.round(val / 1_000_000)}jt`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}rb`;
  return String(val);
}

export function getOrderStatusBucket(o: MonitoringOrderRow): OrderStatusBucket {
  if (o.is_overdue) return 'overdue';
  if (o.payment_status === 'lunas') return 'lunas';
  if (o.payment_status === 'belum' || o.payment_status === 'partial') {
    return 'waiting_pay';
  }
  if (o.delivery_status === 'belum') return 'waiting_do';
  return 'in_progress';
}

// =====================================================================
// 1. DISTRIBUSI STATUS SO: Donut PieChart interaktif (maks 5 irisan)
// =====================================================================
interface SliceItem {
  id: OrderStatusBucket;
  name: string;
  value: number;
  color: string;
}

type DonutTooltipProps = {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: SliceItem;
  }>;
};

function DonutTooltip({ active, payload }: DonutTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-lg px-3 py-2 text-xs tabular-nums">
      <div className="flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span className="font-semibold text-slate-700">{item.name}</span>
      </div>
      <p className="font-bold text-slate-900 mt-0.5">{item.value} SO</p>
    </div>
  );
}

export const OrderStatusDonutChart = memo(function OrderStatusDonutChart({
  orders,
  activeBucket = null,
  onSelectBucket,
}: {
  orders: MonitoringOrderRow[];
  activeBucket?: OrderStatusBucket | null;
  onSelectBucket?: (bucket: OrderStatusBucket) => void;
}) {
  const slices = useMemo<SliceItem[]>(() => {
    const counts: Record<OrderStatusBucket, number> = {
      lunas: 0,
      waiting_pay: 0,
      in_progress: 0,
      waiting_do: 0,
      overdue: 0,
    };

    for (const o of orders) {
      counts[getOrderStatusBucket(o)] += 1;
    }

    const items: SliceItem[] = [
      { id: 'overdue', name: 'Overdue', value: counts.overdue, color: '#e11d48' },
      { id: 'waiting_do', name: 'Belum DO', value: counts.waiting_do, color: '#f59e0b' },
      { id: 'waiting_pay', name: 'Menunggu Bayar', value: counts.waiting_pay, color: '#2563eb' },
      { id: 'in_progress', name: 'Kirim / Siap Tagih', value: counts.in_progress, color: '#64748b' },
      { id: 'lunas', name: 'Lunas', value: counts.lunas, color: '#059669' },
    ];
    return items.filter((s) => s.value > 0);
  }, [orders]);

  const total = orders.length;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Distribusi Status SO
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {onSelectBucket
              ? `Ringkasan ${total} pesanan aktif. Klik status untuk memfilter tabel.`
              : `Ringkasan posisi ${total} pesanan aktif`}
          </p>
        </div>
        {activeBucket && onSelectBucket ? (
          <button
            type="button"
            onClick={() => onSelectBucket(activeBucket)}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 hover:underline min-h-[36px] px-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Tampilkan semua status
          </button>
        ) : null}
      </div>

      {total === 0 ? (
        <EmptyState
          compact
          icon={<PieChartIcon className="w-5 h-5" aria-hidden="true" />}
          title="Belum ada Sales Order"
          description="Distribusi status akan tampil setelah ada pesanan."
        />
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="w-32 h-32 shrink-0 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={38}
                  outerRadius={56}
                  paddingAngle={2}
                  strokeWidth={0}
                  isAnimationActive={false}
                  onClick={(entry) => {
                    const slice = (entry as { payload?: SliceItem })?.payload;
                    if (onSelectBucket && slice?.id) {
                      onSelectBucket(slice.id);
                    }
                  }}
                  className={onSelectBucket ? 'cursor-pointer' : undefined}
                >
                  {slices.map((s) => (
                    <Cell
                      key={s.id}
                      fill={s.color}
                      opacity={
                        activeBucket && activeBucket !== s.id ? 0.35 : 1
                      }
                    />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-base font-bold text-slate-900 leading-none tabular-nums">
                {total}
              </span>
              <span className="text-[11px] font-medium text-slate-600 mt-0.5">
                Total SO
              </span>
            </div>
          </div>

          <div className="flex-1 w-full grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {slices.map((s) => {
              const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
              const isSelected = activeBucket === s.id;

              if (onSelectBucket) {
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectBucket(s.id)}
                    className={`text-left min-h-[44px] rounded-lg px-3 py-2 tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isSelected
                        ? 'bg-blue-50 ring-1 ring-blue-500'
                        : 'bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{s.name}</span>
                    </div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span className="text-base font-bold text-slate-900">
                        {s.value}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        {pct}%
                      </span>
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={s.id}
                  className="rounded-lg bg-slate-50 px-3 py-2 tabular-nums"
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{s.name}</span>
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-base font-bold text-slate-900">
                      {s.value}
                    </span>
                    <span className="text-xs font-semibold text-slate-600">
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

// =====================================================================
// 2. MARGIN PER BULAN: ComposedChart (Bar Omset + Line % Margin)
// =====================================================================
interface MarginChartPoint {
  month_key: string;
  label: string;
  sell_total: number;
  buy_total: number;
  margin_total: number;
  margin_pct: number;
}

type MarginTooltipProps = {
  active?: boolean;
  payload?: Array<{
    payload?: MarginChartPoint;
  }>;
  label?: string;
};

function MarginMonthTooltip({ active, payload, label }: MarginTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-lg px-3.5 py-2.5 text-xs space-y-1.5 tabular-nums">
      <p className="font-semibold text-slate-800">{label}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="w-2 h-2 rounded-sm bg-blue-600" />
          Omset (Jual)
        </span>
        <span className="font-bold text-slate-900">{fmtRp(pt.sell_total)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="w-2 h-2 rounded-sm bg-slate-300" />
          Pembelian
        </span>
        <span className="font-semibold text-slate-700">
          {fmtRp(pt.buy_total)}
        </span>
      </div>
      <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <span className="w-2 h-2 rounded-full bg-emerald-600" />
          Margin
        </span>
        <span
          className={`font-bold ${
            pt.margin_total < 0 ? 'text-rose-700' : 'text-emerald-700'
          }`}
        >
          {fmtRp(pt.margin_total)} ({pt.margin_pct.toFixed(1)}%)
        </span>
      </div>
    </div>
  );
}

export const MarginByMonthChart = memo(function MarginByMonthChart({
  marginByMonth,
  selectedMonthKey = 'all',
  onSelectMonth,
}: {
  marginByMonth: MarginMonthAggregate[];
  selectedMonthKey?: string;
  onSelectMonth?: (monthKey: string) => void;
}) {
  const chartData = useMemo<MarginChartPoint[]>(() => {
    return [...marginByMonth]
      .filter((m) => m.complete_count > 0)
      .sort((a, b) => a.month_key.localeCompare(b.month_key))
      .slice(-12)
      .map((m) => ({
        month_key: m.month_key,
        label: fmtShortMonth(m.month_key),
        sell_total: m.sell_total,
        buy_total: m.buy_total,
        margin_total: m.margin_total,
        margin_pct: Number((m.margin_pct ?? 0).toFixed(1)),
      }));
  }, [marginByMonth]);

  const periodSummary = useMemo(() => {
    if (chartData.length === 0) return null;
    let sell = 0;
    let margin = 0;
    for (const pt of chartData) {
      sell += pt.sell_total;
      margin += pt.margin_total;
    }
    const avgPct = sell > 0 ? (margin / sell) * 100 : 0;
    return { sell, margin, avgPct };
  }, [chartData]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Tren Omset &amp; Persentase Margin per Bulan
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {onSelectMonth
              ? 'Mencakup SO dengan invoice dan pembelian lengkap. Klik batang bulan untuk memfilter detail.'
              : 'Hanya mencakup SO dengan data invoice dan pembelian vendor lengkap.'}
          </p>
        </div>

        {periodSummary ? (
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs tabular-nums shrink-0">
            <div>
              <dt className="text-slate-600 font-medium">
                Omset ({chartData.length} bln)
              </dt>
              <dd className="font-bold text-slate-900">
                {fmtRpCompact(periodSummary.sell)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-600 font-medium">Total Margin</dt>
              <dd
                className={`font-bold ${
                  periodSummary.margin < 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {fmtRpCompact(periodSummary.margin)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-600 font-medium">Rata-rata</dt>
              <dd className="font-bold text-slate-900">
                {periodSummary.avgPct.toFixed(1)}%
              </dd>
            </div>
          </dl>
        ) : null}
      </div>

      {chartData.length === 0 ? (
        <EmptyState
          compact
          icon={<BarChart3 className="w-5 h-5" aria-hidden="true" />}
          title="Belum ada data margin lengkap"
          description="Grafik margin bulanan tampil setelah SO memiliki invoice dan catatan pembelian terhubung."
        />
      ) : (
        <div className="w-full h-[250px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e2e8f0"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tickFormatter={fmtAxisRp}
                tick={{ fontSize: 12, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fontSize: 12, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
              <Tooltip
                content={<MarginMonthTooltip />}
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
                yAxisId="left"
                dataKey="sell_total"
                name="Omset (Jual)"
                fill="#2563eb"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                className={onSelectMonth ? 'cursor-pointer' : undefined}
                onClick={(entry) => {
                  const pt = (entry as { payload?: MarginChartPoint })?.payload;
                  if (onSelectMonth && pt?.month_key) {
                    onSelectMonth(
                      selectedMonthKey === pt.month_key ? 'all' : pt.month_key,
                    );
                  }
                }}
              >
                {chartData.map((pt) => (
                  <Cell
                    key={pt.month_key}
                    fill="#2563eb"
                    opacity={
                      selectedMonthKey !== 'all' &&
                      selectedMonthKey !== pt.month_key
                        ? 0.35
                        : 1
                    }
                  />
                ))}
              </Bar>
              <Bar
                yAxisId="left"
                dataKey="buy_total"
                name="Pembelian (Beli)"
                fill="#cbd5e1"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="margin_pct"
                name="% Margin"
                stroke="#059669"
                strokeWidth={2.25}
                dot={{
                  r: 3.5,
                  fill: '#059669',
                  stroke: '#fff',
                  strokeWidth: 1.5,
                }}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
});
