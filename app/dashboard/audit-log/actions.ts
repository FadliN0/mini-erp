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
  limit?: number;
};

type AuditLogResult =
  | { success: true; data: AuditLogEntry[] }
  | { success: false; error: string };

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
    const limit = Math.min(Math.max(Number(filter.limit) || 150, 10), 500);

    const buildQuery = (orderCol: 'changed_at' | 'created_at') => {
      let q = admin
        .from('document_audit_log')
        .select('*')
        .order(orderCol, { ascending: false })
        .limit(limit);

      if (filter.tableName && filter.tableName !== 'all') {
        q = q.eq('table_name', filter.tableName);
      }
      if (filter.action && filter.action !== 'all') {
        q = q.eq('action', filter.action);
      }
      return q;
    };

    // Coba urut berdasarkan changed_at terlebih dahulu, fallback ke created_at bila kolom berbeda
    let res = await buildQuery('changed_at');
    if (res.error && /column .*changed_at.* does not exist/i.test(res.error.message)) {
      res = await buildQuery('created_at');
    }
    if (res.error) throw res.error;

    const rows = ((res.data ?? []) as RawAuditRow[]).map((r, idx) => ({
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
    }));

    const q = (filter.search ?? '').trim().toLowerCase();
    const filtered = q
      ? rows.filter((row) => {
          const hay = [
            row.changed_by ?? '',
            row.table_name,
            row.action,
            row.doc_id ?? '',
            row.record_id ?? '',
            row.old_data ? JSON.stringify(row.old_data) : '',
            row.new_data ? JSON.stringify(row.new_data) : '',
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : rows;

    return { success: true, data: filtered };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
