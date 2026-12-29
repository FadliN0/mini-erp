-- ============================================================================
-- TARGET TAHUNAN PERUSAHAAN (COMPANY ANNUAL TARGET)
-- ============================================================================
-- Konvensi pada tabel public.company_targets:
--   - month = 0       : Target Tahunan Perusahaan untuk tahun `year`
--   - month = 1 .. 12 : Target Bulanan Perusahaan untuk bulan `month`, tahun `year`
--
-- Aman dijalankan pada database produksi (additive & idempotent):
--   - Menghapus CHECK constraint lama pada kolom `month` jika sebelumnya hanya
--     mengizinkan 1..12, lalu memasang CHECK (month BETWEEN 0 AND 12).
--   - Memastikan unique constraint/index pada (month, year) tersedia untuk upsert.
--   - Tidak menyentuh data bulanan yang sudah ada.
-- ============================================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.company_targets'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%month%'
  LOOP
    EXECUTE format('ALTER TABLE public.company_targets DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.company_targets
  ADD CONSTRAINT company_targets_month_check CHECK (month >= 0 AND month <= 12);

CREATE UNIQUE INDEX IF NOT EXISTS idx_company_targets_month_year
  ON public.company_targets (month, year);
