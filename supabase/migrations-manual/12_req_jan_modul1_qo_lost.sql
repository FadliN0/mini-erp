-- ============================================================================
-- REQ CLIENT GO-LIVE JANUARI — MODUL 1: QO LOST OTOMATIS 30 HARI
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent (tidak mengubah/menghapus kolom atau data lama)
--   - Tidak mengubah signature RPC maupun fungsi audit log_document_change()
--   - Perubahan lost_reset_at otomatis tercatat di document_audit_log melalui
--     trigger audit quotations yang sudah ada (to_jsonb OLD/NEW)
-- ============================================================================

ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS lost_reset_at timestamptz;

COMMENT ON COLUMN public.quotations.lost_reset_at IS
  'Timestamp terakhir QO Lost dibuka kembali (Buka Kembali). Basis umur 30 hari QO Lost = COALESCE(lost_reset_at, created_at).';

CREATE INDEX IF NOT EXISTS idx_quotations_sent_lost_basis
  ON public.quotations (status, lost_reset_at, created_at)
  WHERE status = 'Sent';
