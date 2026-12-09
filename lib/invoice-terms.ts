export const FRANCO_SUGGESTIONS = [
  'Franco Site',
  'Franco Jakarta',
  'Franco GTS',
] as const;

export const PAYMENT_CATEGORIES = [
  'Cash Before Delivery (CBD)',
  'Payment on Delivery (POD)',
] as const;

export type PaymentCategory = (typeof PAYMENT_CATEGORIES)[number];

export const DUE_TERM_UNITS = ['Hari', 'Bulan'] as const;

export type DueTermUnit = (typeof DUE_TERM_UNITS)[number];

/**
 * Mengembalikan tanggal hari ini di zona waktu Asia/Jakarta dalam format YYYY-MM-DD.
 */
export function todayJakartaISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Menghitung tanggal jatuh tempo (YYYY-MM-DD) dari tanggal terbit (YYYY-MM-DD) + term.
 * - 'Hari': tambah jumlah hari kalender.
 * - 'Bulan': tambah jumlah bulan kalender (dengan penjepitan hari akhir bulan, mis. 31 Jan + 1 Bulan = 28/29 Feb).
 */
export function computeInvoiceDueDateISO(
  issueDateISO: string,
  termValue: number,
  termUnit: DueTermUnit,
): string {
  const [yStr, mStr, dStr] = issueDateISO.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const safeVal = Number.isFinite(termValue) && termValue >= 0 ? Math.floor(termValue) : 0;

  if (termUnit === 'Bulan') {
    const totalMonths = m - 1 + safeVal;
    const targetYear = y + Math.floor(totalMonths / 12);
    const targetMonth = ((totalMonths % 12) + 12) % 12;
    const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(d, daysInTargetMonth);
    return new Date(Date.UTC(targetYear, targetMonth, clampedDay)).toISOString().slice(0, 10);
  }

  return new Date(Date.UTC(y, m - 1, d + safeVal)).toISOString().slice(0, 10);
}
