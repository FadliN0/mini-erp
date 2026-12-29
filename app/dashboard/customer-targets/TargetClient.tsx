'use client';

import React, { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  getCustomerHistoryAction,
  saveCompanyAnnualTargetAction,
  saveCompanyTargetAction,
  saveCustomerTargetAction,
} from './actions';
import { useToast } from '@/components/ui/Alert';
import CurrencyInput from '@/components/ui/CurrencyInput';
import { getErrorMessage } from '@/lib/errors';
import { fmtRp, fmtRpCompact } from '@/lib/format';

// ─── TYPES ────────────────────────────────────────────────────────────────────
type CustomerTargetData = {
  customer_id: string;
  company_name: string;
  target_amount: number;
  target_id: string | undefined;
  achieved_amount: number;
  achievement_percentage: number;
};

type CustomerTargetRow = {
  id: string;
  name: string;
  target: number;
  target_id: string | undefined;
  actual: number;
  percent: number;
  status: 'achieved' | 'on_track' | 'lagging' | 'unset';
};

type StatusFilter = 'all' | 'achieved' | 'on_track' | 'lagging' | 'unset';
type SortOption = 'actual_desc' | 'percent_desc' | 'target_desc' | 'name_asc';

interface Props {
  initialMonth: number;
  initialYear: number;
  initialCompanyTarget: number;
  initialAnnualTarget: number;
  initialAnnualActual: number;
  totalMonthlyTargetsInYear: number;
  filledMonthsCount: number;
  initialCustomerData: CustomerTargetData[];
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTH_SHORT = [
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

function resolveCustomerStatus(
  target: number,
  percent: number,
): CustomerTargetRow['status'] {
  if (target <= 0) return 'unset';
  if (percent >= 100) return 'achieved';
  if (percent >= 75) return 'on_track';
  return 'lagging';
}

// ─── BADGE STATUS ─────────────────────────────────────────────────────────────
function StatusBadge({
  status,
}: {
  status: CustomerTargetRow['status'];
}) {
  if (status === 'achieved') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
        Tercapai
      </span>
    );
  }
  if (status === 'on_track') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20">
        Mendekati
      </span>
    );
  }
  if (status === 'lagging') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20">
        Perlu Dorongan
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-500/15">
      Belum Diatur
    </span>
  );
}

// ─── PROGRESS BAR ─────────────────────────────────────────────────────────────
function ProgressBar({
  pct,
  hasTarget,
}: {
  pct: number;
  hasTarget: boolean;
}) {
  if (!hasTarget) {
    return (
      <div className="flex items-center gap-2.5 text-slate-600">
        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden" />
        <span className="min-w-[44px] text-right text-xs font-semibold tabular-nums">
          -
        </span>
      </div>
    );
  }

  const clipped = Math.min(Math.max(pct, 0), 100);
  const barColor =
    pct >= 100
      ? 'bg-emerald-500'
      : pct >= 75
        ? 'bg-amber-500'
        : 'bg-blue-600';
  const textColor =
    pct >= 100
      ? 'text-emerald-700'
      : pct >= 75
        ? 'text-amber-700'
        : 'text-slate-700';

  return (
    <div className="flex items-center gap-2.5">
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden"
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${clipped}%` }}
        />
      </div>
      <span
        className={`min-w-[44px] text-right text-xs font-bold tabular-nums ${textColor}`}
      >
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

// ─── INLINE INPUT TARGET PELANGGAN ────────────────────────────────────────────
function CustTargetInput({
  item,
  month,
  year,
  savingId,
  onSave,
}: {
  item: CustomerTargetRow;
  month: number;
  year: number;
  savingId: string | null;
  onSave: (id: string, val: string) => Promise<void>;
}) {
  const [val, setVal] = useState(item.target > 0 ? String(item.target) : '');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setVal(item.target > 0 ? String(item.target) : '');
    setDirty(false);
  }, [item.target, month, year]);

  const isSavingThis = savingId === item.id;
  const numericPreview = val.trim() === '' ? 0 : Number(val);
  const validPreview = Number.isFinite(numericPreview) && numericPreview >= 0;

  const handleSave = async () => {
    if (!dirty || isSavingThis) return;
    await onSave(item.id, val.trim() === '' ? '0' : val);
    setDirty(false);
  };

  const handleCancel = () => {
    setVal(item.target > 0 ? String(item.target) : '');
    setDirty(false);
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <div
          className={`flex items-center flex-1 min-w-[140px] rounded-xl border px-2.5 py-1.5 transition-all ${
            dirty
              ? 'bg-blue-50/70 border-blue-400 ring-2 ring-blue-500/15'
              : 'bg-slate-50 border-slate-200 focus-within:bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15'
          }`}
        >
          <span className="text-xs font-bold text-slate-600 mr-1.5 select-none">
            Rp
          </span>
          <CurrencyInput
            hidePrefix
            value={val}
            placeholder="0"
            aria-label={`Target bulanan ${item.name}`}
            onValueChange={(_num, digits) => {
              setVal(digits);
              setDirty(true);
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault();
                void handleSave();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                handleCancel();
              }
            }}
            className="w-full min-w-[90px] bg-transparent text-right text-xs sm:text-sm font-bold text-slate-800 outline-none"
          />
        </div>
        {dirty && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSavingThis || !validPreview}
              title="Simpan target (Enter)"
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isSavingThis ? '...' : 'Simpan'}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSavingThis}
              aria-label="Batalkan perubahan target"
              title="Batalkan perubahan (Esc)"
              className="min-w-[40px] min-h-[40px] px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold transition-colors"
            >
              ✕
            </button>
          </div>
        )}
      </div>
      {dirty && validPreview && (
        <div className="text-[10px] font-semibold text-blue-600 text-right tabular-nums pr-1">
          {fmtRp(numericPreview)}
        </div>
      )}
    </div>
  );
}

// ─── PANEL TREN 6 BULAN ───────────────────────────────────────────────────────
function CustomerHistoryPanel({
  item,
  historyData,
  loading,
}: {
  item: CustomerTargetRow;
  historyData: { label: string; value: number }[];
  loading: boolean;
}) {
  const maxHistory = Math.max(...historyData.map((h) => h.value), 1);
  const avg6m =
    historyData.length > 0
      ? historyData.reduce((s, h) => s + h.value, 0) / historyData.length
      : 0;
  const diff = item.actual - item.target;

  return (
    <div className="bg-slate-50/90 border-t border-slate-200 px-4 sm:px-6 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Ringkasan Angka */}
        <div className="lg:col-span-4 space-y-3">
          <div>
            <div className="text-xs font-extrabold text-slate-800">
              Ringkasan &amp; Tren 6 Bulan
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {item.name}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Realisasi Bulan Ini
              </div>
              <div className="text-sm font-black text-blue-700 tabular-nums mt-1">
                {fmtRp(item.actual)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Rata-rata 6 Bulan
              </div>
              <div className="text-sm font-black text-slate-800 tabular-nums mt-1">
                {loading ? '-' : fmtRp(Math.round(avg6m))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3 col-span-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Selisih terhadap Target
                </div>
                <div
                  className={`text-sm font-black tabular-nums mt-0.5 ${
                    item.target <= 0
                      ? 'text-slate-600'
                      : diff >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-600'
                  }`}
                >
                  {item.target <= 0
                    ? 'Target belum diatur'
                    : diff >= 0
                      ? `+${fmtRp(diff)} (Melampaui)`
                      : `-${fmtRp(Math.abs(diff))} (Sisa target)`}
                </div>
              </div>
              <StatusBadge status={item.status} />
            </div>
          </div>
        </div>

        {/* Grafik Batang 6 Bulan */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Riwayat Omzet 6 Bulan Terakhir
            </span>
            <span className="text-[11px] font-semibold text-slate-600">
              Berdasarkan invoice non-batal
            </span>
          </div>

          {loading ? (
            <div className="h-[140px] flex items-center justify-center text-xs font-semibold text-slate-600">
              Memuat riwayat transaksi...
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 sm:gap-3 items-end min-h-[148px] pt-4">
              {historyData.map((h, i) => {
                const heightPct =
                  maxHistory > 0 ? (h.value / maxHistory) * 100 : 0;
                const isCurrent = i === historyData.length - 1;
                return (
                  <div
                    key={`${h.label}-${i}`}
                    className="flex flex-col items-center justify-end h-[120px] sm:h-[140px] min-w-0"
                  >
                    <div
                      className={`text-[10px] font-bold tabular-nums mb-1.5 truncate max-w-full ${
                        isCurrent
                          ? 'text-blue-700'
                          : h.value > 0
                            ? 'text-slate-700'
                            : 'text-slate-600'
                      }`}
                      title={fmtRp(h.value)}
                    >
                      {h.value > 0 ? fmtRpCompact(h.value) : '-'}
                    </div>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-lg transition-all duration-500 ${
                          isCurrent
                            ? 'bg-blue-600'
                            : h.value > 0
                              ? 'bg-blue-200 hover:bg-blue-300'
                              : 'bg-slate-100'
                        }`}
                        style={{
                          height: h.value > 0 ? `${Math.max(heightPct, 6)}%` : '4px',
                        }}
                      />
                    </div>
                    <div
                      className={`text-[11px] font-bold mt-2 ${
                        isCurrent ? 'text-blue-700' : 'text-slate-500'
                      }`}
                    >
                      {h.label}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function TargetManagementClient({
  initialMonth,
  initialYear,
  initialCompanyTarget,
  initialAnnualTarget,
  initialAnnualActual,
  totalMonthlyTargetsInYear,
  filledMonthsCount,
  initialCustomerData,
}: Props) {
  const router = useRouter();
  const toast = useToast();

  const [savingCompany, setSavingCompany] = useState(false);
  const [savingAnnual, setSavingAnnual] = useState(false);
  const [savingCustId, setSavingCustId] = useState<string | null>(null);
  const [isChangingPeriod, startPeriodTransition] = useTransition();

  // Input target perusahaan (bulanan & tahunan)
  const [compInputVal, setCompInputVal] = useState(
    initialCompanyTarget > 0 ? String(initialCompanyTarget) : '',
  );
  const [annualInputVal, setAnnualInputVal] = useState(
    initialAnnualTarget > 0 ? String(initialAnnualTarget) : '',
  );
  const [yearInputVal, setYearInputVal] = useState(String(initialYear));

  useEffect(() => {
    setCompInputVal(
      initialCompanyTarget > 0 ? String(initialCompanyTarget) : '',
    );
  }, [initialCompanyTarget, initialMonth, initialYear]);

  useEffect(() => {
    setAnnualInputVal(
      initialAnnualTarget > 0 ? String(initialAnnualTarget) : '',
    );
  }, [initialAnnualTarget, initialYear]);

  useEffect(() => {
    setYearInputVal(String(initialYear));
  }, [initialYear]);

  // Pencarian, filter, dan pengurutan
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('actual_desc');

  // Expand riwayat 6 bulan
  const [expandedCustId, setExpandedCustId] = useState<string | null>(null);
  const [historyData, setHistoryData] = useState<
    { label: string; value: number }[]
  >([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Reset expand saat ganti periode
  useEffect(() => {
    setExpandedCustId(null);
    setHistoryData([]);
  }, [initialMonth, initialYear]);

  const navigatePeriod = (newMonth: number, newYear: number) => {
    const safeYear = Math.min(2100, Math.max(2000, newYear));
    startPeriodTransition(() => {
      router.push(
        `/dashboard/customer-targets?month=${newMonth}&year=${safeYear}`,
      );
    });
  };

  const handleStepMonth = (delta: -1 | 1) => {
    let m = initialMonth + delta;
    let y = initialYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    navigatePeriod(m, y);
  };

  const customerData = useMemo<CustomerTargetRow[]>(() => {
    return initialCustomerData.map((item) => {
      const target = Number(item.target_amount || 0);
      const actual = Number(item.achieved_amount || 0);
      const percent = target > 0 ? (actual / target) * 100 : 0;
      return {
        id: item.customer_id,
        name: item.company_name,
        target,
        target_id: item.target_id,
        actual,
        percent,
        status: resolveCustomerStatus(target, percent),
      };
    });
  }, [initialCustomerData]);

  // Agregat ringkasan
  const companyActual = useMemo(
    () => customerData.reduce((sum, item) => sum + item.actual, 0),
    [customerData],
  );
  const totalAllocatedCustomerTarget = useMemo(
    () => customerData.reduce((sum, item) => sum + item.target, 0),
    [customerData],
  );
  const compPercent =
    initialCompanyTarget > 0
      ? (companyActual / initialCompanyTarget) * 100
      : 0;
  const companyStatus = resolveCustomerStatus(
    initialCompanyTarget,
    compPercent,
  );
  const gap = initialCompanyTarget - companyActual;

  const annualPercent =
    initialAnnualTarget > 0
      ? (initialAnnualActual / initialAnnualTarget) * 100
      : 0;
  const annualGap = initialAnnualTarget - initialAnnualActual;

  const counts = useMemo(() => {
    let achieved = 0;
    let on_track = 0;
    let lagging = 0;
    let unset = 0;
    for (const c of customerData) {
      if (c.status === 'achieved') achieved++;
      else if (c.status === 'on_track') on_track++;
      else if (c.status === 'lagging') lagging++;
      else unset++;
    }
    return { achieved, on_track, lagging, unset };
  }, [customerData]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = customerData.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'actual_desc') {
        return b.actual - a.actual || b.target - a.target || a.name.localeCompare(b.name, 'id');
      }
      if (sortBy === 'percent_desc') {
        const pa = a.target > 0 ? a.percent : -1;
        const pb = b.target > 0 ? b.percent : -1;
        return pb - pa || b.actual - a.actual;
      }
      if (sortBy === 'target_desc') {
        return b.target - a.target || b.actual - a.actual;
      }
      return a.name.localeCompare(b.name, 'id');
    });
  }, [customerData, searchQuery, statusFilter, sortBy]);

  const handleExpandRow = async (cust: CustomerTargetRow) => {
    if (expandedCustId === cust.id) {
      setExpandedCustId(null);
      return;
    }
    setExpandedCustId(cust.id);
    setHistoryLoading(true);
    try {
      const res = await getCustomerHistoryAction(cust.id);
      const data = res.data;
      const trend: { label: string; value: number }[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(initialYear, initialMonth - 1, 1);
        d.setMonth(d.getMonth() - i);
        const m = d.getMonth();
        const y = d.getFullYear();
        const total =
          data
            ?.filter((trx) => {
              if (trx.payment_status === 'Uninvoiced') return false;
              if (!trx.invoice_date) return false;
              const td = new Date(trx.invoice_date);
              return td.getMonth() === m && td.getFullYear() === y;
            })
            .reduce((sum, item) => sum + Number(item.total_order_value), 0) || 0;
        trend.push({ label: MONTH_SHORT[m], value: total });
      }
      setHistoryData(trend);
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Memuat Riwayat');
      setHistoryData([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const compNumericVal = compInputVal.trim() === '' ? 0 : Number(compInputVal);
  const compDirty =
    Number.isFinite(compNumericVal) && compNumericVal !== initialCompanyTarget;

  const annualNumericVal =
    annualInputVal.trim() === '' ? 0 : Number(annualInputVal);
  const annualDirty =
    Number.isFinite(annualNumericVal) &&
    annualNumericVal !== initialAnnualTarget;

  const saveAnnualTarget = async (val: string) => {
    const num = val.trim() === '' ? 0 : Number(val.trim());
    if (!Number.isFinite(num) || num < 0) {
      toast.error('Nilai target tahunan perusahaan tidak valid.', 'Validasi');
      return;
    }
    setSavingAnnual(true);
    try {
      await saveCompanyAnnualTargetAction(initialYear, num);
      toast.success(
        `Target tahunan perusahaan ${initialYear} disimpan (${fmtRp(num)}).`,
        'Target Tahunan Tersimpan',
      );
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan Target Tahunan');
    } finally {
      setSavingAnnual(false);
    }
  };

  const saveCompTarget = async (val: string) => {
    const num = val.trim() === '' ? 0 : Number(val.trim());
    if (!Number.isFinite(num) || num < 0) {
      toast.error('Nilai target perusahaan tidak valid.', 'Validasi');
      return;
    }
    setSavingCompany(true);
    try {
      await saveCompanyTargetAction(initialMonth, initialYear, num);
      toast.success(
        `Target perusahaan ${MONTH_NAMES[initialMonth - 1]} ${initialYear} disimpan (${fmtRp(num)}).`,
        'Target Tersimpan',
      );
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan Target');
    } finally {
      setSavingCompany(false);
    }
  };

  const saveCustTarget = async (custId: string, val: string) => {
    const num = val.trim() === '' ? 0 : Number(val.trim());
    if (!Number.isFinite(num) || num < 0) {
      toast.error('Nilai target pelanggan tidak valid.', 'Validasi');
      return;
    }
    setSavingCustId(custId);
    try {
      await saveCustomerTargetAction(custId, initialMonth, initialYear, num);
      const custName =
        customerData.find((c) => c.id === custId)?.name ?? 'Pelanggan';
      toast.success(
        `Target ${custName} diperbarui menjadi ${fmtRp(num)}.`,
        'Target Tersimpan',
      );
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan Target');
    } finally {
      setSavingCustId(null);
    }
  };

  const periodLabel = `${MONTH_NAMES[initialMonth - 1]} ${initialYear}`;
  const annualClampedMonth = Math.min(Math.max(initialMonth, 1), 12);
  const annualTimeElapsedPct = Math.round((annualClampedMonth / 12) * 100);
  const annualMonthsRemaining = Math.max(1, 12 - annualClampedMonth + 1);
  const annualAvgNeeded =
    annualGap > 0 ? Math.ceil(annualGap / annualMonthsRemaining) : 0;
  const annualAccentBorder =
    initialAnnualTarget <= 0
      ? 'border-l-slate-400'
      : annualPercent >= 100
        ? 'border-l-emerald-600'
        : annualPercent >= 75
          ? 'border-l-amber-500'
          : 'border-l-blue-600';
  const annualBarClass =
    initialAnnualTarget <= 0
      ? 'bg-slate-300'
      : annualPercent >= 100
        ? 'bg-emerald-500'
        : annualPercent >= 75
          ? 'bg-amber-500'
          : 'bg-blue-600';
  const annualPctClass =
    initialAnnualTarget <= 0
      ? 'text-slate-500'
      : annualPercent >= 100
        ? 'text-emerald-700'
        : annualPercent >= 75
          ? 'text-amber-700'
          : 'text-blue-700';
  const annualBadgeClass =
    initialAnnualTarget <= 0
      ? 'bg-slate-100 text-slate-700 ring-slate-500/20'
      : annualPercent >= 100
        ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
        : annualPercent >= 75
          ? 'bg-amber-50 text-amber-800 ring-amber-600/20'
          : 'bg-blue-50 text-blue-700 ring-blue-600/20';
  const annualBadgeLabel =
    initialAnnualTarget <= 0
      ? 'Belum Diatur'
      : annualPercent >= 100
        ? 'Target Tercapai'
        : annualPercent >= 75
          ? 'Mendekati Target'
          : 'Perlu Dorongan';

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto pb-12 animate-in fade-in duration-500">
      {/* ── HEADER HALAMAN (STANDAR CORPORATE TRUST) ── */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            Target &amp; KPI
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Kelola target omzet bulanan &amp; tahunan perusahaan serta pelanggan
            untuk periode{' '}
            <strong className="text-slate-800">{periodLabel}</strong> (
            {customerData.length} pelanggan).
          </p>
        </div>

        {/* Pemilih Periode */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          {isChangingPeriod && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 border border-blue-200 px-2.5 py-1.5 rounded-xl">
              <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Memuat...
            </span>
          )}
          <button
            type="button"
            disabled={isChangingPeriod}
            onClick={() => handleStepMonth(-1)}
            aria-label="Bulan sebelumnya"
            title="Bulan sebelumnya"
            className="h-11 w-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold flex items-center justify-center transition-colors shrink-0"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>

          <select
            aria-label="Pilih bulan periode"
            value={initialMonth}
            onChange={(e) =>
              navigatePeriod(Number(e.target.value), initialYear)
            }
            className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 text-sm font-bold text-slate-800 outline-none transition-all cursor-pointer"
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>

          <input
            type="number"
            aria-label="Pilih tahun periode"
            min={2000}
            max={2100}
            value={yearInputVal}
            onChange={(e) => setYearInputVal(e.target.value)}
            onBlur={() => {
              const y = parseInt(yearInputVal, 10);
              if (Number.isFinite(y) && y >= 2000 && y <= 2100 && y !== initialYear) {
                navigatePeriod(initialMonth, y);
              } else {
                setYearInputVal(String(initialYear));
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const y = parseInt(yearInputVal, 10);
                if (Number.isFinite(y) && y >= 2000 && y <= 2100) {
                  navigatePeriod(initialMonth, y);
                }
              }
            }}
            className="h-10 w-24 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 text-sm font-bold text-slate-800 text-center tabular-nums outline-none transition-all"
          />

          <button
            type="button"
            onClick={() => handleStepMonth(1)}
            aria-label="Bulan berikutnya"
            title="Bulan berikutnya"
            className="h-11 w-11 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold flex items-center justify-center transition-colors shrink-0"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* ── PANEL UTAMA TARGET TAHUNAN PERUSAHAAN (DEPAN MATA) ── */}
      <section
        aria-label={`Target Tahunan Perusahaan ${initialYear}`}
        className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${annualAccentBorder} p-5 sm:p-6 shadow-sm space-y-4`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Target Tahunan Perusahaan {initialYear}
              </h2>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ring-1 ring-inset ${annualBadgeClass}`}
              >
                {annualBadgeLabel}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Realisasi omzet kumulatif Jan - Des {initialYear} (YTD). Target
              ini juga langsung tampil di Dashboard Utama dan Monitoring
              Eksekutif.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:min-w-[420px]">
            <div className="flex-1">
              <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 focus-within:bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/15 px-3.5 py-2 transition-all">
                <span className="text-xs font-bold text-slate-600 mr-2 select-none">
                  Rp
                </span>
                <CurrencyInput
                  hidePrefix
                  aria-label={`Target tahunan perusahaan ${initialYear}`}
                  value={annualInputVal}
                  placeholder="Masukkan target tahunan..."
                  onValueChange={(_num, digits) => setAnnualInputVal(digits)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.nativeEvent.isComposing &&
                      e.keyCode !== 229
                    ) {
                      e.preventDefault();
                      void saveAnnualTarget(annualInputVal);
                    }
                  }}
                  className="w-full bg-transparent text-sm sm:text-base font-extrabold text-slate-900 placeholder:text-slate-400 outline-none"
                />
              </div>
              {annualDirty &&
              Number.isFinite(annualNumericVal) &&
              annualNumericVal >= 0 ? (
                <div className="text-[11px] font-semibold text-blue-700 mt-1 px-1 tabular-nums">
                  Pratinjau: {fmtRp(annualNumericVal)}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => void saveAnnualTarget(annualInputVal)}
              disabled={savingAnnual || !annualDirty}
              className="btn-primary min-h-[44px] sm:min-h-[42px] text-sm py-2.5 px-5 shrink-0"
            >
              {savingAnnual ? 'Menyimpan...' : 'Simpan Target Tahunan'}
            </button>
          </div>
        </div>

        {/* Angka Realisasi YTD vs Target + Persentase Besar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span
              className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 tabular-nums"
              title={fmtRp(initialAnnualActual)}
            >
              {fmtRp(initialAnnualActual)}
            </span>
            <span
              className="text-xs sm:text-sm font-semibold text-slate-600 tabular-nums"
              title={
                initialAnnualTarget > 0 ? fmtRp(initialAnnualTarget) : undefined
              }
            >
              {initialAnnualTarget > 0
                ? `/ target ${fmtRp(initialAnnualTarget)}`
                : '(Target tahunan belum diatur)'}
            </span>
          </div>

          <div
            className={`text-2xl sm:text-3xl font-black tabular-nums leading-none ${annualPctClass}`}
          >
            {initialAnnualTarget > 0 ? `${annualPercent.toFixed(1)}%` : '-'}
          </div>
        </div>

        {/* Progress Bar Tahunan + Penanda Kuartal & Bulan */}
        <div className="space-y-2.5">
          <div className="relative">
            <div
              role="progressbar"
              aria-label={`Pencapaian target tahunan ${initialYear}`}
              aria-valuenow={
                initialAnnualTarget > 0 ? Math.round(annualPercent) : 0
              }
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-3 w-full rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/80 overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${annualBarClass}`}
                style={{
                  width: `${
                    initialAnnualTarget > 0
                      ? Math.min(Math.max(annualPercent, 0), 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-1/4 w-px bg-white/80 pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-1/2 w-px bg-white/80 pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-3/4 w-px bg-white/80 pointer-events-none"
            />
            {initialAnnualTarget > 0 &&
            annualTimeElapsedPct > 0 &&
            annualTimeElapsedPct < 100 ? (
              <div
                title={`Posisi bulan dipilih: Bulan ${annualClampedMonth}/12 (${annualTimeElapsedPct}%)`}
                className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-800 rounded-full pointer-events-none"
                style={{ left: `${annualTimeElapsedPct}%` }}
              />
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 pt-2 border-t border-slate-100 text-xs tabular-nums">
            <div>
              <span className="text-slate-500 font-medium">Sisa Target: </span>
              {initialAnnualTarget <= 0 ? (
                <span className="text-slate-600 font-semibold">
                  Belum diatur
                </span>
              ) : annualGap > 0 ? (
                <strong className="text-slate-900">
                  {fmtRpCompact(annualGap)}
                </strong>
              ) : (
                <strong className="text-emerald-700">
                  Terlampaui +{fmtRpCompact(Math.abs(annualGap))}
                </strong>
              )}
            </div>

            <div className="sm:text-center">
              {initialAnnualTarget > 0 && annualGap > 0 ? (
                <>
                  <span className="text-slate-500 font-medium">
                    Butuh rata-rata:{' '}
                  </span>
                  <strong className="text-slate-900">
                    {fmtRpCompact(annualAvgNeeded)}/bln
                  </strong>
                  <span className="text-slate-500">
                    {' '}
                    ({annualMonthsRemaining} bln tersisa)
                  </span>
                </>
              ) : initialAnnualTarget > 0 ? (
                <span className="text-emerald-700 font-semibold">
                  Target tahunan sudah terpenuhi
                </span>
              ) : (
                <span className="text-slate-500">
                  Isi nominal di atas lalu klik Simpan
                </span>
              )}
            </div>

            <div className="sm:text-right text-slate-600">
              Akumulasi target bulanan ({filledMonthsCount}/12 bln):{' '}
              <strong className="text-slate-900">
                {fmtRpCompact(totalMonthlyTargetsInYear)}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* ── STRIP 4 KARTU KPI BULANAN ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Target Perusahaan Bulanan */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Target Bulanan ({MONTH_SHORT[initialMonth - 1]})
          </div>
          <div
            className="text-2xl font-black text-slate-900 tabular-nums"
            title={fmtRp(initialCompanyTarget)}
          >
            {initialCompanyTarget > 0
              ? fmtRpCompact(initialCompanyTarget)
              : 'Belum Diatur'}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            Total target pelanggan:{' '}
            <strong className="text-slate-700">
              {fmtRpCompact(totalAllocatedCustomerTarget)}
            </strong>
          </div>
        </div>

        {/* 2. Realisasi Omzet */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Realisasi Omzet
          </div>
          <div
            className="text-2xl font-black text-blue-700 tabular-nums"
            title={fmtRp(companyActual)}
          >
            {fmtRpCompact(companyActual)}
          </div>
          <div className="text-xs font-medium tabular-nums">
            {initialCompanyTarget <= 0 ? (
              <span className="text-slate-600">
                Atur target bulanan di bawah
              </span>
            ) : gap > 0 ? (
              <span className="text-slate-500">
                Kurang{' '}
                <strong className="text-slate-700">
                  {fmtRpCompact(gap)}
                </strong>{' '}
                menuju target
              </span>
            ) : (
              <span className="text-emerald-700 font-bold">
                Target terlampaui (+{fmtRpCompact(Math.abs(gap))})
              </span>
            )}
          </div>
        </div>

        {/* 3. Pencapaian Keseluruhan */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Pencapaian Keseluruhan
            </span>
            <StatusBadge status={companyStatus} />
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {initialCompanyTarget > 0 ? `${compPercent.toFixed(1)}%` : '-'}
          </div>
          <ProgressBar
            pct={compPercent}
            hasTarget={initialCompanyTarget > 0}
          />
        </div>

        {/* 4. Sebaran Status Pelanggan */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Status Pelanggan
          </div>
          <div className="grid grid-cols-3 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'achieved' ? 'all' : 'achieved')
              }
              className={`rounded-xl p-2 text-center border transition-all ${
                statusFilter === 'achieved'
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-slate-50/70 border-slate-100 hover:border-emerald-200'
              }`}
            >
              <div className="text-lg font-black text-emerald-600 tabular-nums leading-tight">
                {counts.achieved}
              </div>
              <div className="text-[10px] font-bold text-slate-500 mt-0.5">
                Tercapai
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'on_track' ? 'all' : 'on_track')
              }
              className={`rounded-xl p-2 text-center border transition-all ${
                statusFilter === 'on_track'
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-slate-50/70 border-slate-100 hover:border-amber-200'
              }`}
            >
              <div className="text-lg font-black text-amber-600 tabular-nums leading-tight">
                {counts.on_track}
              </div>
              <div className="text-[10px] font-bold text-slate-500 mt-0.5">
                Mendekati
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter(statusFilter === 'lagging' ? 'all' : 'lagging')
              }
              className={`rounded-xl p-2 text-center border transition-all ${
                statusFilter === 'lagging'
                  ? 'bg-rose-50 border-rose-300'
                  : 'bg-slate-50/70 border-slate-100 hover:border-rose-200'
              }`}
            >
              <div className="text-lg font-black text-rose-600 tabular-nums leading-tight">
                {counts.lagging}
              </div>
              <div className="text-[10px] font-bold text-slate-500 mt-0.5">
                Kurang
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* ── PENGATURAN TARGET PERUSAHAAN (RINGKAS 1 BARIS) ── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:px-6 sm:py-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-extrabold text-slate-800">
              Atur Target Perusahaan - {periodLabel}
            </h2>
            {initialCompanyTarget > 0 &&
              totalAllocatedCustomerTarget > 0 &&
              totalAllocatedCustomerTarget < initialCompanyTarget && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  Alokasi pelanggan baru{' '}
                  {Math.round(
                    (totalAllocatedCustomerTarget / initialCompanyTarget) * 100,
                  )}
                  % dari target perusahaan
                </span>
              )}
          </div>
          <p className="text-xs text-slate-500">
            Target ini juga otomatis disinkronkan ke kartu{' '}
            <strong className="text-slate-700">Omzet Bulan Ini</strong> pada
            halaman Monitoring Eksekutif.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:min-w-[400px]">
          <div className="flex-1">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 focus-within:bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/15 px-3.5 py-2 transition-all">
              <span className="text-xs font-bold text-slate-600 mr-2 select-none">
                Rp
              </span>
              <CurrencyInput
                hidePrefix
                aria-label={`Target perusahaan ${periodLabel}`}
                value={compInputVal}
                placeholder="Masukkan nominal target..."
                onValueChange={(_num, digits) => setCompInputVal(digits)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    void saveCompTarget(compInputVal);
                  }
                }}
                className="w-full bg-transparent text-sm sm:text-base font-extrabold text-slate-900 outline-none"
              />
            </div>
            {compDirty && Number.isFinite(compNumericVal) && compNumericVal >= 0 && (
              <div className="text-[11px] font-semibold text-blue-600 mt-1 px-1 tabular-nums">
                Pratinjau: {fmtRp(compNumericVal)}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void saveCompTarget(compInputVal)}
            disabled={savingCompany || !compDirty}
            className="btn-primary min-h-[44px] sm:min-h-[40px] text-sm py-2.5 px-5 shrink-0"
          >
            {savingCompany ? 'Menyimpan...' : 'Simpan Target'}
          </button>
        </div>
      </div>

      {/* ── PENCARIAN & FILTER PELANGGAN ── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Input Cari */}
          <div className="relative flex-1 max-w-md">
            <svg
              className="w-4 h-4 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 105.25 5.25a7.5 7.5 0 0011.4 11.4z"
              />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama pelanggan..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-800 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 outline-none transition-all"
            />
          </div>

          {/* Sort */}
          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="target-sort"
              className="text-xs font-bold text-slate-500 shrink-0"
            >
              Urutkan:
            </label>
            <select
              id="target-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 focus:bg-white focus:border-blue-500 outline-none cursor-pointer"
            >
              <option value="actual_desc">Realisasi Tertinggi</option>
              <option value="percent_desc">Pencapaian Tertinggi</option>
              <option value="target_desc">Target Tertinggi</option>
              <option value="name_asc">Nama Pelanggan (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Filter Status Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {(
            [
              { key: 'all', label: 'Semua', count: customerData.length },
              { key: 'achieved', label: 'Tercapai', count: counts.achieved },
              { key: 'on_track', label: 'Mendekati', count: counts.on_track },
              {
                key: 'lagging',
                label: 'Perlu Dorongan',
                count: counts.lagging,
              },
              { key: 'unset', label: 'Belum Diatur', count: counts.unset },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-200'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}{' '}
                <span
                  className={`ml-1 tabular-nums ${
                    active ? 'text-blue-100' : 'text-slate-600'
                  }`}
                >
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── DAFTAR PENCAPAIAN PELANGGAN ── */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
          <div className="text-sm font-bold text-slate-700">
            Tidak ada pelanggan yang sesuai filter
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Ubah kata kunci pencarian atau pilih status lain untuk melihat
            daftar pelanggan.
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE (>= lg) */}
          <div
            tabIndex={0}
            role="region"
            aria-label={`Tabel target dan pencapaian pelanggan periode ${periodLabel}`}
            className="hidden lg:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="w-full text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th scope="col" className="py-3.5 pl-4 pr-2 w-10">
                    <span className="sr-only">Tren</span>
                  </th>
                  <th scope="col" className="py-3.5 px-3">
                    Pelanggan
                  </th>
                  <th scope="col" className="py-3.5 px-3 w-[270px]">
                    Target Bulan Ini (Rp)
                  </th>
                  <th scope="col" className="py-3.5 px-3 text-right w-[170px]">
                    Realisasi Omzet
                  </th>
                  <th scope="col" className="py-3.5 px-3 w-[200px]">
                    Pencapaian
                  </th>
                  <th scope="col" className="py-3.5 pl-3 pr-5 text-center w-[140px]">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((item) => {
                  const isExpanded = expandedCustId === item.id;
                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        className={`transition-colors ${
                          isExpanded ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2">
                          <button
                            type="button"
                            onClick={() => void handleExpandRow(item)}
                            aria-expanded={isExpanded}
                            aria-label={`Lihat tren 6 bulan ${item.name}`}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                              isExpanded
                                ? 'bg-blue-100 text-blue-700'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-700'
                            }`}
                          >
                            <svg
                              className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={2.2}
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M19 9l-7 7-7-7"
                              />
                            </svg>
                          </button>
                        </td>

                        <th
                          scope="row"
                          className="py-3.5 px-3 font-bold text-sm text-slate-900 cursor-pointer"
                          onClick={() => void handleExpandRow(item)}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 text-xs font-extrabold flex items-center justify-center shrink-0">
                              {item.name.charAt(0).toUpperCase()}
                            </div>
                            <span className="truncate max-w-[280px]">
                              {item.name}
                            </span>
                          </div>
                        </th>

                        <td className="py-3.5 px-3">
                          <CustTargetInput
                            item={item}
                            month={initialMonth}
                            year={initialYear}
                            savingId={savingCustId}
                            onSave={saveCustTarget}
                          />
                        </td>

                        <td
                          className="py-3.5 px-3 text-right font-extrabold text-sm text-slate-800 tabular-nums"
                          title={fmtRp(item.actual)}
                        >
                          {fmtRp(item.actual)}
                        </td>

                        <td className="py-3.5 px-3">
                          <ProgressBar
                            pct={item.percent}
                            hasTarget={item.target > 0}
                          />
                        </td>

                        <td className="py-3.5 pl-3 pr-5 text-center">
                          <StatusBadge status={item.status} />
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr>
                          <td colSpan={6} className="p-0">
                            <CustomerHistoryPanel
                              item={item}
                              historyData={historyData}
                              loading={historyLoading}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* MOBILE & TABLET CARDS (< lg) */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredCustomers.map((item) => {
              const isExpanded = expandedCustId === item.id;
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
                >
                  <div className="p-4 space-y-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 text-xs font-extrabold flex items-center justify-center shrink-0">
                          {item.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="font-bold text-sm text-slate-900 truncate">
                          {item.name}
                        </div>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                        <div className="text-[10px] font-bold uppercase text-slate-600">
                          Realisasi
                        </div>
                        <div className="font-extrabold text-slate-800 tabular-nums mt-0.5">
                          {fmtRp(item.actual)}
                        </div>
                      </div>
                      <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                        <div className="text-[10px] font-bold uppercase text-slate-600">
                          Target Saat Ini
                        </div>
                        <div className="font-extrabold text-slate-800 tabular-nums mt-0.5">
                          {item.target > 0 ? fmtRp(item.target) : 'Belum diatur'}
                        </div>
                      </div>
                    </div>

                    <ProgressBar
                      pct={item.percent}
                      hasTarget={item.target > 0}
                    />

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Ubah Target Bulan Ini
                      </div>
                      <CustTargetInput
                        item={item}
                        month={initialMonth}
                        year={initialYear}
                        savingId={savingCustId}
                        onSave={saveCustTarget}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleExpandRow(item)}
                      aria-expanded={isExpanded}
                      className="w-full py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-600 flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>
                        {isExpanded
                          ? 'Sembunyikan Tren 6 Bulan'
                          : 'Lihat Tren 6 Bulan'}
                      </span>
                      <svg
                        className={`w-3.5 h-3.5 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2.2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    </button>
                  </div>

                  {isExpanded && (
                    <CustomerHistoryPanel
                      item={item}
                      historyData={historyData}
                      loading={historyLoading}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
