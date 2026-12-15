-- ============================================================================
-- REQ CLIENT GO-LIVE JANUARI — MODUL 2: SUBCODE PRODUK (CROSS-REFERENCE)
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent (tidak mengubah/menghapus data lama)
--   - Tidak mengubah signature RPC mana pun maupun fungsi log_document_change()
--   - Subcode unik per produk: UNIQUE(product_id, sub_code), sehingga subcode
--     yang sama BOLEH dimiliki produk lain, tetapi kembar pada produk yang sama
--     ditolak oleh database.
-- ============================================================================

-- 1) Tabel Master Subcode Produk (1 part_code punya banyak subcode)
CREATE TABLE IF NOT EXISTS public.product_subcodes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sub_code    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_product_subcodes_product_subcode UNIQUE (product_id, sub_code)
);

CREATE INDEX IF NOT EXISTS idx_product_subcodes_product_id
  ON public.product_subcodes (product_id);

CREATE INDEX IF NOT EXISTS idx_product_subcodes_sub_code
  ON public.product_subcodes (sub_code);

ALTER TABLE public.product_subcodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "product_subcodes_all_authenticated" ON public.product_subcodes;
CREATE POLICY "product_subcodes_all_authenticated" ON public.product_subcodes
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Audit trail mengikuti pola tabel master yang sudah ada
DROP TRIGGER IF EXISTS trg_audit_product_subcodes ON public.product_subcodes;
CREATE TRIGGER trg_audit_product_subcodes
  AFTER INSERT OR UPDATE OR DELETE ON public.product_subcodes
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();

-- 2) Kolom snapshot sub_code (nullable) di 4 tabel item transaksi
ALTER TABLE public.quotation_items
  ADD COLUMN IF NOT EXISTS sub_code text;

ALTER TABLE public.sales_order_items
  ADD COLUMN IF NOT EXISTS sub_code text;

ALTER TABLE public.delivery_order_items
  ADD COLUMN IF NOT EXISTS sub_code text;

ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS sub_code text;

-- 3) Pewarisan otomatis snapshot sub_code dari sales_order_items ke
--    delivery_order_items dan invoice_items saat INSERT (tanpa ubah RPC).
CREATE OR REPLACE FUNCTION public.inherit_subcode_from_so_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.sub_code IS NULL AND NEW.so_item_id IS NOT NULL THEN
    SELECT soi.sub_code
      INTO NEW.sub_code
      FROM public.sales_order_items soi
     WHERE soi.id = NEW.so_item_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inherit_subcode_do_items ON public.delivery_order_items;
CREATE TRIGGER trg_inherit_subcode_do_items
  BEFORE INSERT ON public.delivery_order_items
  FOR EACH ROW EXECUTE FUNCTION public.inherit_subcode_from_so_item();

DROP TRIGGER IF EXISTS trg_inherit_subcode_invoice_items ON public.invoice_items;
CREATE TRIGGER trg_inherit_subcode_invoice_items
  BEFORE INSERT ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.inherit_subcode_from_so_item();
