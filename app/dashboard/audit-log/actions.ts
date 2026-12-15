'use server';

import { createClient as createSupabaseRawClient } from '@supabase/supabase-js';
import { requireSuperAdmin } from '@/lib/auth-guards';
import { getErrorMessage } from '@/lib/errors';

export type AuditLogEntry = {
  id: string;
  table_name: string;
  doc_id: string | null;
  record_id: string | null;
  action: string;
  changed_by: string | null;
  changed_by_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  timestamp: string | null;
};

type RawAuditRow = {
  id?: string | number | null;
  table_name?: string | null;
  doc_id?: string | null;
  record_id?: string | null;
  action?: string | null;
  changed_by?: string | null;
  changed_by_id?: string | null;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
  changed_at?: string | null;
  created_at?: string | null;
};

export type AuditLogFilter = {
  tableName?: string;
  action?: string;
  search?: string;
  startDate?: string; // YYYY-MM-DD (WIB)
  endDate?: string; // YYYY-MM-DD (WIB)
  limit?: number;
};

type AuditLogResult =
  | { success: true; data: AuditLogEntry[] }
  | { success: false; error: string };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeOrToken(raw: string): string {
  return raw.replace(/[,()*%\\]/g, '').trim();
}

function createRawAdminClient() {
  return createSupabaseRawClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}

export async function fetchAuditLogsAction(
  filter: AuditLogFilter = {},
): Promise<AuditLogResult> {
  try {
    await requireSuperAdmin();
    const admin = createRawAdminClient();
    const limit = Math.min(Math.max(Number(filter.limit) || 200, 10), 1000);
    const rawSearch = (filter.search ?? '').trim();
    const safeSearch = sanitizeOrToken(rawSearch);

    const buildQuery = (
      orderCol: 'changed_at' | 'created_at',
      includeJsonOr: boolean,
    ) => {
      let q = admin
        .from('document_audit_log')
        .select('*')
        .order(orderCol, { ascending: false });

      if (filter.tableName && filter.tableName !== 'all') {
        q = q.eq('table_name', filter.tableName);
      }
      if (filter.action && filter.action !== 'all') {
        q = q.eq('action', filter.action);
      }
      if (filter.startDate && /^\d{4}-\d{2}-\d{2}$/.test(filter.startDate)) {
        q = q.gte(orderCol, `${filter.startDate}T00:00:00+07:00`);
      }
      if (filter.endDate && /^\d{4}-\d{2}-\d{2}$/.test(filter.endDate)) {
        q = q.lte(orderCol, `${filter.endDate}T23:59:59.999+07:00`);
      }

      // Pencarian dilakukan di server SEBELUM limit
      if (safeSearch) {
        const parts = [
          `changed_by.ilike.%${safeSearch}%`,
          `table_name.ilike.%${safeSearch}%`,
          `action.ilike.%${safeSearch}%`,
        ];
        if (UUID_RE.test(safeSearch)) {
          parts.push(`doc_id.eq.${safeSearch}`, `record_id.eq.${safeSearch}`);
        }
        if (includeJsonOr) {
          const jsonKeys = [
            'quotation_number',
            'so_number',
            'do_number',
            'invoice_number',
            'part_code',
            'part_name',
            'name',
            'company_name',
            'vendor_invoice_no',
            'reference_number',
          ];
          for (const key of jsonKeys) {
            parts.push(`new_data->>${key}.ilike.%${safeSearch}%`);
            parts.push(`old_data->>${key}.ilike.%${safeSearch}%`);
          }
        }
        q = q.or(parts.join(','));
      }

      return q.limit(limit);
    };

    // Coba changed_at + pencarian JSONB di server; fallback ke created_at atau non-JSONB bila skema berbeda
    let res = await buildQuery('changed_at', true);
    if (res.error && /column .*changed_at.* does not exist/i.test(res.error.message)) {
      res = await buildQuery('created_at', true);
    }
    if (res.error && safeSearch) {
      res = await buildQuery('changed_at', false);
      if (res.error && /column .*changed_at.* does not exist/i.test(res.error.message)) {
        res = await buildQuery('created_at', false);
      }
    }
    if (res.error) throw res.error;

    const rows: AuditLogEntry[] = ((res.data ?? []) as RawAuditRow[]).map(
      (r, idx) => ({
        id: String(r.id ?? `${idx}`),
        table_name: r.table_name ?? '-',
        doc_id: r.doc_id ?? null,
        record_id: r.record_id ?? null,
        action: (r.action ?? '-').toUpperCase(),
        changed_by: r.changed_by ?? null,
        changed_by_id: r.changed_by_id ?? null,
        old_data: r.old_data ?? null,
        new_data: r.new_data ?? null,
        timestamp: r.changed_at ?? r.created_at ?? null,
      }),
    );

    return { success: true, data: rows };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
