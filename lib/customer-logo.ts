/**
 * Helper logo pelanggan untuk UI internal (bukan print sheet).
 * Bucket publik Supabase Storage: 'customer-logos'.
 */

export const CUSTOMER_LOGO_BUCKET = 'customer-logos';
export const MAX_CUSTOMER_LOGO_BYTES = 1024 * 1024; // 1 MB
export const ALLOWED_CUSTOMER_LOGO_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export function getCustomerLogoUrl(logoPath?: string | null): string | null {
  const clean = (logoPath ?? '').trim();
  if (!clean) return null;
  if (/^https?:\/\//i.test(clean) || clean.startsWith('blob:')) {
    return clean;
  }
  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
  if (!baseUrl) return null;
  const encodedPath = clean
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${baseUrl}/storage/v1/object/public/${CUSTOMER_LOGO_BUCKET}/${encodedPath}`;
}

const SKIP_COMPANY_PREFIXES = new Set([
  'PT',
  'CV',
  'UD',
  'PD',
  'TBK',
  'FA',
  'KOPERASI',
  'PERUM',
  'YAYASAN',
]);

export function getCompanyInitials(companyName?: string | null): string {
  const clean = (companyName ?? '')
    .replace(/[.,()\-_/]+/g, ' ')
    .trim();
  if (!clean) return '?';

  const tokens = clean
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const meaningful = tokens.filter(
    (t) => !SKIP_COMPANY_PREFIXES.has(t.toUpperCase()),
  );
  const pool = meaningful.length > 0 ? meaningful : tokens;

  if (pool.length === 1) {
    return pool[0].slice(0, 2).toUpperCase();
  }
  return `${pool[0][0] ?? ''}${pool[1][0] ?? ''}`.toUpperCase();
}

const AVATAR_PALETTE = [
  'bg-blue-50 text-blue-700 border-blue-200',
  'bg-slate-100 text-slate-700 border-slate-200',
  'bg-emerald-50 text-emerald-700 border-emerald-200',
  'bg-amber-50 text-amber-800 border-amber-200',
  'bg-indigo-50 text-indigo-700 border-indigo-200',
  'bg-cyan-50 text-cyan-800 border-cyan-200',
  'bg-teal-50 text-teal-800 border-teal-200',
  'bg-rose-50 text-rose-700 border-rose-200',
] as const;

export function getCompanyAvatarTone(companyName?: string | null): string {
  const text = (companyName ?? '').trim().toUpperCase();
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}
