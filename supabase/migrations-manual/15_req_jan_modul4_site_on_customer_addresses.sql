-- ============================================================================
-- REQ CLIENT GO-LIVE JANUARI — MODUL 4 (REVISI): KODE SITE DI CUSTOMER_ADDRESSES
-- ============================================================================
-- Aman dijalankan pada sistem produksi yang sedang berjalan:
--   - 100% additive & idempotent untuk data alamat lama
--   - Tidak mengubah signature RPC existing maupun fungsi log_document_change()
--   - Menggabungkan kode site langsung ke tabel lama public.customer_addresses
--     sehingga alamat yang sudah ada tinggal diberi site_code, tanpa tabel baru.
--   - site_code TIDAK unique per alamat (NON-UNIQUE): 1 site dalam 1 PT boleh
--     memiliki beberapa kartu alamat bila PIC berbeda. Pengelompokan laporan
--     dilakukan per (customer_id, UPPER(BTRIM(site_code))).
--     Alamat Billing/HO atau alamat lama tanpa site_code tetap boleh NULL.
--   - Membersihkan tabel/kolom/trigger public.customer_sites dari migrasi 15_*.
-- ============================================================================

-- 1) Tambah kolom site_code, site_name, dan is_active pada tabel lama customer_addresses
ALTER TABLE public.customer_addresses
  ADD COLUMN IF NOT EXISTS site_code text,
  ADD COLUMN IF NOT EXISTS site_name text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 2) Pengaman: bila tabel customer_sites sempat berisi data uji dengan alamat
--    yang cocok dengan customer_addresses, salin kode & nama ke baris terkait.
DO $$
DECLARE
  rec record;
  v_target_id uuid;
BEGIN
  IF to_regclass('public.customer_sites') IS NOT NULL THEN
    FOR rec IN
      SELECT cs.customer_id,
             UPPER(BTRIM(cs.code)) AS code,
             NULLIF(BTRIM(cs.name), '') AS name,
             NULLIF(BTRIM(COALESCE(cs.address, '')), '') AS addr
        FROM public.customer_sites cs
       WHERE NULLIF(BTRIM(cs.code), '') IS NOT NULL
         AND NULLIF(BTRIM(COALESCE(cs.address, '')), '') IS NOT NULL
    LOOP
      IF NOT EXISTS (
        SELECT 1
          FROM public.customer_addresses x
         WHERE x.customer_id = rec.customer_id
           AND UPPER(BTRIM(x.site_code)) = rec.code
      ) THEN
        SELECT ca.id
          INTO v_target_id
          FROM public.customer_addresses ca
         WHERE ca.customer_id = rec.customer_id
           AND ca.site_code IS NULL
           AND LOWER(BTRIM(ca.complete_address)) = LOWER(rec.addr)
         ORDER BY ca.is_default DESC NULLS LAST, ca.created_at ASC NULLS LAST, ca.id ASC
         LIMIT 1;

        IF v_target_id IS NOT NULL THEN
          UPDATE public.customer_addresses
             SET site_code = rec.code,
                 site_name = COALESCE(site_name, rec.name)
           WHERE id = v_target_id;
        END IF;
      END IF;
    END LOOP;
  END IF;
END
$$;

-- 3) Index pencarian site_code per customer (NON-UNIQUE: 1 site boleh punya
--    beberapa kartu alamat bila PIC di site tersebut berbeda)
DROP INDEX IF EXISTS public.uq_customer_addresses_customer_site_code;

CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_site_code
  ON public.customer_addresses (customer_id, UPPER(BTRIM(site_code)))
  WHERE site_code IS NOT NULL AND BTRIM(site_code) <> '';

CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_active
  ON public.customer_addresses (customer_id, is_active);

-- 4) Audit trail untuk customer_addresses mengikuti fungsi audit yang ada
DROP TRIGGER IF EXISTS trg_audit_customer_addresses ON public.customer_addresses;
CREATE TRIGGER trg_audit_customer_addresses
  AFTER INSERT OR UPDATE OR DELETE ON public.customer_addresses
  FOR EACH ROW EXECUTE FUNCTION public.log_document_change();

-- 5) Bersihkan objek customer_sites dari migrasi 15_req_jan_modul4_customer_sites.sql
DROP TRIGGER IF EXISTS trg_inherit_site_sales_orders ON public.sales_orders;
DROP TRIGGER IF EXISTS trg_inherit_site_delivery_orders ON public.delivery_orders;
DROP TRIGGER IF EXISTS trg_inherit_site_invoices ON public.invoices;

DROP FUNCTION IF EXISTS public.inherit_site_from_quotation();
DROP FUNCTION IF EXISTS public.inherit_site_from_sales_order();

DROP INDEX IF EXISTS public.idx_quotations_site_id;
DROP INDEX IF EXISTS public.idx_sales_orders_site_id;
DROP INDEX IF EXISTS public.idx_delivery_orders_site_id;
DROP INDEX IF EXISTS public.idx_invoices_site_id;

ALTER TABLE public.quotations DROP COLUMN IF EXISTS site_id;
ALTER TABLE public.sales_orders DROP COLUMN IF EXISTS site_id;
ALTER TABLE public.delivery_orders DROP COLUMN IF EXISTS site_id;
ALTER TABLE public.invoices DROP COLUMN IF EXISTS site_id;

DROP TRIGGER IF EXISTS trg_audit_customer_sites ON public.customer_sites;
DROP TABLE IF EXISTS public.customer_sites;
