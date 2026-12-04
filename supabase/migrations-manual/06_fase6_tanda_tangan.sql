-- FASE 6 — TANDA TANGAN & STEMPEL
-- 1) Kolom baru
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS signature_path text;
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS created_by_id uuid,
  ADD COLUMN IF NOT EXISTS signature_path text;

-- 2) created_by_id diisi otomatis saat Quotation dibuat (trigger,
--    agar RPC create_quotation_transaction TIDAK perlu diubah)
CREATE OR REPLACE FUNCTION public.fill_created_by_id()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.created_by_id IS NULL THEN
    NEW.created_by_id := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_fill_created_by_id ON public.quotations;
CREATE TRIGGER trg_fill_created_by_id
BEFORE INSERT ON public.quotations
FOR EACH ROW EXECUTE FUNCTION public.fill_created_by_id();

-- 3) Snapshot ttd mengikuti transisi status yang sama seperti
--    snapshot produk: masuk Sent = bekukan path ttd pembuat;
--    balik Draft = kosongkan.
CREATE OR REPLACE FUNCTION public.snapshot_quotation_signature()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'Sent' AND OLD.status IS DISTINCT FROM 'Sent' THEN
    SELECT signature_path INTO NEW.signature_path
      FROM public.profiles WHERE id = NEW.created_by_id;
  ELSIF NEW.status = 'Draft' AND OLD.status IS DISTINCT FROM 'Draft' THEN
    NEW.signature_path := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_snapshot_signature ON public.quotations;
CREATE TRIGGER trg_snapshot_signature
BEFORE UPDATE OF status ON public.quotations
FOR EACH ROW EXECUTE FUNCTION public.snapshot_quotation_signature();

-- 4) Bucket Storage privat untuk file ttd
INSERT INTO storage.buckets (id, name, public)
VALUES ('signatures', 'signatures', false)
ON CONFLICT (id) DO NOTHING;

-- Baca: semua user terautentikasi (perlu untuk mencetak QO orang lain)
DROP POLICY IF EXISTS "signatures_read_authenticated" ON storage.objects;
CREATE POLICY "signatures_read_authenticated" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'signatures');

-- Tulis/hapus: hanya file di folder milik sendiri (folder = auth.uid())
DROP POLICY IF EXISTS "signatures_write_own" ON storage.objects;
CREATE POLICY "signatures_write_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'signatures'
              AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "signatures_update_own" ON storage.objects;
CREATE POLICY "signatures_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'signatures'
         AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "signatures_delete_own" ON storage.objects;
CREATE POLICY "signatures_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'signatures'
         AND (storage.foldername(name))[1] = auth.uid()::text);
