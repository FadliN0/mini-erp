# PRD IMPLEMENTASI — Integritas Dokumen Mini-ERP (untuk Agent Code Editor)

| | |
|---|---|
| Sistem | Mini-ERP / `cv-hjp-dms` — Next.js 15 (App Router) + Supabase, CV Harmonisindo Jaya Part |
| Dokumen induk | `PRD.md` (PRD produk v0.3 — aturan bisnis R1–R12, §12 tanda tangan, §13 vendor). Dokumen ini adalah turunan implementasinya: apa yang dikerjakan, file apa, urutan apa, dan kapan harus berhenti. |
| Tanggal | 3 Desember 2026 |
| Pembaca utama | Agent code editor (mis. Antigravity) yang bekerja langsung di repo ini |
| Pemilik / reviewer | Fadli — mengeksekusi semua perubahan database sendiri dan me-review diff + hasil build sebelum merge/deploy |

---

## 0. Cara Memakai Dokumen Ini (WAJIB DIBACA AGENT)

1. Kerjakan **berurutan**: Langkah 0 → Fase 6 → Fase 7 → Fase 8. Jangan melompat.
2. Di akhir tiap fase ada **Gerbang Verifikasi**. Semua butir gerbang harus lulus. Jika satu butir gagal: **BERHENTI**, jangan lanjut ke fase berikutnya, dan laporkan kegagalannya persis seperti format di §9.
3. **Agent TIDAK PERNAH mengubah database live.** Semua perubahan skema ditulis sebagai file SQL di `supabase/migrations-manual/` (buat foldernya bila belum ada) dan dilaporkan ke pemilik; pemilik yang menjalankannya di Supabase SQL Editor. Code yang bergantung pada kolom/tabel baru boleh ditulis, tetapi fase dinyatakan selesai hanya setelah pemilik mengonfirmasi SQL-nya sudah jalan.
4. Jangan mengubah perilaku di luar daftar tugas fase yang sedang dikerjakan. Jika menemukan bug lain: catat di laporan, jangan perbaiki diam-diam.
5. Semua teks UI baru memakai **Bahasa Indonesia**, mengikuti gaya halaman yang sudah ada.
6. Setelah tiap fase: jalankan `npx tsc --noEmit` dan `npx eslint <folder yang disentuh>`; keduanya harus 0 error.

## 1. Fakta Baseline Repo (hasil audit — jangan diasumsikan ulang)

- Types database ditulis manual di `lib/database.types.ts` (bukan hasil generate). Setiap kolom/tabel baru **wajib** ditambahkan ke file ini dengan pola yang sama (Row wajib, Insert/Update opsional `?`).
- Client Supabase: browser `lib/supabase/client.ts` (`createClient`), server memakai pola yang sama seperti halaman-halaman `page.tsx` yang ada. Admin client: `createAdminClient` dari `lib/supabaseAdmin.ts` (hanya untuk operasi auth admin).
- Guard role ada di `lib/auth-guards.ts`: `requireUser()`, `requireRole(...)`, `requireAdmin()`, `requireAtasan()`. Server action operasional memakai `requireAdmin()`; kelola user memakai `requireAtasan()`.
- Menu sidebar didefinisikan sebagai array di `app/dashboard/layout.tsx`, tiap item punya `allowedRoles: string[]`. Menu operasional umumnya `['admin']` atau `['admin', 'atasan']`; "Manajemen Akun" khusus `['atasan']`.
- Dokumen dibuat lewat RPC Supabase, BUKAN insert langsung dari aplikasi: Quotation → `create_quotation_transaction`, DO → `create_do_transaction`, SO → `generate_sales_order`. **Signature (parameter + return) ketiga RPC ini TIDAK BOLEH berubah.**
- Alur status Quotation: `Draft → Sent → Approved → Processed`. Tombol print di detail Quotation otomatis mengubah `Draft → Sent` setelah `window.print()`. Edit Quotation mengembalikan status ke `Draft` dan menulis ulang seluruh item.
- Delivery Order TIDAK punya fitur edit (hanya print). Jangan menambahkannya.
- Belum ada pemakaian Supabase Storage di mana pun di aplikasi ini (Fase 6 adalah yang pertama).
- Pola halaman yang ditiru: daftar + form meniru modul `app/dashboard/products/` (page.tsx + Client component + actions.ts); form akun meniru `app/dashboard/users/`.

## 2. Status Saat Ini — SUDAH SELESAI, JANGAN DIKERJAKAN ULANG

Perubahan database berikut SUDAH berjalan di production (jangan dibuat ulang, jangan diutak-atik):

- Kolom `created_by text` di `quotations` & `delivery_orders`, diisi RPC dari nama profil pembuat (snapshot teks); backfill dokumen lama = "Fatin"; trigger `protect_created_by` menjaga kolom ini dari perubahan.
- Audit trail: tabel `document_audit_log` + fungsi `log_document_change()` (membaca field lewat `to_jsonb` — JANGAN diganti ke akses `NEW.<kolom>` langsung di dalam CASE, itu bug yang sudah pernah terjadi) + trigger di 7 tabel (quotations, quotation_items, sales_orders, sales_order_items, delivery_orders, delivery_order_items, products); kolom `updated_by`/`updated_at` di quotations & delivery_orders.
- Snapshot produk: kolom `part_code, part_name, unit, remark` (nullable) di `quotation_items` & `sales_order_items`; trigger `trg_snapshot_quotation` (masuk `Sent` = salin dari `products`, balik `Draft` = kosongkan); RPC `generate_sales_order` menyalin snapshot dari item Quotation; backfill selesai (item SO: 566 baris, 0 belum snapshot).

Code untuk created_by + snapshot SUDAH jadi dalam bentuk patch terverifikasi (tsc 0, ESLint 0) — dikerjakan di Langkah 0, bukan ditulis ulang.

## 3. Aturan Global & Larangan (berlaku semua fase)

1. **Jangan ubah** teks "Diketahui oleh: Hana Khamila" di DeliveryOrderPrintSheet dan nama "Hana Khamila" di InvoicePrintSheets — di luar cakupan proyek ini.
2. Pola baca snapshot TIDAK BOLEH dibalik: selalu `snapshot || live`, tidak pernah sebaliknya.
3. Jangan mengubah signature RPC mana pun, dan jangan menambah insert langsung ke `quotations`/`delivery_orders` dari aplikasi.
4. Jangan menghapus/mengganti nama kolom, tabel, atau trigger yang tercantum di §2.
5. Jangan menjalankan perintah yang mengubah database (tidak ada kredensial DB untuk agent; lihat §0.3).
6. Jangan membuat gambar stempel atau tanda tangan apa pun. Aset stempel disediakan pemilik sebagai file `public/stempel.png`.
7. Fallback nama pembuat di lembar cetak tetap `"Fatin"` bila `created_by` kosong (menjaga arsip lama) — sudah ada di patch Langkah 0, jangan diubah.
8. Setiap perubahan pada `lib/database.types.ts` harus persis mencerminkan SQL fase terkait (nama kolom, tipe, nullability).

---

## 4. Langkah 0 — Pasang Patch Code yang Sudah Jadi

**Tugas:** Terapkan file patch `04_patch_code_created_by_dan_snapshot.patch` (disediakan pemilik bersama dokumen ini) dengan `git apply`. Patch berisi 12 file: types `created_by` + kolom snapshot, empat PrintSheet membaca snapshot-dulu-fallback-live, "Quote by"/"Dibuat oleh" memakai `created_by`, form buat akun dengan field Nama Lengkap wajib, daftar user menampilkan `full_name`.

**DILARANG** menerapkan patch lama `02_patch_code_created_by.patch` — patch gabungan ini menggantikannya.

**Gerbang Verifikasi Langkah 0:**
- `git apply --check` bersih sebelum apply.
- `npx tsc --noEmit` = 0 error; `npx eslint` pada folder yang berubah = 0 error; `npm run build` sukses.
- Laporkan daftar file yang berubah (harus 12 file, sama seperti stat patch).

---

## 5. Fase 6 — Tanda Tangan Pengguna & Stempel di Quotation

### 5.1 Keputusan yang sudah dikunci (jangan ditanyakan ulang)

- Tanda tangan (ttd) di-upload **oleh user sendiri** lewat halaman "Profil Saya" (bukan oleh atasan).
- Stempel perusahaan **selalu tampil** di blok tanda tangan Quotation; file-nya `public/stempel.png` disediakan pemilik (agent hanya mereferensikannya).
- Cakupan v1 **hanya Quotation**. Komponen/pendekatan dibuat agar kelak bisa dipakai ulang di DO, tapi JANGAN pasang di DO/Invoice sekarang.
- Bila user belum punya ttd: blok tanda tangan tampil seperti sekarang (nama saja).
- Ttd yang tampil di dokumen adalah **versi saat Quotation menjadi Sent** (di-snapshot), bukan file ttd terbaru user. Mengganti ttd tidak mengubah dokumen lama.

### 5.2 SQL Fase 6 (agent menulis file ini; pemilik yang menjalankan)

File: `supabase/migrations-manual/06_fase6_tanda_tangan.sql`

```sql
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
```

Catatan desain yang harus dipahami agent: nama file ttd **berversi** (`<uid>/<timestamp>.png`), bukan satu file ditimpa — karena `quotations.signature_path` menyimpan path versi saat Sent; menimpa file yang sama akan mengubah dokumen lama. Backfill `created_by_id` untuk dokumen lama TIDAK dilakukan (dokumen lama memang tidak menampilkan ttd).

### 5.3 Tugas Code Fase 6

1. **`lib/database.types.ts`**: tambah `signature_path: string | null` ke Row/Insert/Update `profiles`; tambah `created_by_id: string | null` dan `signature_path: string | null` ke Row/Insert/Update `quotations`.
2. **Menu "Profil Saya"** di `app/dashboard/layout.tsx`: item baru href `/dashboard/profile`, `allowedRoles: ['admin', 'atasan']` (semua role yang bisa login), ikon user.
3. **Halaman Profil Saya** — file baru:
   - `app/dashboard/profile/page.tsx` (server): ambil user login + profilnya (`full_name`, `username`, `role`, `signature_path`); bila `signature_path` ada, buat signed URL (`supabase.storage.from('signatures').createSignedUrl(path, 3600)`) untuk preview.
   - `app/dashboard/profile/ProfileClient.tsx` (client): tampilkan nama/username/role (read-only), preview ttd saat ini, input file (accept `image/png,image/jpeg`), tombol "Upload Tanda Tangan" dan "Hapus Tanda Tangan".
   - `app/dashboard/profile/actions.ts` (server actions, pola meniru `users/tambah/actions.ts`, guard `requireUser()`):
     - Path file dibuat di client atau action dengan pola `<user.id>/<Date.now()>.png`; upload dilakukan dari client memakai browser client (`supabase.storage.from('signatures').upload(path, file)`), lalu panggil action `saveSignaturePath(path)` yang meng-update `profiles.signature_path` milik user itu sendiri (update `.eq('id', user.id)`).
     - `deleteSignature()`: set `profiles.signature_path = NULL` dan hapus file lama dari storage (best-effort; kegagalan hapus file tidak menggagalkan aksi).
     - Validasi: tipe file hanya PNG/JPG, ukuran maks 500 KB; pesan error Bahasa Indonesia.
4. **QuotationPrintSheet** (`app/dashboard/quotations/[id]/QuotationPrintSheet.tsx`): ubah blok "Quote by," yang sekarang (teks + `<div style={{ height: 55 }} />` + nama) menjadi:
   - Teks "Quote by," tetap.
   - Area tanda tangan setinggi 55px itu sekarang berisi: gambar ttd (`signatureUrl`, bila ada) dengan `height: 50, objectFit: 'contain'`, dan gambar stempel `<img src="/stempel.png">` diposisikan di sisi kanan area tanda tangan (lebar ±90px, `position: 'absolute'` relatif terhadap wrapper blok tanda tangan; wrapper diberi `position: 'relative'`).
   - Nama pembuat di bawahnya TIDAK berubah (tetap dari patch Langkah 0: `created_by || "Fatin"`).
   - Bila `signatureUrl` null: tampilkan persis seperti sekarang (ruang kosong 55px + nama).
5. **Alur data ttd ke cetakan**: di `app/dashboard/quotations/[id]/page.tsx`, setelah mengambil quotation, bila `quotation.signature_path` terisi buat signed URL (kadaluwarsa 3600 detik) dan teruskan sebagai prop `signatureUrl` lewat `QuotationDetailClient` ke `QuotationPrintSheet`. Tambahkan prop opsional `signatureUrl?: string | null` di kedua component tersebut. Signed URL dibuat di server page — JANGAN buat di client component.

### 5.4 Gerbang Verifikasi Fase 6

- SQL §5.2 sudah dikonfirmasi jalan oleh pemilik (agent menunggu konfirmasi ini sebelum menyatakan fase selesai).
- `tsc` 0 error, ESLint folder terkait 0 error, `npm run build` sukses.
- Skenario uji manual (laporkan hasilnya satu per satu):
  1. Login sebagai user A → Profil Saya → upload ttd → preview tampil.
  2. Buat Quotation baru sebagai A → print → status Sent → blok Quote by menampilkan ttd A + stempel + nama A.
  3. Ganti ttd A dengan gambar lain → cetak ulang Quotation di butir 2: ttd yang tampil HARUS tetap versi lama; buat Quotation baru → yang tampil versi baru.
  4. User B (belum upload ttd) membuat Quotation → cetakannya nama saja, tanpa gambar rusak.
  5. Edit Quotation butir 2 (kembali Draft) lalu print ulang → ttd mengikuti file ttd A terkini.

---

## 6. Fase 7 — Modul Vendor & Transaksi Pembelian (TERAKHIR)

### 6.1 Keputusan yang sudah dikunci

- Modul ini mencatat **transaksi pembelian beneran** (bukan sekadar log harga): master vendor + header pembelian + item pembelian.
- **Riwayat harga beli per produk adalah turunan** dari `purchase_items` (query terakhir per produk) — JANGAN buat tabel harga terpisah.
- v1 TANPA: stok/inventory, workflow PO, status pembayaran, cetakan pembelian.
- Menu "Vendor" dan "Pembelian" untuk role `admin` (ikuti pola menu operasional lain).
- `recorded_by` pada pembelian = snapshot teks nama profil pencatat (pola sama seperti `created_by` dokumen).

### 6.2 SQL Fase 7 (agent menulis file ini; pemilik yang menjalankan)

File: `supabase/migrations-manual/07_fase7_vendor.sql`

```sql
-- FASE 7 — VENDOR & PEMBELIAN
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
  qty         numeric NOT NULL,
  unit_price  numeric NOT NULL,
  total_price numeric NOT NULL
);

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
```

### 6.3 Tugas Code Fase 7

1. **`lib/database.types.ts`**: tambah tiga tabel baru (`vendors`, `purchases`, `purchase_items`) dengan Row/Insert/Update + Relationships mengikuti pola tabel lain persis.
2. **Menu** di `app/dashboard/layout.tsx`: "Vendor" → `/dashboard/vendors`, "Pembelian" → `/dashboard/purchases`, keduanya `allowedRoles: ['admin']`.
3. **Modul Vendor** (pola meniru `app/dashboard/products/`):
   - `app/dashboard/vendors/page.tsx` + `VendorClient.tsx`: daftar vendor (nama, kontak, telepon) + pencarian sederhana.
   - `app/dashboard/vendors/tambah/page.tsx` dan `app/dashboard/vendors/[id]/edit/page.tsx` (atau pola edit yang dipakai products — ikuti pola repo): form nama (wajib), contact person, telepon, email, alamat, NPWP, payment terms (teks bebas, mis. "Net 30"), catatan, dan status aktif (`is_active`, checkbox — nonaktifkan vendor lewat ini, JANGAN hapus vendor yang sudah punya riwayat pembelian). Dropdown vendor di form pembelian hanya menampilkan vendor aktif.
   - `app/dashboard/vendors/actions.ts`: server actions CRUD dengan guard `requireAdmin()`.
   - `app/dashboard/vendors/[id]/page.tsx`: detail vendor + riwayat pembeliannya (tanggal, no invoice vendor, grand total) dari `purchases` where `vendor_id = id`, terbaru dulu.
4. **Modul Pembelian**:
   - `app/dashboard/purchases/page.tsx` + client: daftar pembelian (tanggal, vendor, no invoice, grand total, dicatat oleh), terbaru dulu.
   - `app/dashboard/purchases/tambah/page.tsx` + client form: pilih vendor (dropdown dari `vendors`), tanggal (default hari ini), no invoice vendor (opsional), daftar item dinamis (tambah/hapus baris): pilih produk (dropdown/search dari `products`), qty, harga beli satuan; subtotal per baris dan grand total dihitung otomatis di client dan ditampilkan.
   - `app/dashboard/purchases/actions.ts`: `createPurchase(...)` dengan guard `requireAdmin()` — satu server action yang: mengambil nama profil user login untuk `recorded_by` (pola: `COALESCE(full_name, username)`), insert header `purchases` dengan `grand_total` = jumlah `total_price` item (hitung ulang di server dari item yang dikirim, JANGAN percaya total dari client), lalu insert semua `purchase_items`. Bila insert item gagal, hapus header yang baru dibuat (kompensasi manual) dan kembalikan error.
   - `app/dashboard/purchases/[id]/page.tsx`: detail pembelian read-only (header + tabel item + grand total). Tanpa tombol edit/hapus di v1.
5. **Harga beli terakhir di daftar produk** (turunan, read-only): di `app/dashboard/products/page.tsx`/client-nya, tambahkan kolom "Harga Beli Terakhir" yang mengambil, per produk, `unit_price` dari `purchase_items` dengan `purchases.purchase_date` paling baru (query terpisah lalu gabungkan di server page berdasarkan `product_id`; tampilkan "—" bila belum pernah dibeli). JANGAN mengubah form/tambah/edit produk.

### 6.4 Gerbang Verifikasi Fase 7

- SQL §6.2 sudah dikonfirmasi jalan oleh pemilik.
- `tsc` 0 error, ESLint 0 error, `npm run build` sukses.
- Skenario uji manual:
  1. Tambah vendor baru → muncul di daftar dan di dropdown form pembelian.
  2. Buat pembelian 2 item → grand total = jumlah subtotal; detail pembelian cocok; `recorded_by` = nama user login.
  3. Kolom "Harga Beli Terakhir" di daftar produk menampilkan harga dari pembelian butir 2; buat pembelian kedua untuk produk yang sama dengan harga berbeda → kolom menampilkan harga terbaru.
  4. Cek `document_audit_log`: ada baris INSERT untuk vendors/purchases/purchase_items dari aksi butir 1–2 dengan `changed_by` = nama user.
  5. Login sebagai `atasan`: menu Vendor & Pembelian TIDAK tampil.

---

## 7. Fase 8 — Uji End-to-End Gabungan (gerbang akhir proyek)

Jalankan semua skenario berikut di aplikasi hasil build terakhir dan laporkan hasil per nomor (lulus/gagal + bukti singkat):

1. QO dibuat user A → "Quote by" = nama A. DO dari rantai yang sama → "Dibuat oleh" = nama A; "Diketahui oleh" tetap Hana Khamila.
2. QO Draft: ubah remark produk di master → preview cetak QO berubah mengikuti master (live).
3. Print QO (→ Sent) → ubah remark produk lagi → cetak ulang QO, SO, DO, Invoice dari rantai itu: remark HARUS tetap versi saat Sent di keempatnya.
4. Edit QO Sent (→ Draft) → remark di cetakan kembali live; print ulang → membeku pada nilai terbaru.
5. Approve QO → generate SO → item SO identik dengan item QO yang diterima customer (part_code/part_name/unit/remark sama).
6. User B mengedit Quotation user A → `document_audit_log` mencatat B sebagai `changed_by` dengan old/new data; kolom `updated_by` di QO = nama B; `created_by` tetap nama A.
7. Ubah remark produk di master → audit log mencatat perubahan di tabel `products` beserta nilai lama/baru.
8. Ttd: skenario §5.4 butir 2–4 terulang lulus di build akhir.
9. Vendor: skenario §6.4 butir 2–3 terulang lulus di build akhir.
10. Login `atasan`: menu Manajemen Akun tampil; buat akun baru dengan Nama Lengkap → akun itu login → membuat QO → "Quote by" = Nama Lengkap yang diisi (bukan username).

## 8. Definisi Selesai Proyek

- Langkah 0 + Fase 6 + Fase 7 selesai dengan semua gerbang lulus.
- Fase 8: 10/10 skenario lulus.
- Semua SQL manual yang ditulis agent sudah dijalankan pemilik dan tersimpan di `supabase/migrations-manual/`.

## 9. Format Laporan Agent per Fase

```
FASE: <nama fase>
STATUS: SELESAI / BERHENTI-DI-GERBANG
FILE BERUBAH: <daftar path>
FILE SQL DITULIS: <path atau ->
TSC: 0 error / <jumlah> error
ESLINT: 0 error / <jumlah> error
BUILD: sukses / gagal
SKENARIO UJI: <nomor: lulus/gagal + catatan>
CATATAN: <bug/temuan di luar cakupan, bila ada>
```
