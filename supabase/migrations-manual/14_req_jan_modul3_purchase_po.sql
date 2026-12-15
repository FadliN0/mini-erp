-- ============================================================================
-- REQ CLIENT GO-LIVE JANUARI — MODUL 3: PO DARI PEMBELIAN (PRINT PO)
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent (tidak mengubah/menghapus data pembelian lama)
--   - Tidak mengubah signature RPC existing maupun fungsi log_document_change()
--   - Pembelian baru otomatis mendapat po_number berformat PO-HJP-YYYYMM-NNN
--     saat INSERT dan tidak berubah sesudahnya.
--   - Pembelian lama tetap po_number = NULL sampai tombol Print PO diklik
--     pertama kali (mengisi sekali lewat ensure_purchase_po_number, lalu tetap).
-- ============================================================================

-- 1) Kolom po_number (nullable) + unique index parsial
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS po_number text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchases_po_number
  ON public.purchases (po_number)
  WHERE po_number IS NOT NULL;

COMMENT ON COLUMN public.purchases.po_number IS
  'Nomor Purchase Order (PO-HJP-YYYYMM-NNN) untuk cetak PO ke vendor. Terisi otomatis saat pembelian baru dibuat; untuk pembelian lama terisi sekali saat pertama kali cetak PO.';

-- 2) Fungsi generator nomor PO atomik per bulan (PO-HJP-YYYYMM-NNN)
CREATE OR REPLACE FUNCTION public.generate_purchase_po_number(
  p_date date DEFAULT CURRENT_DATE
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ym     text;
  v_prefix text;
  v_next   integer;
BEGIN
  v_ym := to_char(COALESCE(p_date, CURRENT_DATE), 'YYYYMM');
  v_prefix := 'PO-HJP-' || v_ym || '-';

  -- Kunci transaksi per bulan agar tidak bentrok saat input bersamaan
  PERFORM pg_advisory_xact_lock(hashtext('purchase_po_number_' || v_ym));

  SELECT COALESCE(
           MAX(
             (regexp_match(po_number, '^PO-HJP-[0-9]{6}-([0-9]+)$'))[1]::integer
           ),
           0
         ) + 1
    INTO v_next
    FROM public.purchases
   WHERE po_number LIKE v_prefix || '%';

  RETURN v_prefix || lpad(v_next::text, 3, '0');
END;
$$;

-- 3) Trigger BEFORE INSERT: isi po_number otomatis untuk pembelian baru
CREATE OR REPLACE FUNCTION public.trg_fn_purchases_set_po_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.po_number IS NULL OR TRIM(NEW.po_number) = '' THEN
    NEW.po_number := public.generate_purchase_po_number(
      COALESCE(NEW.purchase_date, CURRENT_DATE)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchases_set_po_number ON public.purchases;
CREATE TRIGGER trg_purchases_set_po_number
  BEFORE INSERT ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_purchases_set_po_number();

-- 4) Helper RPC idempotent untuk pembelian lama tanpa po_number:
--    mengisi nomor sekali saat pertama kali cetak PO, lalu tetap selamanya.
CREATE OR REPLACE FUNCTION public.ensure_purchase_po_number(
  p_purchase_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing text;
  v_pdate    date;
  v_new_po   text;
BEGIN
  SELECT po_number, purchase_date
    INTO v_existing, v_pdate
    FROM public.purchases
   WHERE id = p_purchase_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pembelian tidak ditemukan.';
  END IF;

  IF v_existing IS NOT NULL AND TRIM(v_existing) <> '' THEN
    RETURN v_existing;
  END IF;

  v_new_po := public.generate_purchase_po_number(
    COALESCE(v_pdate, CURRENT_DATE)
  );

  UPDATE public.purchases
     SET po_number = v_new_po
   WHERE id = p_purchase_id;

  RETURN v_new_po;
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_purchase_po_number(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_purchase_po_number(uuid) TO authenticated;
