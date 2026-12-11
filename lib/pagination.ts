// Helper bersama untuk server-side pagination (Supabase .range()) & sanitasi query pencarian.

export const ALLOWED_PAGE_SIZES = [10, 25, 50] as const;
export const DEFAULT_PAGE_SIZE = 25;

export interface ParsedPagination {
  page: number; // 1-based
  pageIndex: number; // 0-based (untuk DataTable)
  pageSize: number;
  from: number; // inclusive
  to: number; // inclusive
}

export function parsePaginationParams(
  params: { page?: string; pageSize?: string },
  defaultSize: number = DEFAULT_PAGE_SIZE,
): ParsedPagination {
  const rawPage = Number(params.page);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const rawSize = Number(params.pageSize);
  const pageSize = (ALLOWED_PAGE_SIZES as readonly number[]).includes(rawSize)
    ? rawSize
    : defaultSize;

  const pageIndex = page - 1;
  const from = pageIndex * pageSize;
  const to = from + pageSize - 1;

  return { page, pageIndex, pageSize, from, to };
}

/**
 * Bersihkan karakter khusus PostgREST `.or()` / `.ilike()` (koma, tanda kurung, wildcard)
 * agar pencarian teks user aman dipakai di filter server.
 */
export function sanitizeSearchPattern(input: string | undefined): string {
  if (!input) return '';
  return input
    .trim()
    .replace(/[%_(),]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
