-- ============================================================================
-- V2 FASE 4 — MASTER DATA NAIK KE STANDAR VENDOR
-- (Status Aktif Pelanggan & Produk, Logo Pelanggan, Log Aktivitas Pelanggan)
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent (tidak mengubah/menghapus kolom atau data lama)
--   - Tidak mengubah fungsi audit log_document_change() maupun RPC yang ada
--   - Kolom customers.tax_id (NPWP) sudah tersedia di skema, tidak perlu ditambah
-- ============================================================================

-- 1) Status aktif (nonaktifkan bukan hapus) + path logo untuk Pelanggan & Produk
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS logo_path text;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_customers_is_active
  ON public.customers (is_active);

CREATE INDEX IF NOT EXISTS idx_products_is_active
  ON public.products (is_active);

-- 2) Bucket Storage PUBLIK untuk logo perusahaan pelanggan
--    (Khusus UI internal; tidak pernah dipakai di print sheet)
INSERT INTO storage.buckets (id, name, public)
VALUES ('customer-logos', 'customer-logos', true)
ON CONFLICT (id) DO NOTHING;

-- Baca publik agar tile logo dapat dirender cepat di daftar/detail/monitoring
DROP POLICY IF EXISTS "customer_logos_public_read" ON storage.objects;
CREATE POLICY "customer_logos_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'customer-logos');

-- Tulis/ubah/hapus untuk user terautentikasi (penegakan role admin/superadmin dilakukan di Server Action)
DROP POLICY IF EXISTS "customer_logos_auth_insert" ON storage.objects;
CREATE POLICY "customer_logos_auth_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'customer-logos');

DROP POLICY IF EXISTS "customer_logos_auth_update" ON storage.objects;
CREATE POLICY "customer_logos_auth_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'customer-logos')
  WITH CHECK (bucket_id = 'customer-logos');

DROP POLICY IF EXISTS "customer_logos_auth_delete" ON storage.objects;
CREATE POLICY "customer_logos_auth_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'customer-logos');

-- 3) Tabel Log Aktivitas Pelanggan (CRM ringan untuk catatan follow-up / penagihan)
CREATE TABLE IF NOT EXISTS public.customer_activities (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  activity_date  date NOT NULL DEFAULT CURRENT_DATE,
  pic_contacted  text,
  notes          text NOT NULL,
  follow_up      text,
  created_by     text,
  created_by_id  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_activities_customer_date
  ON public.customer_activities (customer_id, activity_date DESC, created_at DESC);

ALTER TABLE public.customer_activities ENABLE ROW LEVEL SECURITY;

-- Akses aplikasi: user terautentikasi (gerbang role diatur di UI & Server Action)
DROP POLICY IF EXISTS "customer_activities_all_authenticated" ON public.customer_activities;
CREATE POLICY "customer_activities_all_authenticated" ON public.customer_activities
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Audit trail menggunakan fungsi log_document_change() yang sudah ada (tanpa mengubah fungsinya)
DROP TRIGGER IF EXISTS trg_audit_customer_activities ON public.customer_activities;
CREATE TRIGGER trg_audit_customer_activities
  AFTER INSERT OR UPDATE OR DELETE ON public.customer_activities
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();
