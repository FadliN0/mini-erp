-- FASE C — FRANCO TERSTRUKTUR + PAYMENT TERM INVOICE
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS franco text;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS delivery_term    text,
  ADD COLUMN IF NOT EXISTS payment_category text,
  ADD COLUMN IF NOT EXISTS due_term_value   integer,
  ADD COLUMN IF NOT EXISTS due_term_unit    text;

-- Backfill franco QO lama: ambil baris "Franco ..." dari notes (best
-- effort; yang tidak ketemu tetap NULL dan diisi manual saat buat
-- invoice). Hanya mengisi yang masih NULL — aman dijalankan ulang.
UPDATE public.quotations
   SET franco = (regexp_match(notes, '(Franco[^\r\n]*)'))[1]
 WHERE franco IS NULL
   AND notes ILIKE '%franco%';
