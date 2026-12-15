import { todayJakartaISO } from './invoice-terms';

export type QuotationStaleCheckInput = {
  status: string | null | undefined;
  valid_until?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  lost_reset_at?: string | null;
};

export type QuotationStaleInfo = {
  isStale: boolean;
  daysOverdue: number;
  basis: 'valid_until' | 'age_14d' | null;
};

export type QuotationLostInfo = {
  isLost: boolean;
  ageDays: number;
  basisDate: string | null;
};

export function isQuotationCancelled(status?: string | null): boolean {
  const s = (status ?? '').trim().toLowerCase();
  return s === 'cancelled' || s === 'canceled';
}

function toJakartaDateISO(isoString: string): string | null {
  const trimmed = isoString.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return todayJakartaISO(d);
}

/**
 * Selisih hari kalender antara dateA (YYYY-MM-DD) dikurangi dateB (YYYY-MM-DD).
 */
export function diffCalendarDays(dateA: string, dateB: string): number {
  const [yA, mA, dA] = dateA.split('-').map(Number);
  const [yB, mB, dB] = dateB.split('-').map(Number);
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  return Math.floor((utcA - utcB) / (1000 * 60 * 60 * 24));
}

/**
 * Label "Lost" adalah label turunan otomatis (bukan status DB, bukan cron):
 * Quotation berstatus 'Sent' (bukan Draft, Approved, Processed, Cancelled)
 * dengan umur > 30 hari sejak basis COALESCE(lost_reset_at, created_at).
 */
export function getQuotationLostInfo(
  q: Pick<QuotationStaleCheckInput, 'status' | 'created_at' | 'lost_reset_at'>,
  todayISO: string = todayJakartaISO(),
): QuotationLostInfo {
  if ((q.status ?? '').trim() !== 'Sent') {
    return { isLost: false, ageDays: 0, basisDate: null };
  }

  const refTs = q.lost_reset_at || q.created_at;
  if (!refTs) {
    return { isLost: false, ageDays: 0, basisDate: null };
  }

  const refISO = toJakartaDateISO(refTs);
  if (!refISO) {
    return { isLost: false, ageDays: 0, basisDate: null };
  }

  const ageDays = diffCalendarDays(todayISO, refISO);
  if (ageDays > 30) {
    return { isLost: true, ageDays, basisDate: refISO };
  }

  return { isLost: false, ageDays: Math.max(0, ageDays), basisDate: refISO };
}

/**
 * Label "Expired" adalah label turunan otomatis (bukan status DB):
 * Quotation berstatus 'Sent' yang BELUM masuk tahap Lost (> 30 hari) dan:
 *  - tanggal valid_until-nya sudah lewat, ATAU
 *  - bila valid_until kosong, berumur > 14 hari sejak updated_at (fallback created_at)
 * dan belum Approved / Processed / Cancelled.
 */
export function getQuotationStaleInfo(
  q: QuotationStaleCheckInput,
  todayISO: string = todayJakartaISO(),
): QuotationStaleInfo {
  if ((q.status ?? '').trim() !== 'Sent') {
    return { isStale: false, daysOverdue: 0, basis: null };
  }

  // Tahap Lost (>30 hari) menggantikan peringatan awal Expired
  if (getQuotationLostInfo(q, todayISO).isLost) {
    return { isStale: false, daysOverdue: 0, basis: null };
  }

  if (q.valid_until) {
    const validISO = toJakartaDateISO(q.valid_until);
    if (validISO) {
      const diff = diffCalendarDays(todayISO, validISO);
      if (diff > 0) {
        return { isStale: true, daysOverdue: diff, basis: 'valid_until' };
      }
      return { isStale: false, daysOverdue: 0, basis: null };
    }
  }

  const refTs = q.updated_at || q.created_at;
  if (refTs) {
    const refISO = toJakartaDateISO(refTs);
    if (refISO) {
      const ageDays = diffCalendarDays(todayISO, refISO);
      if (ageDays > 14) {
        return { isStale: true, daysOverdue: ageDays - 14, basis: 'age_14d' };
      }
    }
  }

  return { isStale: false, daysOverdue: 0, basis: null };
}
