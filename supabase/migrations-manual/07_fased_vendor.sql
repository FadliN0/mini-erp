-- FASE D — VENDOR & PEMBELIAN (CATAT SAJA, TERHUBUNG OPSIONAL KE SALES ORDER)
CREATE TABLE IF NOT EXISTS public.vendors (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL UNIQUE,
  contact_person text,
  phone          text,
  email          text,
  address        text,
  npwp           text,
  payment_terms  text,
  notes          text,
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchases (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id         uuid NOT NULL REFERENCES public.vendors(id),
  so_id             uuid REFERENCES public.sales_orders(id) ON DELETE SET NULL,
  purchase_date     date NOT NULL,
  vendor_invoice_no text,
  grand_total       numeric NOT NULL DEFAULT 0,
  notes             text,
  recorded_by       text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id  uuid NOT NULL REFERENCES public.products(id),
  so_item_id  uuid REFERENCES public.sales_order_items(id) ON DELETE SET NULL,
  qty         numeric NOT NULL,
  unit_price  numeric NOT NULL,
  total_price numeric NOT NULL
);

-- Idempotent safeguard bila tabel sudah terbuat sebelumnya tanpa kolom relasi SO
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS so_id uuid REFERENCES public.sales_orders(id) ON DELETE SET NULL;

ALTER TABLE public.purchase_items
  ADD COLUMN IF NOT EXISTS so_item_id uuid REFERENCES public.sales_order_items(id) ON DELETE SET NULL;

-- Index untuk query detail SO, riwayat vendor, dan harga beli terakhir per produk
CREATE INDEX IF NOT EXISTS idx_purchases_vendor_id ON public.purchases(vendor_id);
CREATE INDEX IF NOT EXISTS idx_purchases_so_id ON public.purchases(so_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON public.purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_product_id ON public.purchase_items(product_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_so_item_id ON public.purchase_items(so_item_id);

ALTER TABLE public.vendors        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;

-- Akses aplikasi: user terautentikasi (gerbang role diatur di UI/server action)
DROP POLICY IF EXISTS "vendors_all_authenticated" ON public.vendors;
CREATE POLICY "vendors_all_authenticated" ON public.vendors
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "purchases_all_authenticated" ON public.purchases;
CREATE POLICY "purchases_all_authenticated" ON public.purchases
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "purchase_items_all_authenticated" ON public.purchase_items;
CREATE POLICY "purchase_items_all_authenticated" ON public.purchase_items
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Audit trail untuk tabel baru. Fungsi log_document_change() ditulis
-- ulang dari versi live saat ini (akses field lewat to_jsonb) dengan
-- SATU tambahan: pemetaan purchase_items -> purchase_id.
CREATE OR REPLACE FUNCTION public.log_document_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text;
  v_new  jsonb;
  v_old  jsonb;
  v_doc  uuid;
  v_rec  uuid;
BEGIN
  SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(username), ''))
    INTO v_name FROM public.profiles WHERE id = auth.uid();

  v_new := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_old := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;

  v_rec := COALESCE((v_new->>'id')::uuid, (v_old->>'id')::uuid);
  v_doc := CASE TG_TABLE_NAME
             WHEN 'quotation_items'      THEN COALESCE((v_new->>'quotation_id')::uuid, (v_old->>'quotation_id')::uuid)
             WHEN 'sales_order_items'    THEN COALESCE((v_new->>'so_id')::uuid,        (v_old->>'so_id')::uuid)
             WHEN 'delivery_order_items' THEN COALESCE((v_new->>'do_id')::uuid,        (v_old->>'do_id')::uuid)
             WHEN 'purchase_items'       THEN COALESCE((v_new->>'purchase_id')::uuid,  (v_old->>'purchase_id')::uuid)
             ELSE v_rec END;

  INSERT INTO public.document_audit_log
    (table_name, doc_id, record_id, action, changed_by, changed_by_id, old_data, new_data)
  VALUES
    (TG_TABLE_NAME, v_doc, v_rec, TG_OP,
     COALESCE(v_name, '(tanpa login)'), auth.uid(), v_old, v_new);

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_vendors ON public.vendors;
CREATE TRIGGER trg_audit_vendors AFTER INSERT OR UPDATE OR DELETE ON public.vendors
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();
DROP TRIGGER IF EXISTS trg_audit_purchases ON public.purchases;
CREATE TRIGGER trg_audit_purchases AFTER INSERT OR UPDATE OR DELETE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();
DROP TRIGGER IF EXISTS trg_audit_purchase_items ON public.purchase_items;
CREATE TRIGGER trg_audit_purchase_items AFTER INSERT OR UPDATE OR DELETE ON public.purchase_items
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();
