-- ============================================================================
-- MODUL 1 — SO DELIVERY-ONLY (PENGIRIMAN PENGGANTI, TIDAK DITAGIH)
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent (tidak ada backfill paksa; data lama tetap
--     is_delivery_only = false).
--   - Tidak mengubah signature RPC mana pun maupun fungsi log_document_change().
--   - Audit trigger sales_orders existing memanggil log_document_change() yang
--     memakai to_jsonb(NEW) / to_jsonb(OLD) tanpa daftar kolom eksplisit,
--     sehingga ke-4 kolom baru ini otomatis ikut tercatat di document_audit_log.
-- ============================================================================

-- 1) Kolom baru pada public.sales_orders
ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS is_delivery_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reference_so_id uuid REFERENCES public.sales_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reference_invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivery_only_reason text;

-- 2) Constraint pengaman: SO tidak boleh mereferensikan dirinya sendiri
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'chk_sales_orders_ref_not_self'
       AND conrelid = 'public.sales_orders'::regclass
  ) THEN
    ALTER TABLE public.sales_orders
      ADD CONSTRAINT chk_sales_orders_ref_not_self
      CHECK (reference_so_id IS NULL OR reference_so_id <> id);
  END IF;
END
$$;

-- 3) Index parsial untuk filter delivery-only, referensi SO, dan referensi Invoice
CREATE INDEX IF NOT EXISTS idx_sales_orders_is_delivery_only
  ON public.sales_orders (is_delivery_only)
  WHERE is_delivery_only = true;

CREATE INDEX IF NOT EXISTS idx_sales_orders_reference_so_id
  ON public.sales_orders (reference_so_id)
  WHERE reference_so_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sales_orders_reference_invoice_id
  ON public.sales_orders (reference_invoice_id)
  WHERE reference_invoice_id IS NOT NULL;
