-- ============================================================================
-- SHORT-CLOSE SO (TUTUP SISA QTY SEBELUM INVOICE)
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent, tanpa backfill (data lama = tidak short-closed).
--   - Tidak mengubah signature RPC maupun fungsi log_document_change().
--   - Trigger audit sales_orders memakai to_jsonb(NEW)/to_jsonb(OLD) tanpa daftar
--     kolom eksplisit, sehingga kolom baru otomatis tercatat di document_audit_log.
-- ============================================================================

ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS short_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS short_closed_qty numeric,
  ADD COLUMN IF NOT EXISTS short_close_reason text;

CREATE INDEX IF NOT EXISTS idx_sales_orders_short_closed_at
  ON public.sales_orders (short_closed_at)
  WHERE short_closed_at IS NOT NULL;
