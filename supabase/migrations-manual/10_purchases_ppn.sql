-- TAMBAHAN FASE D — KOLOM PPN PADA PEMBELIAN (purchases)
-- Aman dijalankan pada sistem produksi yang sedang berjalan (idempotent, semua kolom punya DEFAULT 0).
-- Tidak mengubah data lama: backfill menyalin grand_total -> subtotal agar data lama tetap konsisten (PPN 0).

ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS subtotal   numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ppn_rate   numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ppn_amount numeric NOT NULL DEFAULT 0;

-- Backfill idempotent untuk transaksi pembelian lama yang sudah ada sebelum fitur PPN
UPDATE public.purchases
SET subtotal = grand_total
WHERE subtotal = 0
  AND ppn_amount = 0
  AND grand_total > 0;

-- Guard nilai wajar (idempotent)
ALTER TABLE public.purchases
  DROP CONSTRAINT IF EXISTS purchases_ppn_rate_check;
ALTER TABLE public.purchases
  ADD CONSTRAINT purchases_ppn_rate_check
  CHECK (ppn_rate >= 0 AND ppn_rate <= 100);

ALTER TABLE public.purchases
  DROP CONSTRAINT IF EXISTS purchases_ppn_amount_check;
ALTER TABLE public.purchases
  ADD CONSTRAINT purchases_ppn_amount_check
  CHECK (ppn_amount >= 0);
