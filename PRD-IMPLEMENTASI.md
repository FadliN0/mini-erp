# PRD IMPLEMENTASI v2 — Integritas Dokumen Mini-ERP (untuk Agent Code Editor)

| | |
|---|---|
| Sistem | Mini-ERP / `cv-hjp-dms` — Next.js 15 (App Router) + Supabase, CV Harmonisindo Jaya Part |
| Dokumen induk | `PRD.md` (PRD produk v0.3). Dokumen ini adalah acuan implementasinya. |
| Versi | **v2 — 6 Desember 2026**, menggantikan v1 (diarsipkan sebagai `PRD-IMPLEMENTASI-v1-arsip.md`). Perubahan v2: urutan kerja disusun ulang berdasarkan prioritas pemilik/klien, ditambah fase perbaikan UI daftar user, dan sisa pekerjaan lama dipetakan ulang ke fase baru. |
| Pembaca utama | Agent code editor (mis. Antigravity) yang bekerja langsung di repo ini |
| Pemilik / reviewer | Fadli — mengeksekusi semua perubahan database sendiri dan me-review diff + hasil build sebelum merge/deploy |

**Urutan prioritas v2 (KERJAKAN BERURUTAN, jangan melompat):**
- **Fase A — Prioritas 1 (DEADLINE Senin 7 Des 2026):** SO tanpa nominal (form cek barang).
- **Fase A2 — Prioritas 1B (DEADLINE Senin 7 Des 2026, bersama Fase A):** Filter persisten di daftar QO, SO, DO, Invoice.
- **Fase B — Prioritas 2:** Perbaikan UI halaman daftar user (Manajemen Akun).
- **Fase C — Prioritas 3:** Invoice — franco terstruktur, payment term dua kategori, modal buat invoice.
- **Fase D — Prioritas 4:** Modul Vendor & transaksi pembelian.
- **Fase E — Penutup:** Penyelesaian sisa Fase 6 + uji end-to-end gabungan.

---

## 0. Cara Memakai Dokumen Ini (WAJIB DIBACA AGENT)

1. Kerjakan **berurutan** sesuai urutan prioritas di atas. Jangan melompat fase.
2. Di akhir tiap fase ada **Gerbang Verifikasi**. Semua butir gerbang harus lulus. Jika satu butir gagal: **BERHENTI**, jangan lanjut ke fase berikutnya, dan laporkan kegagalannya persis seperti format di §9.
3. **Agent TIDAK PERNAH mengubah database live.** Semua perubahan skema ditulis sebagai file SQL di `supabase/migrations-manual/` dan dilaporkan ke pemilik; pemilik yang menjalankannya di Supabase SQL Editor. Code yang bergantung pada kolom/tabel baru boleh ditulis, tetapi fase dinyatakan selesai hanya setelah pemilik mengonfirmasi SQL-nya sudah jalan.
4. Jangan mengubah perilaku di luar daftar tugas fase yang sedang dikerjakan. Jika menemukan bug lain: catat di laporan, jangan perbaiki diam-diam.
5. Semua teks UI baru memakai **Bahasa Indonesia**, mengikuti gaya halaman yang sudah ada.
6. Setelah tiap fase: jalankan `npx tsc --noEmit` dan `npx eslint <folder yang disentuh>`; keduanya harus 0 error. **Matikan `npm run dev` sebelum `npm run build`** (keduanya berbagi folder `.next`; menjalankannya bersamaan merusak cache dev — sudah pernah terjadi).

## 1. Fakta Baseline Repo (hasil audit — jangan diasumsikan ulang)

- Types database ditulis manual di `lib/database.types.ts` (bukan hasil generate). Setiap kolom/tabel baru **wajib** ditambahkan ke file ini dengan pola yang sama (Row wajib, Insert/Update opsional `?`).
- Client Supabase: browser `lib/supabase/client.ts` (`createClient`), server memakai pola yang sama seperti halaman-halaman `page.tsx` yang ada. Admin client: `createAdminClient` dari `lib/supabaseAdmin.ts` (hanya untuk operasi auth admin).
- Guard role ada di `lib/auth-guards.ts`: `requireUser()`, `requireRole(...)`, `requireAdmin()`, `requireAtasan()`. Server action operasional memakai `requireAdmin()`; kelola user memakai `requireAtasan()`.
- Menu sidebar didefinisikan sebagai array di `app/dashboard/layout.tsx`, tiap item punya `allowedRoles: string[]`. Menu operasional umumnya `['admin']` atau `['admin', 'atasan']`; "Manajemen Akun" khusus `['atasan']`.
- Dokumen dibuat lewat RPC Supabase, BUKAN insert langsung dari aplikasi: Quotation → `create_quotation_transaction`, DO → `create_do_transaction`, SO → `generate_sales_order`, Invoice → `generate_full_invoice_from_so`. **Signature (parameter + return) keempat RPC ini TIDAK BOLEH berubah.** Kolom tambahan pada dokumen diisi lewat UPDATE setelah RPC, mengikuti pola yang sudah dipakai.
- Alur status Quotation: `Draft → Sent → Approved → Processed`. Tombol print di detail Quotation otomatis mengubah `Draft → Sent` setelah `window.print()`. Edit Quotation mengembalikan status ke `Draft` dan menulis ulang seluruh item.
- Delivery Order TIDAK punya fitur edit (hanya print). Jangan menambahkannya.
- Pola halaman yang ditiru: daftar + form meniru modul `app/dashboard/products/`; form akun meniru `app/dashboard/users/`.

## 2. Status Saat Ini — SUDAH SELESAI, JANGAN DIKERJAKAN ULANG

Sudah berjalan di production (jangan dibuat ulang, jangan diutak-atik):

- **created_by** (DB + code): kolom `created_by` di quotations & delivery_orders diisi RPC dari nama profil pembuat; backfill "Fatin"; trigger `protect_created_by`.
- **Audit trail** (DB): tabel `document_audit_log` + fungsi `log_document_change()` (membaca field lewat `to_jsonb` — JANGAN diganti ke akses `NEW.<kolom>` langsung di dalam CASE) + trigger di 7 tabel; kolom `updated_by`/`updated_at` di quotations & delivery_orders.
- **Snapshot produk** (DB + code): kolom `part_code, part_name, unit, remark` di `quotation_items` & `sales_order_items`; trigger `trg_snapshot_quotation`; RPC `generate_sales_order` menyalin snapshot dari item Quotation; keempat PrintSheet membaca snapshot-dulu-fallback-live.
- **Fase 6 tanda tangan — DB selesai**: `profiles.signature_path`, `quotations.created_by_id` + `signature_path`, trigger pengisi/snapshot-nya, bucket privat `signatures` + 4 policy storage. Fungsi `set_my_signature(p_path)` SECURITY DEFINER juga sudah ada (lihat §3.9).
- **Fase 6 tanda tangan — code inti selesai**: halaman Profil Saya (upload ttd sendiri), blok ttd + stempel di QuotationPrintSheet; uji cetak ujung-ke-ujung sudah berhasil (ttd + stempel + nama pembuat tampil). Sisa penyelesaiannya ada di Fase E.

## 3. Aturan Global & Larangan (berlaku semua fase)

1. **Jangan ubah** teks "Diketahui oleh: Hana Khamila" di DeliveryOrderPrintSheet dan nama "Hana Khamila" di InvoicePrintSheets — di luar cakupan proyek ini.
2. Pola baca snapshot TIDAK BOLEH dibalik: selalu `snapshot || live`, tidak pernah sebaliknya.
3. Jangan mengubah signature RPC mana pun, dan jangan menambah insert langsung ke `quotations`/`delivery_orders`/`invoices` dari aplikasi.
4. Jangan menghapus/mengganti nama kolom, tabel, atau trigger yang tercantum di §2.
5. Jangan menjalankan perintah yang mengubah database (tidak ada kredensial DB untuk agent; lihat §0.3).
6. Jangan membuat gambar stempel atau tanda tangan apa pun. Aset stempel disediakan pemilik sebagai file `public/stempel.png`.
7. Fallback nama pembuat di lembar cetak tetap `"Fatin"` bila `created_by` kosong (menjaga arsip lama).
8. Setiap perubahan pada `lib/database.types.ts` harus persis mencerminkan SQL fase terkait (nama kolom, tipe, nullability).
9. Menyimpan tanda tangan user WAJIB lewat `supabase.rpc('set_my_signature', { p_path })` — tabel `profiles` by design hanya punya policy SELECT; update langsung pasti error "Cannot coerce the result to a single JSON object". Jangan menambah policy UPDATE pada profiles dan jangan memakai admin client untuk itu.

---

## 4. Fase A — Prioritas 1: SO Tanpa Nominal / Form Cek Barang (DEADLINE Senin 7 Des 2026)

**Keputusan klien (dikunci 6 Des 2026):** SO tidak lagi dibutuhkan sebagai dokumen penjualan berharga. Cetakan SO dipakai sebagai referensi/form cek barang yang datang dari vendor; checker tidak membutuhkan (dan tidak boleh melihat) nominal harga. Data harga **tetap utuh di database** — hanya tidak ditampilkan di SO. Fase ini MURNI perubahan tampilan/code: **tidak ada SQL, tidak ada perubahan data.**

### 4.1 Tugas Code Fase A

1. **SalesOrderPrintSheet — jadi form cek barang**: HAPUS kolom Unit Price, kolom Total (IDR), baris GRAND TOTAL, dan semua tampilan nominal lain. Kolom akhir: No | Part Number | Description (part_name + remark/brand — keduanya sudah tersedia dari snapshot item SO, pertahankan) | Qty | Unit | **Qty Diterima** (kolom kosong lebar untuk tulisan tangan) | **Cek / Keterangan** (kolom kosong). Lebar tabel menyesuaikan.
2. **Halaman detail SO** (`SalesOrderDetailClient` dan komponen terkait): sembunyikan semua tampilan nominal (harga satuan, diskon, total per item, grand total) bila ada; qty dan detail barang tetap tampil.
3. **Yang TIDAK berubah**: daftar SO (list) bila menampilkan total — di luar cakupan, jangan disentuh kecuali menampilkan nominal di baris yang sama dengan detail; halaman Invoice, pembayaran, dan dokumen lain tidak berubah sama sekali. Data dan query tidak diubah — hanya rendering.

### 4.2 Gerbang Verifikasi Fase A

- `tsc` 0 error, ESLint 0 error, `npm run build` sukses (dev mati dulu).
- Skenario uji manual:
  1. Cetak SO yang ada: tidak ada harga/total sama sekali; part number, nama + brand, qty, unit tampil; ada kolom Qty Diterima dan Cek/Keterangan kosong.
  2. Halaman detail SO juga tanpa nominal.
  3. Cetakan QO, DO, Invoice dari rantai yang sama TIDAK berubah (Invoice tetap berharga lengkap).

---

---

## 4B. Fase A2 — Prioritas 1B: Filter Persisten di Daftar QO, SO, DO, Invoice (DEADLINE Senin 7 Des 2026)

**Permintaan pemilik (6 Des 2026):** filter di halaman daftar jangan hilang/ke-reset setelah user membuka halaman detail lalu kembali. Kondisi sekarang: semua filter/pencarian di daftar memakai state komponen (`useState`) sehingga selalu hilang saat pindah halaman.

### 4B.1 Mekanisme persistensi (berlaku seragam di 4 modul)

1. Filter disimpan di **URL search params** sebagai sumber kebenaran (mis. `/dashboard/sales-orders?kirim=belum&tagih=belum&customer=<id>`). Perubahan filter memakai `router.replace` tanpa scroll. Karena tersimpan di URL: tombol Back browser, refresh, dan membagikan tautan semuanya mempertahankan filter.
2. Cermin di **sessionStorage** per modul (key: `filters:quotations`, `filters:sales-orders`, `filters:delivery-orders`, `filters:invoices`): saat daftar dibuka tanpa params (mis. lewat menu sidebar), pulihkan filter terakhir dari sessionStorage. Ini yang menjamin filter "tidak hilang setelah keluar dari halaman detail" lewat jalur navigasi apa pun.
3. Sediakan tombol **Reset Filter** di tiap daftar yang membersihkan params + sessionStorage modul itu.
4. Pola pengambilan data TIDAK berubah (daftar tetap memfilter di client dari data yang sudah di-fetch page, seperti sekarang). Halaman detail TIDAK diubah.

### 4B.2 Filter per modul

1. **SO (`SalesOrderClient`)** — tiga filter:
   - **Status Pengiriman**: Semua | Belum Dikirim (belum ada DO sama sekali) | Dalam Pengiriman (sudah ada DO, SO belum Completed) | Selesai Dikirim (status Completed). SO Cancelled hanya tampil pada pilihan "Semua".
   - **Status Penagihan**: Semua | Belum Ditagih (belum ada invoice) | Sudah Ditagih (sudah ada invoice).
   - **Nama Perusahaan**: dropdown customer.
   Agar dua status itu bisa ditentukan di daftar, perluas select di `sales-orders/page.tsx` dengan relasi penanda `delivery_orders(id)` dan `invoices(id)` per SO (cukup keberadaannya, bukan datanya).
2. **DO (`DeliveryOrderClient`)**: filter Nama Perusahaan (customer penerima, lewat relasi SO → customer) + pertahankan pencarian yang sudah ada, keduanya persisten.
3. **Quotation (`QuotationClient`)**: filter Nama Perusahaan + pertahankan pencarian yang sudah ada, keduanya persisten.
4. **Invoice (`InvoiceClient`)**: filter Nama Perusahaan; filter status yang SUDAH ada (All/Paid/Overdue/dll) dan pencariannya sekalian dipindahkan ke mekanisme persisten yang sama.

### 4B.3 Gerbang Verifikasi Fase A2

- `tsc` 0 error, ESLint 0 error, `npm run build` sukses (dev mati dulu).
- Skenario uji manual:
  1. Di daftar SO pilih filter "Belum Ditagih" → buka detail salah satu SO → kembali (Back browser DAN lewat menu sidebar, dua-duanya dicoba) → filter masih "Belum Ditagih".
  2. Refresh halaman daftar yang terfilter → filter tidak berubah.
  3. Kombinasi filter SO: "Belum Dikirim" + satu nama perusahaan → hasil daftar hanya SO yang memenuhi keduanya.
  4. Ulangi pola buka-detail-lalu-kembali untuk filter nama perusahaan di daftar QO, DO, dan Invoice → filter tetap.
  5. Tombol Reset Filter → daftar kembali penuh dan URL bersih.

---

## 4D. Fase A4 — Guard Smart Paste Produk

**Latar permintaan klien (7 Des 2026):** master produk (`price` + `remark`/brand) merupakan harga patokan untuk *repeat order*. Sebelumnya fitur Smart Paste memakai `upsert` (`onConflict: 'part_code'`) sehingga produk yang sudah terdaftar tertimpa diam-diam saat user menempel daftar baru. Perilaku timpa otomatis tersebut dihapus: paste daftar baru tidak boleh lagi mengubah produk yang sudah terdaftar tanpa keputusan eksplisit user. Fitur ini murni perubahan code (tanpa perubahan database/SQL dan tanpa mengubah signature RPC maupun action buat/edit produk satuan).

### 4D.1 Alur Preview Tiga Kelompok & Aturan Keputusan

1. **Langkah Preview sebelum simpan** (di komponen `SmartPasteProduct`, modal besar): setelah data ditempel dan ter-parse, sistem mengecek seluruh `part_code` ke database dan mengelompokkannya ke tiga kelompok:
   - **Baru**: `part_code` belum ada di database.
   - **Sudah Sama**: `part_code` sudah terdaftar DAN `part_name`, `price`, `remark`, `unit` identik dengan database — otomatis dilewati, cukup ditampilkan jumlahnya di ringkasan (tidak masuk tabel review).
   - **Perlu Review**: `part_code` sudah terdaftar tetapi ada minimal satu nilai field yang berbeda.
2. **Tabel perbandingan tunggal "Perlu Review"** (satu tabel, bukan popup per item): menampilkan `part_code` beserta perbandingan **Nilai di DB vs Nilai Paste** untuk `part_name`, `price`, `remark`, dan `unit` dengan penanda visual pada field yang berbeda.
3. **Aturan default `Lewati`**: setiap baris pada kelompok "Perlu Review" memiliki pilihan **Lewati (DEFAULT)** atau **Perbarui**, dilengkapi saklar **"Perbarui Semua"** di header tabel review.
4. **Konfirmasi selektif & ringkasan hasil**: tombol **"Simpan Item Baru + Terapkan yang Dipilih"** memanggil server action baru berguard `requireAdmin()` yang melakukan `INSERT` **hanya** untuk item Baru dan `UPDATE` (berdasarkan `id` produk memakai nilai paste) **hanya** untuk item review yang dipilih **Perbarui**. Item yang dibiarkan **Lewati** maupun **Sudah Sama** tidak disentuh sama sekali. Setelah selesai, sistem menampilkan ringkasan: `n item baru tersimpan, m item diperbarui, k item dilewati`.
5. **Pembatalan & validasi duplikat paste**:
   - Tombol **Batal** di langkah preview membatalkan seluruh proses tanpa ada data yang tersimpan sebagian.
   - Bila dalam satu paste yang sama terdapat `part_code` ganda, preview menandainya sebagai error dan mengunci proses simpan sampai user memperbaiki teks paste-nya.

### 4D.2 Gerbang Verifikasi Fase A4

- Matikan `npm run dev` terlebih dahulu, lalu `npx tsc --noEmit` 0 error, ESLint 0 error, `npm run build` sukses.
- Skenario uji manual:
  - `(a)` Paste semua `part_code` baru → seluruhnya tersimpan ke master produk.
  - `(b)` Paste `part_code` lama dengan nilai identik → otomatis dilewati, master produk tidak berubah.
  - `(c)` Paste `part_code` lama dengan harga berbeda, biarkan pilihan **Lewati** → master produk tidak berubah.
  - `(d)` Paste `part_code` lama dengan nilai berbeda, pilih **Perbarui** → master produk berubah mengikuti nilai paste dan perubahan tercatat di `document_audit_log`.
  - `(e)` Saklar **Perbarui Semua** bekerja mengubah seluruh baris review menjadi Perbarui (dan kembali ke Lewati saat dimatikan).
  - `(f)` Klik **Batal** di langkah preview → seluruh proses batal, tidak ada data yang tersimpan.
  - `(g)` Terdapat `part_code` ganda dalam satu paste → tertandai error di preview dan tidak diproses diam-diam.

---

## 5. Fase B — Prioritas 2: Perbaikan UI Halaman Daftar User (Manajemen Akun)

**Permintaan atasan (disampaikan pemilik 6 Des 2026):** halaman daftar user (`/dashboard/users`) tampilannya tidak menyambung dengan UI halaman-halaman lain. Perbaiki tampilannya agar konsisten — **fungsi tidak berubah sama sekali.**

### 5.1 Tugas Code Fase B

1. Samakan pola visual halaman `/dashboard/users` (dan komponen `UserClient`-nya) dengan halaman daftar lain yang menjadi pola repo (terutama `products` dan daftar customer): struktur header + judul, posisi dan gaya tombol "Tambah", gaya tabel/kartu daftar, spasi, tipografi, gaya tombol aksi, dan tampilan responsifnya mengikuti pola yang sama.
2. **Yang TIDAK berubah**: guard `atasan` di page dan actions; kolom data yang ditampilkan (nama lengkap, username, role); alur tambah akun (`/dashboard/users/tambah`, termasuk field Nama Lengkap wajib); tidak ada field/fungsi baru; tidak ada perubahan server action kecuali yang murni diperlukan untuk markup baru (logika tetap).
3. Halaman tambah user diselaraskan seperlunya hanya bila tampilannya juga menyimpang dari pola form lain (mis. form produk) — sebatas gaya, bukan alur.

### 5.2 Gerbang Verifikasi Fase B

- `tsc` 0 error, ESLint 0 error, `npm run build` sukses.
- Skenario uji manual:
  1. Login sebagai **atasan** → menu Manajemen Akun tampil → daftar user tampil dengan UI yang konsisten dengan halaman daftar lain (pemilik membandingkan berdampingan dengan halaman produk).
  2. Buat akun baru dari halaman tambah: berhasil, akun tampil di daftar dengan nama lengkapnya.
  3. Login sebagai **admin**: menu Manajemen Akun tetap TIDAK tampil, dan akses langsung ke `/dashboard/users` tetap tertolak seperti sebelumnya.

---

## 6. Fase C — Prioritas 3: Invoice — Franco Terstruktur, Payment Term, Modal Buat Invoice

### 6.1 Keputusan yang sudah dikunci (klien via pemilik, 6 Des 2026)

1. **Franco terhubung langsung dari QO.** Quotation mendapat kolom `franco` tersendiri (keluar dari teks bebas `notes`). Saat membuat invoice, nilai franco QO menjadi nilai awal di modal pembuatan invoice dan **boleh diubah saat itu bila diperlukan**; nilai akhir yang dipilih tersimpan di invoice (snapshot saat invoice dibuat). Saklar franco manual di detail invoice dihapus.
2. **Payment term disederhanakan.** Pilihan jenis pembayaran HANYA dua kategori: `Bayar Sebelum Pengiriman` dan `Payment on Delivery (POD)`. Label konsep seperti CBD/CBS/CIA/COD/Net/EOM TIDAK dipakai sebagai jenis di sistem. Tanggal jatuh tempo dihitung dari **tanggal terbit invoice + term internal perusahaan** (durasi yang dipilih saat buat invoice, mis. 2 bulan).
3. **Pembuatan invoice memakai modal** di halaman detail SO (BUKAN halaman form terpisah seperti buat DO — isinya hanya field setingkat header). Modal menetapkan NILAI AWAL: kategori pembayaran, delivery term, term jatuh tempo, alamat billing, diskon awal. Halaman detail invoice tetap menjadi jalur KOREKSI setelah invoice terbit: pemilih alamat billing dan editor diskon di sana TIDAK dihapus (perubahan tercatat di audit log).
4. Di header cetakan invoice: sel "Payment Terms" yang sekarang statis `Cash` menjadi dinamis berisi kategori terpilih; di bawah baris Delivery Terms ditambah 2 baris: **Term Jatuh Tempo** (label durasi, mis. "2 Bulan") dan **Tanggal Jatuh Tempo**.

### 6.2 SQL Fase C (agent menulis file ini; pemilik yang menjalankan)

File: `supabase/migrations-manual/06c_fasec_invoice.sql`

```sql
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
```

Catatan: RPC `generate_full_invoice_from_so` TIDAK diubah — tanggal jatuh tempo hasil hitungan tetap diteruskan lewat parameter `p_due_date` yang sudah ada, dan kolom-kolom baru invoice diisi lewat UPDATE setelah RPC mengembalikan `invoice_id`. RPC `create_quotation_transaction` juga TIDAK diubah — kolom `franco` QO diisi lewat UPDATE header setelah RPC membuat quotation (pola yang sama seperti edit QO yang sudah ada).

### 6.3 Tugas Code Fase C

1. **Types** (`lib/database.types.ts`): `quotations.franco: string | null`; `invoices.delivery_term`, `invoices.payment_category`, `invoices.due_term_unit: string | null`; `invoices.due_term_value: number | null`.
2. **Form Quotation (buat + edit)**: tambah field "Franco" berupa input teks dengan saran (datalist: `Franco Site`, `Franco Jakarta`, `Franco GTS`) — teks bebas tetap boleh. Nilai awal edit = `quotations.franco`. Default teks `notes` di form buat QO berubah dari `"Ready Stock\nFranco Site"` menjadi `"Ready Stock"` saja. Simpan: buat QO tetap lewat RPC lalu UPDATE kolom `franco` pada baris hasilnya; edit QO menambahkan `franco` ke update header yang sudah ada.
3. **QuotationPrintSheet**: bagian NOTE menampilkan `notes` seperti sekarang, ditambah baris franco dari kolom `franco` bila terisi (agar hasil cetak setara dengan sebelumnya yang membaca dari notes). Jangan tampil dobel bila `notes` masih mengandung kata Franco pada dokumen lama yang franconya sudah ter-backfill.
4. **Modal buat invoice dari SO** (alur `createInvoiceFromSoAction` di detail SO): klik "Buat Invoice" TIDAK lagi langsung menerbitkan dan BUKAN halaman terpisah. Tampilkan modal (ikuti pola UI yang sudah ada di repo) berisi:
   - **Delivery Term (Franco)**: teks dengan datalist yang sama; nilai awal = `franco` dari Quotation sumber SO ini (SO → `quotation_id` → `quotations.franco`); boleh diubah user.
   - **Kategori Pembayaran**: pilihan persis dua: `Bayar Sebelum Pengiriman` / `Payment on Delivery (POD)`.
   - **Term Jatuh Tempo**: angka + satuan (`Hari` / `Bulan`).
   - **Alamat Billing**: dropdown alamat customer (sumber sama seperti pemilih alamat di detail invoice); nilai awal = `address_id` SO.
   - **Diskon Awal**: nominal diskon header invoice (boleh 0).
   - **Pratinjau Tanggal Jatuh Tempo**: dihitung dari tanggal hari ini (tanggal terbit) + term (Bulan = tambah bulan kalender; Hari = tambah hari), ditampilkan sebelum user menekan tombol terbitkan.
   Server action: hitung due date dari input (BUKAN lagi tetap +30 hari), panggil RPC `generate_full_invoice_from_so` dengan `p_due_date` hasil hitungan (signature RPC tidak berubah), lalu UPDATE baris invoice baru dari input form: `delivery_term`, `payment_category`, `due_term_value`, `due_term_unit`, `address_id`. Bila Diskon Awal > 0: set `discount_amount` dan hitung ulang `grand_total` di server (= jumlah `total_price` item − diskon, pola rumus yang sama seperti action update invoice yang sudah ada) — JANGAN memakai total hitungan client.
5. **InvoicePrintSheets** (kedua varian header di file ini): sel "Payment Terms" yang statis `Cash` menjadi `invoice.payment_category`; sel "Delivery Terms" menjadi `invoice.delivery_term`; tambah 2 baris di bawah Delivery Terms: `Term Jatuh Tempo` = label turunan dari `due_term_value` + `due_term_unit` (mis. "2 Bulan", "30 Hari") dan `Tanggal Jatuh Tempo` = `invoice.due_date` terformat. Fallback dokumen lama (kolom baru masih NULL): Payment Terms tampil `Cash`, Delivery Terms tampil `-`, kedua baris baru tampil `-`.
6. **InvoiceDetailClient**: HAPUS saklar dropdown franco manual ("SAKLAR FRANCO") — nilai franco sekarang berasal dari `invoice.delivery_term` tersimpan; prop `francoTerm` ke PrintSheets diisi dari kolom itu (bukan state yang bisa diubah). Selain saklar franco itu, JANGAN menghapus pemilih alamat billing dan editor diskon di halaman ini — keduanya tetap menjadi jalur koreksi setelah invoice terbit (modal buat invoice hanya menetapkan nilai awalnya).

### 6.4 Gerbang Verifikasi Fase C

- SQL §6.2 sudah dikonfirmasi jalan oleh pemilik.
- `tsc` 0 error, ESLint 0 error, `npm run build` sukses (dev mati dulu).
- Skenario uji manual:
  1. Buat QO dengan franco `Franco Site` → proses sampai SO → buat invoice: modal menampilkan franco awal `Franco Site`; ubah di modal menjadi `Franco Jakarta` → cetakan invoice: Delivery Terms = `Franco Jakarta`.
  2. QO tanpa franco → modal kosong → isi manual → tersimpan dan tampil di cetakan.
  3. Buat invoice dengan kategori `Payment on Delivery (POD)`, term 2 Bulan → pratinjau dan Tanggal Jatuh Tempo di cetakan = tanggal terbit + 2 bulan; header: Payment Terms = `Payment on Delivery (POD)`, Term Jatuh Tempo = `2 Bulan`.
  4. Buat invoice dari modal dengan alamat billing bukan default + diskon awal terisi → alamat dan `grand_total` invoice = subtotal item − diskon; setelah terbit, ubah diskon dan alamat billing dari halaman detail → tersimpan normal seperti sebelumnya.
  5. Invoice lama (dibuat sebelum fase ini): cetakannya tetap wajar — Payment Terms tampil `Cash`, Delivery Terms `-`, baris jatuh tempo `-`.

---

## 7. Fase D — Prioritas 4: Modul Vendor & Transaksi Pembelian

### 7.1 Keputusan yang sudah dikunci

- **Konsep CATAT SAJA (register pembelian yang sudah terjadi, bukti = invoice/nota vendor).** BUKAN Purchase Order: tidak ada nomor PO, tidak ada lembar cetak untuk vendor, tidak ada lifecycle/status PO, tidak ada stok/inventory, dan tidak ada status pembayaran pembelian di v1.
- **Terhubung ke Sales Order (trading tanpa gudang):** perusahaan tidak memiliki gudang — barang dibeli ke vendor saat ada pesanan (SO) dari customer. Oleh karena itu:
  - Tabel `purchases` memiliki kolom `so_id` (`uuid`, NULLABLE, FK ke `sales_orders(id)` `ON DELETE SET NULL`).
  - Tabel `purchase_items` memiliki kolom `so_item_id` (`uuid`, NULLABLE, FK ke `sales_order_items(id)` `ON DELETE SET NULL`).
  - Satu SO boleh memiliki banyak transaksi pembelian (mis. dibeli dari beberapa vendor berbeda). Pembelian tanpa SO tetap diperbolehkan (`so_id` kosong).
- **Riwayat harga beli per produk adalah turunan** dari `purchase_items` (query terakhir per produk) — JANGAN buat tabel harga terpisah.
- Menu "Vendor" dan "Pembelian" khusus role `admin` (ikuti pola menu operasional lain).
- `recorded_by` pada pembelian = snapshot teks nama profil pencatat (pola sama seperti `created_by` dokumen).
- Kolom master vendor mengikuti PRD produk §13.2 versi lengkap: `name` wajib + UNIQUE, `npwp` (nullable), `payment_terms`, `is_active` (vendor dinonaktifkan, bukan dihapus, agar riwayat pembelian utuh); `purchases` punya `notes`; `purchase_items.qty` numeric.

### 7.2 SQL Fase D (agent menulis file ini; pemilik yang menjalankan)

File: `supabase/migrations-manual/07_fased_vendor.sql`

```sql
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

ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS so_id uuid REFERENCES public.sales_orders(id) ON DELETE SET NULL;

ALTER TABLE public.purchase_items
  ADD COLUMN IF NOT EXISTS so_item_id uuid REFERENCES public.sales_order_items(id) ON DELETE SET NULL;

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
```

### 7.3 Tugas Code Fase D

1. **`lib/database.types.ts`**: tambah tiga tabel baru (`vendors`, `purchases` termasuk `so_id`, `purchase_items` termasuk `so_item_id`) dengan Row/Insert/Update + Relationships mengikuti pola tabel lain persis.
2. **Menu** di `app/dashboard/layout.tsx`: "Vendor" → `/dashboard/vendors`, "Pembelian" → `/dashboard/purchases`, keduanya `allowedRoles: ['admin']`.
3. **Modul Vendor** (pola meniru `app/dashboard/products/`):
   - `app/dashboard/vendors/page.tsx` + `VendorClient.tsx`: daftar vendor (nama, kontak, telepon) + pencarian sederhana.
   - `app/dashboard/vendors/tambah/page.tsx` dan `app/dashboard/vendors/[id]/edit/page.tsx`: form nama (wajib), contact person, telepon, email, alamat, NPWP, payment terms (teks bebas, mis. "Net 30"), catatan, dan status aktif (`is_active`, checkbox — nonaktifkan vendor lewat ini, JANGAN hapus vendor yang sudah punya riwayat pembelian). Dropdown vendor di form pembelian hanya menampilkan vendor aktif.
   - `app/dashboard/vendors/actions.ts`: server actions CRUD dengan guard `requireAdmin()`.
   - `app/dashboard/vendors/[id]/page.tsx`: detail vendor + riwayat pembeliannya (tanggal, no invoice vendor, grand total) dari `purchases` where `vendor_id = id`, terbaru dulu.
4. **Modul Pembelian** (konsep catat saja, dua pintu masuk dengan form yang sama):
   - `app/dashboard/purchases/page.tsx` + client: daftar pembelian menampilkan tanggal, vendor, nomor invoice vendor, **No. SO + nama customer** (bisa diklik ke detail SO; tampil `"-"` bila tanpa SO), grand total, dicatat oleh, terbaru dulu.
   - `app/dashboard/purchases/tambah/page.tsx` + client form — dapat dibuka dari **dua pintu** dengan form yang sama:
     - **(a) Dari menu Pembelian**: SO dipilih lewat dropdown pencarian (opsional — boleh dibiarkan kosong untuk pembelian tanpa SO).
     - **(b) Dari tombol `"+ Catat Pembelian"` di halaman detail SO**: SO terkunci ke SO tersebut dan daftar item + qty **terisi otomatis** dari item SO (termasuk `so_item_id` yang ikut tersimpan). User tinggal memilih vendor, menghapus baris yang bukan dibeli dari vendor tersebut, mengurangi qty bila perlu, dan mengisi harga beli satuan. Prefill tidak dikunci dan **tidak ada validasi pemblokir** bila total qty dibeli melebihi qty SO.
   - `app/dashboard/purchases/actions.ts`: `createPurchase(...)` dengan guard `requireAdmin()` — mengambil nama profil user login untuk `recorded_by` (`COALESCE(full_name, username)`), insert header `purchases` (termasuk `so_id` nullable) dengan `grand_total` = jumlah `total_price` item yang dihitung ulang di server, lalu insert semua `purchase_items` (termasuk `so_item_id` nullable). Bila insert item gagal, hapus header yang baru dibuat (kompensasi manual) dan kembalikan error.
   - `app/dashboard/purchases/[id]/page.tsx`: detail pembelian read-only (header termasuk tautan No. SO bila ada + tabel item + grand total). Tanpa tombol edit/hapus di v1.
5. **Halaman Detail SO (`app/dashboard/sales-orders/[id]/`)**:
   - Tambahkan tombol **`"+ Catat Pembelian"`** yang membuka form pembelian dengan prefill SO tersebut (`/dashboard/purchases/tambah?so_id=<id>`).
   - Tampilkan daftar ringkas **"Pembelian Terkait"** (tanggal, vendor, nomor invoice vendor, total) **HANYA di tampilan layar** — JANGAN masukkan ke cetakan SO (`SalesOrderPrintSheet` tetap form cek barang Fase A tanpa nominal).
6. **Harga beli terakhir di daftar produk** (turunan, read-only): di `app/dashboard/products/page.tsx`/client-nya, tambahkan kolom "Harga Beli Terakhir" yang mengambil, per produk, `unit_price` dari `purchase_items` dengan `purchases.purchase_date` paling baru (query terpisah lalu gabungkan di server page berdasarkan `product_id`; tampilkan "—" bila belum pernah dibeli). JANGAN mengubah form/tambah/edit produk.

### 7.4 Gerbang Verifikasi Fase D

- SQL §7.2 sudah dikonfirmasi jalan oleh pemilik.
- Matikan `npm run dev` dulu, lalu `npx tsc --noEmit` 0 error, ESLint 0 error, `npm run build` sukses.
- Skenario uji manual:
  - `(a)` Tambah vendor baru → muncul di daftar vendor dan di dropdown form pembelian.
  - `(b)` Catat pembelian dari detail SO dengan prefill, hapus satu baris dan kurangi satu qty → tersimpan, muncul di daftar **Pembelian Terkait** SO tersebut, dan daftar pembelian menampilkan No. SO + nama customer yang benar.
  - `(c)` Catat pembelian tanpa SO dari menu Pembelian → tersimpan dan kolom SO tampil `"-"`.
  - `(d)` Kolom "Harga Beli Terakhir" di daftar produk sesuai pembelian terakhir per produk (dan kosong/`—` bila belum pernah dibeli).
  - `(e)` Perubahan/penambahan data pembelian tercatat di `document_audit_log` dengan `changed_by` = nama user.
  - `(f)` Cetakan SO (`SalesOrderPrintSheet`) tidak berubah (tetap form cek barang tanpa nominal).
  - `(g)` Login sebagai `atasan`: menu Vendor & Pembelian TIDAK tampil.

- **Catatan tambahan PPN & Edit Pembelian (10 Des 2026 — `10_purchases_ppn.sql`):** Karena sebagian vendor menggunakan PPN (PKP), tabel `purchases` diperluas dengan kolom `subtotal` (`numeric NOT NULL DEFAULT 0`), `ppn_rate` (`numeric NOT NULL DEFAULT 0`, 0–100%), dan `ppn_amount` (`numeric NOT NULL DEFAULT 0`), sehingga `grand_total = subtotal + ppn_amount`. Transaksi pembelian lama otomatis di-backfill `subtotal = grand_total` dengan PPN `0`. Form pembelian menyediakan pilihan tarif PPN (default `0%` / `11%` / `12%` / custom), kolom PPN tampil di daftar maupun detail pembelian, dan halaman **Edit Pembelian** (`/dashboard/purchases/[id]/edit`, khusus `superadmin`) memungkinkan koreksi vendor, tanggal, PPN, harga beli, serta rincian item secara lengkap dengan pencatatan otomatis ke `document_audit_log`.

---

## 7B. Fase D2 — Monitoring Atasan, QO Basi & Status Batal

**Keputusan desain (9 Des 2026):** role `atasan` lebih membutuhkan pemantauan operasional & keuangan secara cepat (*monitoring-first*). Menggunakan pola **2 lapis**: strip ringkas **"Perlu Perhatian Hari Ini"** di Beranda (`/dashboard`, khusus `atasan` & `superadmin`) yang menaut langsung ke ruang kerja analisis **`/dashboard/monitoring`** (4 tab terfokus). Karena barang kerap di-indent dari vendor luar negeri (China), ambang bawaan **"SO Lama Belum DO"** ditetapkan **`> 14 hari`** (dengan pilihan cepat `7 / 14 / 30 / 45 hari` di toolbar Monitoring) dan membedakan SO belum dibeli vs SO sudah dibeli menunggu barang datang.

### 7B.1 SQL Fase D2 (agent menulis file ini; pemilik yang menjalankan)

File: `supabase/migrations-manual/09_monitoring_qo_cancel.sql`

- Menambahkan kolom `cancel_reason text` dan `cancelled_at timestamptz` pada `public.quotations` (`ADD COLUMN IF NOT EXISTS`).
- Memastikan bila ada CHECK constraint pada `quotations.status`, nilai `'Cancelled'` ikut diizinkan.
- Menambahkan index `idx_quotations_status`. **Signature RPC `generate_sales_order` TIDAK berubah.**

### 7B.2 Tugas Code Fase D2

1. **QO Basi & Status Batal (di modul Quotation — `admin`, `atasan`, `superadmin`)**:
   - **Label `"Basi"`** (turunan otomatis, bukan status DB): Quotation berstatus `Sent` yang `valid_until`-nya sudah lewat — atau bila `valid_until` kosong, berumur `> 14 hari` sejak `updated_at ?? created_at` — dan belum `Approved`. Badge `"Basi"` tampil di daftar QO (dengan filter khusus `"Basi"`) dan di tab Quotation Basi Monitoring (tidak ditampilkan di dalam halaman detail QO).
   - **Status `"Cancelled"` (label UI: `"Batal"`)**: tombol ikon **Batalkan Quotation** (`⊘`) di daftar QO untuk QO berstatus `Draft`/`Sent` (menggantikan tombol hapus permanen di daftar QO; tombol Batal tidak ditampilkan di dalam detail QO), guard `admin`, `atasan`, dan `superadmin`, dengan modal konfirmasi + alasan opsional (`cancel_reason`, `cancelled_at`). QO Batal tersembunyi di daftar aktif default (tersedia di filter status `"Batal"` / `"Semua"`), tidak bisa diedit, tidak bisa dicetak, dan **ditolak dibuatkan SO** baik di UI maupun di server action `generateSalesOrderAction`. Tombol **"Aktifkan Kembali"** di detail QO mengembalikan QO Batal ke `Draft`. Seluruh perubahan tercatat di `document_audit_log`.
2. **Halaman Monitoring (`/dashboard/monitoring`, khusus `atasan` & `superadmin`) + Strip Alarm di Beranda**:
   - **Strip KPI Eksekutif** (Omzet bulan ini vs Target Perusahaan, Cash-In bulan ini dari `payments`, Total Piutang & Overdue, Estimasi Margin bulan ini) + **5 Kartu Pengecualian** (*Invoice Overdue*, *SO Lama Belum DO*, *DO Selesai Belum Invoice*, *SO Belum Dibeli ke Vendor*, *Quotation Basi*) yang dapat diklik untuk langsung memfilter tab terkait.
   - **Tab 1 — Monitoring Pesanan & Sisa Kirim (*Backorder*)**: 1 baris per SO menampilkan jalur 5 tahap (`SO → Pembelian → Pengiriman → Invoice → Pembayaran`) dengan status jelas (`Pembelian: belum/sebagian/sudah` dari `purchases.so_id`, `Pengiriman: belum/dalam/selesai`, `Pembayaran: belum/partial/lunas/overdue`) + umur di tahap tersebut (mis. `Macet 15 hari`). Filter **"Perlu Perhatian"** menyaring 4 pengecualian SO. Klik *expand* baris menampilkan rincian **Sisa Kirim per item** (`Qty SO` vs `Terkirim via DO` vs `Sisa Kirim` vs `Dibeli Vendor`). Nomor SO tertaut ke detail SO (tampilan *read-only* rapi untuk `atasan`).
   - **Tab 2 — Margin per Pesanan**: per SO `nilai jual` (`grand_total` invoice non-Cancelled) − `nilai beli` (total `purchases` ber-`so_id` sama) + `%`, dengan agregat **per Customer** dan **per Bulan**. SO tanpa pembelian terkait ditandai tegas **"Data beli belum lengkap"** (tidak ditampilkan sebagai margin 0% atau 100%).
   - **Tab 3 — Quotation Basi**: daftar QO basi (`No. QO` link ke detail, customer, `grand_total` menggantung, jumlah hari lewat, dan `created_by` penanggung jawab follow-up).
   - **Tab 4 — Piutang & Aging**: ringkasan piutang per umur (`Belum Jatuh Tempo` / `Telat 1–30` / `31–60` / `>60 hari`) per customer + daftar invoice jatuh tempo **7 / 14 hari** ke depan.

### 7B.3 Gerbang Verifikasi Fase D2

- SQL `09_monitoring_qo_cancel.sql` sudah dikonfirmasi jalan oleh pemilik.
- Matikan `npm run dev` dulu, lalu `npx tsc --noEmit` 0 error, ESLint 0 error, `npm run build` sukses.
- Skenario uji manual:
  - `(a)` QO berstatus `Sent` yang lewat `valid_until` (atau >14 hari tanpa `valid_until`) otomatis menampilkan badge **Basi** di daftar QO, bisa disaring lewat filter **Basi**, dan muncul di tab **Quotation Basi** halaman Monitoring (tidak muncul di dalam detail QO).
  - `(b)` Tandai Batal QO `Draft`/`Sent` (sebagai `admin` maupun `atasan`) → tersimpan `status = 'Cancelled'`, `cancel_reason`, `cancelled_at`; hilang dari daftar aktif default; tidak bisa diedit, dicetak, atau dibuatkan SO; tombol **Aktifkan Kembali** mengembalikannya ke `Draft`; tercatat di `document_audit_log`.
  - `(c)` Di `/dashboard/monitoring`: 5 kartu pengecualian dan tab **Monitoring Pesanan** menampilkan jalur 5 tahap + umur tahap + rincian *expand* **Sisa Kirim (Backorder)** per item; klik No. SO membuka detail SO dengan aman.
  - `(d)` Tab **Margin per Pesanan** menghitung jual − beli + `%` serta agregat per customer/bulan, dan menandai SO tanpa pembelian sebagai **"Data beli belum lengkap"**.
  - `(e)` Tab **Piutang & Aging** mengelompokkan umur piutang per customer dengan benar dan daftar jatuh tempo 7/14 hari berfungsi.
  - `(f)` Login sebagai `admin`: menu **Monitoring** tidak tampil di sidebar.

---

## 8. Fase E — Penutup: Sisa Fase 6 + Uji End-to-End Gabungan

### 8.1 Sisa Fase 6 yang harus ditutup di fase ini

1. **Posisi stempel final** (keputusan klien 4 Des 2026): stempel MENUMPUK PENUH di atas tanda tangan di blok "Quote by" QuotationPrintSheet — pusat stempel sejajar pusat area tanda tangan, lebar ±120px, opacity ±0.85. Bila di repo kerja posisinya masih di sisi kanan, sesuaikan di fase ini.
2. **Skenario ttd §5.4 v1 yang belum terverifikasi penuh** — jalankan dan laporkan satu per satu:
   - Ganti ttd user → cetak ulang QO lama: ttd tampil HARUS tetap versi saat QO itu Sent; QO baru menampilkan versi baru.
   - User yang belum upload ttd membuat QO → cetakan nama saja, tanpa gambar rusak.
   - Edit QO ber-ttd (kembali Draft) lalu print ulang → ttd mengikuti file ttd terkini user.

### 8.2 Uji End-to-End Gabungan (gerbang akhir proyek)

Jalankan semua skenario berikut di aplikasi hasil build terakhir dan laporkan hasil per nomor (lulus/gagal + bukti singkat):

1. QO dibuat user A → "Quote by" = nama A. DO dari rantai yang sama → "Dibuat oleh" = nama A; "Diketahui oleh" tetap Hana Khamila.
2. QO Draft: ubah remark produk di master → preview cetak QO berubah mengikuti master (live).
3. Print QO (→ Sent) → ubah remark produk lagi → cetak ulang QO dan Invoice dari rantai itu: remark HARUS tetap versi saat Sent. (Cetakan SO memang tanpa harga, tapi remark/barang tetap dari snapshot.)
4. Edit QO Sent (→ Draft) → remark di cetakan kembali live; print ulang → membeku pada nilai terbaru.
5. Approve QO → generate SO → item SO identik dengan item QO yang diterima customer (part_code/part_name/unit/remark sama).
6. User B mengedit Quotation user A → `document_audit_log` mencatat B sebagai `changed_by` dengan old/new data; kolom `updated_by` di QO = nama B; `created_by` tetap nama A.
7. Ubah remark produk di master → audit log mencatat perubahan di tabel `products` beserta nilai lama/baru.
8. Ttd: skenario §8.1 butir 2 terulang lulus di build akhir.
9. Vendor: skenario §7.4 butir 2–3 terulang lulus di build akhir.
10. Login `atasan`: menu Manajemen Akun tampil (UI hasil Fase B); buat akun baru dengan Nama Lengkap → akun itu login → membuat QO → "Quote by" = Nama Lengkap yang diisi (bukan username).
11. Invoice Fase C: skenario §6.4 butir 1 dan 3 terulang lulus di build akhir.
12. Cetakan SO hasil Fase A terulang lulus: tanpa nominal, kolom cek kosong tersedia.

## 9. Definisi Selesai Proyek

- Fase A + A2 + B + C + D selesai dengan semua gerbang lulus.
- Fase E: 12/12 skenario lulus.
- Semua SQL manual yang ditulis agent sudah dijalankan pemilik dan tersimpan di `supabase/migrations-manual/`.

## 10. Format Laporan Agent per Fase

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

---

## 11. Req Client Go-Live Januari (Branch `v2/uiux-erp`)

Empat modul permintaan klien untuk persiapan go-live Januari, dikerjakan berurutan (1 modul = 1 commit) dengan gerbang SQL manual per modul (tidak digabung dalam satu file SQL) dan tanpa mengubah signature RPC yang ada.

### 11.1 Modul 1 — QO Lost Otomatis 30 Hari

- **SQL:** `supabase/migrations-manual/12_req_jan_modul1_qo_lost.sql` — menambah kolom `quotations.lost_reset_at timestamptz` nullable + index parsial untuk QO `Sent`.
- **Aturan Bisnis & Label:**
  - Label lama **"Basi"** diganti nama menjadi **"Expired"** di seluruh tampilan UI (daftar QO, detail QO, Monitoring); tidak boleh ada sisa kata `"Basi"` di UI. Printsheet QO tetap menampilkan `valid_until` 14 hari.
  - **"Lost"** adalah label turunan otomatis (bukan status DB tersimpan, bukan cron): berlaku pada QO berstatus `Sent` (bukan `Draft`, `Approved`, `Processed`, `Cancelled`) dengan umur `> 30 hari` sejak basis `COALESCE(lost_reset_at, created_at)`. QO `Approved` tidak ikut Lost.
  - **Buka Kembali:** tombol **"Buka Kembali"** pada QO Lost (guard khusus `superadmin`) mengisi `lost_reset_at = now()`, status tetap `Sent`, label Lost hilang, dan hitungan 30 hari dimulai ulang dari titik tersebut (tercatat di `document_audit_log`).
  - **Proteksi SO:** QO Lost ditolak dibuatkan SO baik di UI maupun di server action `generateSalesOrderAction` sebelum dibuka kembali.
  - **Tampilan & Monitoring:** badge **"Lost"** tampil di daftar QO (filter tersendiri, terpisah dari **Expired** dan **Batal**) dan di detail QO. Di Monitoring, QO Lost masuk hitungan pengecualian terpisah dari QO Expired, dan section lama *"Quotation Basi"* diganti nama menjadi *"Quotation Expired"*.

### 11.2 Modul 2 — Subcode Produk (Cross-Reference)

- **SQL (file terpisah):** tabel `product_subcodes` (`id`, `product_id` FK `products` `ON DELETE CASCADE`, `sub_code text`, `created_at`, `UNIQUE(product_id, sub_code)` — subcode sama boleh dimiliki produk lain), RLS `authenticated`, audit trigger pola master; plus kolom snapshot `sub_code text` nullable di `quotation_items`, `sales_order_items`, `delivery_order_items`, dan `invoice_items`.
- **Aturan Bisnis:**
  - Input subcode **hanya lewat Master Produk** (tambah/hapus di form/detail produk); pencarian produk mendukung subcode.
  - Saat buat/edit QO: setelah produk dipilih, dropdown subcode menampilkan daftar subcode produk tersebut (+ opsi kosong *"tanpa subcode"*); tidak bisa ketik bebas. Tersimpan sebagai snapshot di `quotation_items.sub_code` (isi RPC pembuatan QO membaca `sub_code` dari JSON items; signature RPC tetap).
  - Snapshot mengalir turun: QO → SO → DO dan SO → Invoice (tanpa baca ulang master).
  - Cetakan QO/SO/DO/Invoice menampilkan subcode di bawah/samping `part_code` bila terisi; item tanpa subcode (termasuk data lama) tampil normal tanpa placeholder kosong.
  - Smart Paste tidak mengisi subcode dan tidak menghapus subcode yang sudah terdaftar di master.

### 11.3 Modul 3 — PO dari Pembelian (Print PO)

- **SQL (file terpisah):** kolom `purchases.po_number text` nullable + mekanisme penomoran mengikuti pola dokumen existing (`PO-HJP-YYYYMM-NNN`), terisi otomatis saat pembelian dibuat dan tetap sesudahnya. Pembelian lama tanpa `po_number` mendapat nomor sekali saat tombol **Print PO** pertama kali diklik.
- **Aturan Bisnis:**
  - PO dibuat sebagai **printsheet dari data pembelian** (tombol **Print PO** di detail pembelian), tanpa modul PO terpisah dan tanpa lifecycle PO.
  - Printsheet PO memuat kop perusahaan, nomor + tanggal PO, info vendor (nama, alamat/NPWP bila ada), tabel item (`part_code`, subcode bila ada, nama, qty, satuan, harga beli, subtotal), grand total, syarat pembayaran vendor, referensi SO terkait bila ada, dan tanda tangan perusahaan.
  - Harga PO adalah harga kesepakatan awal; bila invoice vendor berbeda, koreksi melalui fitur edit pembelian yang sudah ada. PO tidak tampil di dokumen customer mana pun.

### 11.4 Modul 4 — Kode Site per Customer

- **SQL (file terpisah):** tabel `customer_sites` (`id`, `customer_id` FK `customers`, `code text`, `name text`, `address text` nullable, `is_active boolean DEFAULT true`, `created_at`, `UNIQUE(customer_id, code)`), RLS `authenticated`, audit trigger pola master; plus kolom `site_id uuid` nullable FK `customer_sites` di `quotations`, `sales_orders`, `delivery_orders`, dan `invoices`.
- **Aturan Bisnis:**
  - 1 PT dapat memiliki banyak site dengan kode unik per customer (mis. `TBG`); kode sama boleh dipakai customer lain. Dikelola di halaman Master Customer.
  - Buat QO: dropdown site (`KODE — Nama Site`) wajib dipilih bila customer memiliki site aktif; mengalir ke SO, DO (alamat kirim DO memakai alamat site bila terisi), dan Invoice (alamat penagihan Invoice tetap alamat HO customer).
  - Badge kode site tampil di daftar & detail QO, SO, DO, Invoice (data lama tanpa site tampil `—`).
  - Laporan Piutang & Aging, Kartu Piutang, Pergerakan Barang, dan Rekap SO mendukung filter per site serta menyertakan kolom **Kode Site** pada ekspor data (termasuk pengelompokan/filter jatuh tempo per site di Piutang & Aging). Tidak ada pengiriman reminder otomatis.

---

## 12. Koreksi Dokumen: SO Delivery-Only, Batasan Edit Item SO & Short-Close Pra-Invoice (Branch `v2/uiux-erp`)

Modul koreksi dokumen Sales Order pada branch `v2/uiux-erp`, tanpa mengubah signature RPC maupun fungsi audit existing (`log_document_change` berbasis `to_jsonb`). Di luar cakupan (tidak dibangun): *credit note* (koreksi pasca-invoice) dan catatan selisih DO.

### 12.1 Modul 1 — SO Delivery-Only (Pengiriman Pengganti, Tidak Ditagih)

- **SQL (gerbang):** `supabase/migrations-manual/16_so_delivery_only.sql` — menambah pada `public.sales_orders`:
  - `is_delivery_only boolean NOT NULL DEFAULT false`
  - `reference_so_id uuid` nullable FK `sales_orders(id)` `ON DELETE SET NULL` (+ constraint `chk_sales_orders_ref_not_self`)
  - `reference_invoice_id uuid` nullable FK `invoices(id)` `ON DELETE SET NULL`
  - `delivery_only_reason text` nullable
  - Tanpa backfill paksa (data lama tetap `is_delivery_only = false`); trigger audit `sales_orders` existing otomatis mencatat kolom baru lewat `to_jsonb(NEW)` / `to_jsonb(OLD)`.
- **Konsep & Label:**
  - SO pengiriman pengganti atas transaksi yang sudah ditagih di SO/invoice lain: tidak menerbitkan invoice, tidak menerima pembayaran, tidak masuk omset dan piutang, tetapi DO tetap terbit & backorder tetap dipantau hingga terkirim lengkap.
  - Label penagihan: **"Tidak Ditagih"** (warna netral; terpisah dari **"Belum Ditagih"** dan **"Sudah Ditagih"**). Fallback data lama: SO ber-`grand_total = 0` tanpa invoice juga berlabel **"Tidak Ditagih"** dan keluar dari filter *Belum Ditagih*.
- **Pembuatan & Guard Server:**
  - Form buat SO menyediakan toggle **"Delivery-only (tidak ditagih)"**; saat aktif wajib mengisi **SO referensi** (dari customer yang sama dan sudah punya invoice non-Cancelled; `reference_invoice_id` otomatis mengambil invoice non-Cancelled terbaru SO tersebut) dan **Alasan**.
  - Harga satuan item tetap tersimpan sebagai harga referensi, tetapi server memaksa `total_price = 0` pada tiap baris dan `grand_total = 0` pada SO.
  - Pembuatan invoice ditolak di UI (tombol Buat Invoice disembunyikan), di halaman `/dashboard/invoices/create` (disaring dari daftar & redirect otomatis bila `?so_id=` mengarah ke SO Delivery-Only), maupun di server action (`createInvoiceFromSoAction`) bila `is_delivery_only = true`.
- **Detail, Daftar, Cetakan, Monitoring & Laporan:**
  - Detail SO menampilkan badge **"Delivery-Only — Tidak Ditagih"**, tautan SO referensi, nomor invoice referensi, dan alasan.
  - **Penyatuan Pembelian dengan SO Referensi:** pembelian yang terhubung ke SO Delivery-Only dan SO referensinya dibaca sebagai **satu kesatuan grup pembelian** pada Detail SO (rantai dokumen & progress beli per item), Daftar SO (kolom & filter *Pembelian*), Monitoring (status pembelian & pengecualian *SO belum dibeli ke vendor*), dan perhitungan margin (tanpa double-count).
  - Cetakan DO menampilkan catatan *"Pengiriman pengganti — sudah ditagih di invoice [No. Invoice Referensi]"* tanpa mengubah kop, tanda tangan, atau stempel.
  - Monitoring: dikecualikan dari daftar *"Terkirim, Belum Ditagih"*, tidak dihitung ke omset/piutang/aging; pipeline pengiriman & backorder tetap aktif; untuk margin, revenue delivery-only tidak dihitung dan biaya pembelian (`purchases.so_id`) dibebankan ke SO referensinya (bila referensi kosong, dikeluarkan dari margin dan ditandai data beli belum lengkap).
  - Laporan (Rekap SO, Pergerakan Barang, ekspor CSV): tampil dengan penanda **"Tidak Ditagih"** dan nilai `0`, sedangkan pergerakan barang tetap tercatat.
- **Tandai / Lepas Delivery-Only SO Lama (Khusus `superadmin`):**
  - **Tandai Delivery-Only:** di detail SO untuk SO yang **belum punya invoice** (DO yang sudah terbit tidak menghalangi); wajib SO referensi + alasan; server menolkan `total_price` seluruh item dan `grand_total` (harga satuan tetap), menyimpan referensi & alasan, serta tercatat di `document_audit_log`.
  - **Lepas Delivery-Only:** khusus `superadmin`, wajib mengisi alasan, dan **tetap diizinkan meskipun Surat Jalan (DO) sudah terbit** (selama SO tidak berstatus `Cancelled` dan belum punya Invoice aktif). Saat dilepas, server menghitung ulang `total_price` tiap item dan `grand_total` SO dari harga satuan referensi, mengosongkan `reference_so_id` & `reference_invoice_id`, menyimpan alasan pelepasan, serta membiarkan DO dan pembelian existing tetap sah & tercatat di `document_audit_log`.

### 12.2 Modul 2 — Batasan Edit Item SO

Audit wajib implementasi modal & server action edit item SO existing terlebih dahulu sebelum menambah batasan penegakan di bawah ini.

- **Aturan Penguncian Berdasarkan Dokumen Turunan:**
  1. **Belum ada DO dan belum ada invoice:** edit item *full* diizinkan (`superadmin`) — ganti produk (snapshot `part_code`/`part_name`/`unit`/`remark` mengikuti produk baru; `sub_code` di-reset kecuali dipilih ulang), ubah qty, harga, diskon, tambah item, hapus item.
  2. **Sudah ada DO, belum ada invoice:** baris dengan `qty terkirim > 0` **terkunci produk dan harganya**, serta qty tidak boleh lebih kecil dari qty terkirim; baris yang belum terkirim sama sekali masih boleh diedit penuh & dihapus; tambah item baru tetap diizinkan.
  3. **Sudah ada invoice (non-Cancelled):** seluruh item **terkunci total** untuk role apa pun termasuk `superadmin` (tidak boleh ubah produk, qty, harga, diskon, tambah, maupun hapus). Koreksi pasca-invoice wajib melalui SO Delivery-Only (Modul 1). Edit tanggal SO superadmin tetap berjalan seperti sekarang.
  4. **SO delivery-only:** item boleh diedit penuh selama belum ada DO; setelah DO terbit item terkunci total. Pengubahan referensi/alasan delivery-only hanya oleh `superadmin` dan tercatat di audit trail.
- **Penegakan, UI & Sinkronisasi:**
  - Seluruh aturan ditegakkan di **server action** dengan pesan error eksplisit (mis. *"Item terkunci karena invoice sudah diterbitkan"*).
  - Modal UI menandai baris terkunci dengan penjelasan singkat (atau menonaktifkan tombol edit dengan keterangan bila seluruh item terkunci).
  - Setiap perubahan tetap tercatat di `document_audit_log`; `grand_total` dihitung ulang di server (tetap dipaksa `0` untuk SO delivery-only) dan status pengiriman SO disinkronkan ulang terhadap DO existing.

### 12.3 Modul 3 — Short-Close Sisa Qty SO Sebelum Invoice

- **SQL (gerbang):** `supabase/migrations-manual/17_so_short_close.sql` — menambah pada `public.sales_orders`:
  - `short_closed_at timestamptz` nullable (+ partial index `idx_sales_orders_short_closed_at`)
  - `short_closed_qty numeric` nullable
  - `short_close_reason text` nullable
- **Kasus Bisnis & Syarat (Ditegakkan di UI & Server Action `shortCloseSalesOrderAction`):**
  - Digunakan saat pesanan hanya terpenuhi sebagian (mis. pesan 10 pcs, dibeli & dikirim 8 pcs lewat DO, sisa 2 pcs disepakati tidak dilanjutkan) dan **Invoice belum diterbitkan**.
  - Role guard: `admin` dan `superadmin` (`requireAdmin()`).
  - Syarat wajib: SO tidak `Cancelled`, belum pernah di-short-close, **belum memiliki Invoice aktif** (non-Cancelled; bila sudah ada invoice maka short-close ditolak karena membutuhkan jalur credit note yang berada di luar cakupan), sudah memiliki minimal 1 DO (`totalDelivered > 0`), masih memiliki sisa kirim (`totalRemaining > 0`), dan wajib mengisi **Alasan Short-Close**.
- **Perilaku Mutasi & Penagihan Hilir:**
  - Item dengan `qty terkirim > 0`: `qty` SO diturunkan mengikuti `qty terkirim` dan `total_price` dihitung ulang (`0` bila `is_delivery_only`).
  - Item dengan `qty terkirim = 0`: relasi `purchase_items.so_item_id` dilepas (`NULL`) lalu baris item dihapus dari `sales_order_items` (dengan fallback aman `qty = 0` bila pernah direferensikan item invoice batal lama).
  - `sales_orders` diperbarui: `grand_total` baru, `status = 'Completed'`, `short_closed_at = now()`, `short_closed_qty`, dan `short_close_reason`. Seluruh perubahan item dan header SO tercatat otomatis di `document_audit_log`.
  - Setelah short-close: SO keluar dari antrean backorder & pemilih *Buat DO*, tampil badge **Short-Closed** di Daftar & Detail SO beserta banner alasan, dan aksi **Buat Invoice** langsung menagih hanya item/qty yang benar-benar terkirim tanpa mengubah signature RPC `generate_full_invoice_from_so`.

---

## 13. V2 UI/UX — Ringkasan Struktur Final (Versi 2.0.0 Go-Live Januari)

Rilis **v2.0.0** di branch `v2/uiux-erp` menyatukan seluruh pembaruan UI/UX standar ERP (Fase 1–6), paket permintaan klien go-live Januari (§11), serta modul koreksi dokumen SO (§12) tanpa mengubah format print sheet existing, pola snapshot, trigger audit `to_jsonb`, maupun signature RPC database.

### 13.1 Ringkasan Fase V2 UI/UX (Fase 1–6)

1. **Fase 1 — Design System & Kerangka (`c88baa0`):**
   - Token desain *Corporate Trust* (netral slate dominan, aksen tunggal `blue-600`, warna status semantik, `tabular-nums`, kepadatan tabel ERP), ikon `lucide-react`, dan komponen bersama di `components/ui/` (`DataTable`, `PageHeader`, `FilterBar`, `StatusBadge`, `EmptyState`, `DetailLayout`).
   - Sidebar berkelompok (*Utama*, *Penjualan*, *Pembelian*, *Master Data*, *Laporan*, *Administrasi*) dengan `allowedRoles` sesuai hasil Fase R (atasan read-only operasional + akses penuh payment, monitoring, user, target).
   - Chart Recharts pada Dashboard (sparkline KPI, ComposedChart Omset vs Uang Masuk 6 bulan, Uang Masuk per Customer, stacked bar Aging Piutang) dan Monitoring (margin per bulan & distribusi status SO).
2. **Fase 2 — Pemisahan Detail dari Print Sheet (`baca7eb`):**
   - Detail QO, SO, DO, dan Invoice diubah menjadi workspace data dengan tab **Ringkasan & Item**, **Dokumen Terkait** (`lib/document-detail.ts` yang dapat diklik ujung-ke-ujung), dan **Riwayat** (`document_audit_log`).
   - Print sheet dirender khusus pada mode `?print=1` lewat tombol **Pratinjau Cetak** tanpa mengubah isi/format cetakan; aksi ubah alamat/term invoice dipindah ke panel data detail; tabel progress per item SO tampil untuk semua role berhak; status DO Partial disamakan antara daftar & detail.
3. **Fase 3 — Standarisasi Daftar, Pagination Server & Pintu Buat (`118b9cf`):**
   - Seluruh daftar operasional menggunakan `DataTable` + pagination & filter sisi server (`.range()`, mempertahankan persistensi URL + `sessionStorage`).
   - Penambahan pintu buat **Buat DO** dari menu DO (pemilih SO dengan sisa kirim > 0 + pilihan tanggal kirim) dan halaman **Buat Invoice** (`/dashboard/invoices/create`) yang selaras dengan modal Fase C di detail SO. Badge pengiriman dan penagihan SO dipisah secara visual.
4. **Fase 4 — Master Data Standar Vendor (`ea93f54`):**
   - SQL manual: `is_active` pada `customers` & `products`, `logo_path` + bucket publik `customer-logos`, serta tabel `customer_activities`.
   - Halaman detail Pelanggan (logo tile 40×40/56×56 dengan fallback avatar deterministik, ringkasan transaksi, NPWP `tax_id`, tab **Aktivitas** untuk log follow-up penagihan, indikator pelanggan dorman) dan detail Produk (harga beli terakhir beserta vendor & tanggal, riwayat jual/beli). Tombol hapus diganti **Nonaktifkan** dengan penegakan server.
5. **Fase 5 — Katalog Laporan & Definisi Omset Terpadu (`d86d636`, `5cf7b59`, `78363f9`, `fd0cb1d`):**
   - Helper bersama `lib/reporting.ts` menyatukan definisi omset (`Σ grand_total` invoice non-Cancelled per tanggal invoice), uang masuk (`Σ payments` per tanggal bayar), dan piutang *as-of* tanggal potong untuk Dashboard, Monitoring, KPI, dan Laporan.
   - Katalog Laporan bernama dengan basis tanggal jelas: *Penjualan*, *Penerimaan*, *Piutang & Aging (as-of + ekspor CSV)*, *Pembelian & Margin*, *Pergerakan Barang*, *Kartu Piutang per Customer*, dan *Rekap SO-DO-INV* lengkap (memuat jatuh tempo, hari telat, dan kelompok aging).
   - Route `/dashboard/tracking` ditutup dan diarahkan (redirect) ke `/dashboard/monitoring`.
6. **Fase 6 — Administrasi User, Audit Log & Strip Perhatian (`9cbc99f`, `e40ee06`):**
   - Daftar user menampilkan login terakhir (`last_sign_in_at`), tanggal dibuat, dan status tanda tangan.
   - Audit Log mendukung filter rentang tanggal, pencarian di server sebelum limit, dan ekspor CSV.
   - Strip **Perlu Perhatian** di Dashboard (termasuk tautan filter SO belum dibeli ke vendor `/dashboard/sales-orders?beli=belum`) ditampilkan untuk `admin`, `atasan`, dan `superadmin`.

### 13.2 Paket Go-Live Januari & Koreksi Dokumen (Termasuk dalam v2.0.0)

- **Req Januari Modul 1 — QO Lost 30 Hari (`699bf80`):** label turunan **Lost** (> 30 hari dari `COALESCE(lost_reset_at, created_at)` pada QO `Sent`), tombol **Buka Kembali** khusus `superadmin`, penolakan buat SO dari QO Lost di UI & server, dan penggantian menyeluruh label lama *"Basi"* menjadi **"Expired"**.
- **Req Januari Modul 2 — Subcode Produk (`8611469`):** `product_subcodes` dikelola dari Master Produk, dipilih via dropdown di QO, dan diwariskan sebagai snapshot `sub_code` ke SO, DO, Invoice, serta cetakannya (Smart Paste tidak menghapus subcode master).
- **Req Januari Modul 3 — PO dari Pembelian (`466532b`):** kolom `purchases.po_number` (`PO-HJP-YYYYMM-NNN`) terisi otomatis (atau sekali saat pertama cetak untuk data lama) dan printsheet **Print PO** langsung dari detail pembelian.
- **Req Januari Modul 4 — Kode Site per Customer (`1091902`):** kolom `site_code`, `site_name`, `is_active` pada `customer_addresses` (mendukung multi-PIC pada site yang sama + autocomplete `<datalist>`), mengalir dari QO → SO → DO (alamat kirim site) → Invoice (tetap ditagihkan ke HO), badge site di daftar/detail, serta filter & kolom **Kode Site** pada laporan & ekspor CSV.
- **Koreksi Dokumen Modul 1 — SO Delivery-Only (`05be84d`, `9a839df`, `1b5237f`):** SO pengiriman pengganti berlabel **"Tidak Ditagih"** (`grand_total = 0`, harga satuan referensi tersimpan), pemblokiran total pembuatan invoice (UI, `/dashboard/invoices/create?so_id=`, dan server action), penyatuan pembelian grup SO Delivery-Only + SO referensi di Detail SO, Daftar SO, Monitoring, dan Margin, serta aksi superadmin Tandai/Lepas (termasuk pasca-DO dengan alasan wajib)/Ubah Referensi Delivery-Only.
- **Koreksi Dokumen Modul 2 — Batasan Edit Item SO (`1b5237f`):** penegakan 4 tingkat di server action & UI (bebas sebelum DO/Invoice; kunci produk/subcode/harga/diskon + `qty >= delivered` untuk item yang sudah masuk DO; kunci total pasca-Invoice non-Cancelled; kunci total pasca-DO untuk SO Delivery-Only).
- **Koreksi Dokumen Modul 3 — Short-Close Sisa Qty SO Pra-Invoice:** penutupan sisa kirim SO parsial sebelum invoice (`short_closed_at`, `short_closed_qty`, `short_close_reason`) untuk `admin` & `superadmin` sehingga SO berstatus `Completed`, keluar dari backorder, dan siap ditagihkan sesuai qty terkirim aktual.

### 13.3 Sisa yang Sengaja Tidak Masuk Cakupan V2.0.0

- Hutang & pencatatan pembayaran ke vendor.
- Validasi duplikat nomor invoice vendor.
- Penagihan parsial per item (invoice parsial).
- *Credit note* (koreksi/short-close pasca-invoice) dan catatan selisih DO.
- Ganti password mandiri oleh user dan pencabutan sesi aktif instan saat akun dinonaktifkan.
