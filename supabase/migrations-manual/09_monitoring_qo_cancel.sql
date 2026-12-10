-- FASE D2 — QO BATAL (CANCELLED) UNTUK MONITORING ATASAN & QUOTATION
-- Menambahkan kolom alasan & waktu pembatalan pada public.quotations.
-- Aman dijalankan saat sistem aktif (idempotent, tanpa ubah RPC mana pun).

ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancelled_at  timestamptz;

-- Pastikan bila ada CHECK constraint pada kolom quotations.status, nilai 'Cancelled' ikut diizinkan
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
     WHERE conrelid = 'public.quotations'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%status%'
       AND pg_get_constraintdef(oid) NOT ILIKE '%Cancelled%'
  LOOP
    EXECUTE format('ALTER TABLE public.quotations DROP CONSTRAINT %I', v_con.conname);
    EXECUTE 'ALTER TABLE public.quotations ADD CONSTRAINT quotations_status_check CHECK (status IN (''Draft'', ''Sent'', ''Approved'', ''Processed'', ''Cancelled''))';
  END LOOP;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_quotations_status ON public.quotations(status);
