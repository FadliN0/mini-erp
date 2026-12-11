'use client';

import React, { useMemo } from 'react';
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
import { fmtRp } from '@/lib/format';
import EmptyState from '@/components/ui/EmptyState';
import type {
  MarginMonthAggregate,
  MonitoringOrderRow,
} from '@/app/dashboard/monitoring/queries';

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
];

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

// =====================================================================
// 1. DISTRIBUSI STATUS SO — Donut PieChart kecil (maks 5 irisan)
// =====================================================================
interface SliceItem {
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

export function OrderStatusDonutChart({
  orders,
}: {
  orders: MonitoringOrderRow[];
}) {
  const slices = useMemo<SliceItem[]>(() => {
    let overdue = 0;
    let lunas = 0;
    let waitingPay = 0;
    let waitingDo = 0;
    let inProgress = 0;

    for (const o of orders) {
      if (o.is_overdue) {
        overdue += 1;
      } else if (o.payment_status === 'lunas') {
        lunas += 1;
      } else if (
        o.payment_status === 'belum' ||
        o.payment_status === 'partial'
      ) {
        waitingPay += 1;
      } else if (o.delivery_status === 'belum') {
        waitingDo += 1;
      } else {
        inProgress += 1;
      }
    }

    return [
      { name: 'Lunas', value: lunas, color: '#059669' },
      { name: 'Menunggu Bayar', value: waitingPay, color: '#2563eb' },
      { name: 'Kirim / Siap Tagih', value: inProgress, color: '#64748b' },
      { name: 'Belum DO', value: waitingDo, color: '#f59e0b' },
      { name: 'Overdue', value: overdue, color: '#e11d48' },
    ].filter((s) => s.value > 0);
  }, [orders]);

  const total = orders.length;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Distribusi Status SO
          </h3>
          <p className="text-[11px] text-slate-500">
            Ringkasan posisi {total} pesanan aktif
          </p>
        </div>
      </div>

      {total === 0 ? (
        <EmptyState
          compact
          icon={<PieChartIcon className="w-5 h-5" />}
          title="Belum ada Sales Order"
          description="Distribusi status akan tampil setelah ada pesanan."
        />
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="w-36 h-36 shrink-0 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={42}
                  outerRadius={62}
                  paddingAngle={2}
                  strokeWidth={0}
                  isAnimationActive={false}
                >
                  {slices.map((s) => (
                    <Cell key={s.name} fill={s.color} />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-lg font-bold text-slate-900 leading-none tabular-nums">
                {total}
              </span>
              <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                Total SO
              </span>
            </div>
          </div>

          <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {slices.map((s) => {
              const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
              return (
                <div
                  key={s.name}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 tabular-nums"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate">{s.name}</span>
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-base font-bold text-slate-900">
                      {s.value}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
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
}

// =====================================================================
// 2. MARGIN PER BULAN — ComposedChart (Bar Omset + Line % Margin)
// =====================================================================
interface MarginChartPoint {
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
      <p className="font-semibold text-slate-700">{label}</p>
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
            pt.margin_total < 0 ? 'text-rose-600' : 'text-emerald-700'
          }`}
        >
          {fmtRp(pt.margin_total)} ({pt.margin_pct.toFixed(1)}%)
        </span>
      </div>
    </div>
  );
}

export function MarginByMonthChart({
  marginByMonth,
}: {
  marginByMonth: MarginMonthAggregate[];
}) {
  const chartData = useMemo<MarginChartPoint[]>(() => {
    return [...marginByMonth]
      .filter((m) => m.complete_count > 0)
      .sort((a, b) => a.month_key.localeCompare(b.month_key))
      .slice(-12)
      .map((m) => ({
        label: fmtShortMonth(m.month_key),
        sell_total: m.sell_total,
        buy_total: m.buy_total,
        margin_total: m.margin_total,
        margin_pct: Number((m.margin_pct ?? 0).toFixed(1)),
      }));
  }, [marginByMonth]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-slate-900">
          Tren Omset &amp; Persentase Margin per Bulan
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Hanya mencakup SO dengan data invoice dan pembelian vendor lengkap
        </p>
      </div>

      {chartData.length === 0 ? (
        <EmptyState
          compact
          icon={<BarChart3 className="w-5 h-5" />}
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
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tickFormatter={fmtAxisRp}
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fontSize: 12, fill: '#64748b' }}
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
              />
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
                dot={{ r: 3.5, fill: '#059669', stroke: '#fff', strokeWidth: 1.5 }}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
