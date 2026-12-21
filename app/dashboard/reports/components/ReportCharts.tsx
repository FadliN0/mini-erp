'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, TrendingUp, Users } from 'lucide-react';
import { fmtRp, fmtRpCompact } from '@/lib/format';
import EmptyState from '@/components/ui/EmptyState';
import type { MonthlyChartPoint } from '../actions';
import type { AsOfAgingCustomer } from '@/lib/reporting';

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

function MoneyTooltip({
  active,
  payload,
  label,
  seriesName,
  tone = 'blue',
}: {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: string;
  seriesName: string;
  tone?: 'blue' | 'emerald' | 'rose';
}) {
  if (!active || !payload || payload.length === 0) return null;
  const val = Number(payload[0]?.value ?? 0);
  const textCls =
    tone === 'emerald'
      ? 'text-emerald-700'
      : tone === 'rose'
        ? 'text-rose-700'
        : 'text-blue-700';

  return (
    <div className="bg-white border border-slate-200 shadow-sm rounded-lg px-3.5 py-2.5 text-xs">
      <p className="font-semibold text-slate-700 mb-1">{label}</p>
      <p className={`font-bold tabular-nums ${textCls}`}>
        {seriesName}: {fmtRp(val)}
      </p>
    </div>
  );
}

export function SalesMonthlyBarChart({ data }: { data: MonthlyChartPoint[] }) {
  const total = data.reduce((s, d) => s + d.amount, 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Penjualan per Bulan (Omset Invoice)
          </h3>
          <p className="text-xs text-slate-500">
            Basis tanggal terbit invoice pada rentang terpilih
          </p>
        </div>
        {data.length > 0 && (
          <span className="text-xs font-bold text-blue-700 tabular-nums">
            Total: {fmtRpCompact(total)}
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <EmptyState
          compact
          icon={<BarChart3 className="w-5 h-5" />}
          title="Tidak ada data penjualan"
          description="Belum ada invoice terbit pada periode yang dipilih."
        />
      ) : (
        <div className="w-full h-[230px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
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
                tickFormatter={fmtAxisRp}
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                content={<MoneyTooltip seriesName="Penjualan" tone="blue" />}
                cursor={{ fill: '#f8fafc' }}
              />
              <Bar
                dataKey="amount"
                fill="#2563eb"
                radius={[4, 4, 0, 0]}
                maxBarSize={40}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function ReceiptsMonthlyAreaChart({
  data,
}: {
  data: MonthlyChartPoint[];
}) {
  const total = data.reduce((s, d) => s + d.amount, 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Penerimaan Kas per Bulan
          </h3>
          <p className="text-xs text-slate-500">
            Basis tanggal bayar (payment_date) pada rentang terpilih
          </p>
        </div>
        {data.length > 0 && (
          <span className="text-xs font-bold text-emerald-700 tabular-nums">
            Total: {fmtRpCompact(total)}
          </span>
        )}
      </div>

      {data.length === 0 ? (
        <EmptyState
          compact
          icon={<TrendingUp className="w-5 h-5" />}
          title="Tidak ada data penerimaan"
          description="Belum ada pembayaran tercatat pada periode yang dipilih."
        />
      ) : (
        <div className="w-full h-[230px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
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
                tickFormatter={fmtAxisRp}
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                content={
                  <MoneyTooltip seriesName="Uang Masuk" tone="emerald" />
                }
              />
              <Area
                type="monotone"
                dataKey="amount"
                stroke="#059669"
                strokeWidth={2.25}
                fill="#059669"
                fillOpacity={0.12}
                dot={{ r: 3.5, fill: '#059669', stroke: '#fff', strokeWidth: 1.5 }}
                activeDot={{ r: 5, fill: '#059669', stroke: '#fff', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function ReceivablesByCustomerBarChart({
  data,
}: {
  data: AsOfAgingCustomer[];
}) {
  const top = data.slice(0, 8);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">
          Piutang Terbesar per Customer (Per Tanggal Potong)
        </h3>
        <p className="text-xs text-slate-500">
          Top {top.length} pelanggan berdasarkan sisa tagihan per tanggal potong
        </p>
      </div>

      {top.length === 0 ? (
        <EmptyState
          compact
          icon={<Users className="w-5 h-5" />}
          title="Tidak ada piutang beredar"
          description="Seluruh invoice hingga tanggal potong sudah lunas."
        />
      ) : (
        <div
          className="w-full"
          style={{ height: Math.max(190, top.length * 32 + 24) }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={top}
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
                interval="preserveStartEnd"
                tickFormatter={fmtAxisRp}
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="customer_name"
                width={104}
                tickFormatter={(v: string) => truncateLabel(v, 14)}
                tick={{ fontSize: 11, fill: '#334155' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={<MoneyTooltip seriesName="Sisa Piutang" tone="rose" />}
                cursor={{ fill: '#f8fafc' }}
              />
              <Bar
                dataKey="total"
                fill="#2563eb"
                radius={[0, 4, 4, 0]}
                barSize={16}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
