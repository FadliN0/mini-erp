# Audit UI/UX Mini-ERP — Branch `dev` (Revisi)

**Tanggal:** 10 Desember 2026
**Basis audit:** branch `dev`, HEAD `0fb8d15`, clone read-only di `~/workspace/mini-erp-dev-audit`
**Pembanding:** standar ERP 8,5/10; template Kanakku 8,5/10 (hanya sebagai pembanding tampilan — Kanakku template kosong tanpa backend)
**Status dokumen ini:** catatan audit saja. Bukan keputusan PRD, bukan prompt untuk agent editor. Tidak ada code atau database yang diubah untuk audit ini.

## Kenapa ada revisi ini

Penilaian pertama (9–10 Des 2026) memakai branch `main` / screenshot production 30 Nov 2026. Fadli mengoreksi: code terbaru ada di branch `dev`. Audit ini adalah cek ulang penuh dari code `dev` langsung, dan **menggantikan penilaian lama**. Penilaian lama jangan dipakai lagi sebagai acuan.

Commit di atas `main` yang relevan, antara lain:
- `7cb9d44` — monitoring eksekutif, QO basi & status batal
- `aa8da2b` — users: nonaktifkan akun, edit profil, role superadmin & audit log
- `ff12205` — superadmin: reopen invoice, hapus DO/pembayaran/pembelian, edit SO
- `d5760ab` — tampilan KPI/Target diperbarui
- `0fb8d15` — loading state, skeleton, navigation progress

Struktur folder `dev` juga sudah memuat `delivery-orders/create/`, `audit-log/`, `monitoring/`, `vendors/`.

## Ringkasan

- **Sistem di `dev`: 6,5/10 menuju standar ERP** (sebelumnya 5/10 dari `main`).
- **Mesin di balik layar tetap bagian terkuat: 7,5/10** — snapshot, audit log, guard role, alur QO → SO → Pembelian → DO → Invoice → Payment, data asli.
- **Monitoring adalah modul terbaik: 8,5/10.**
- Pola besarnya konsisten: yang lemah bukan mesinnya, tapi permukaan administrasinya — detail dokumen yang masih tercampur surat, Laporan/Tracking yang tumpang tindih, master lama, dan tidak adanya role viewer.

## Kritik lama yang GUGUR di `dev`

| Kritik dari `main` | Status di `dev` |
|---|---|
| Daftar kartu raksasa, 1 invoice makan sepertiga layar | Gugur. QO, SO, DO, Invoice, Produk, Vendor, Pembelian, User sudah **tabel desktop + kartu hanya di mobile**, lengkap filter persisten Fase A2. |
| Monitoring belum ada | Gugur total. Monitoring sudah ada dan skor 8,5 (lihat bawah). |
| Dashboard cuma angka pajangan | Gugur sebagian. Ada strip **"Perlu Perhatian Hari Ini"**: 5 kartu klikabel (overdue, SO belum DO >14 hari, DO selesai belum invoice, SO belum dibeli, QO basi) yang deep-link ke Monitoring. |
| KPI target Rp0 tapi "Target terlampaui ✓" + "0,0% LAGGING" | Gugur. Target 0 = status "Belum Diatur", pencapaian tampil "—". Tampilan KPI sudah dirombak. |
| Manajemen user sangat kurang | Naik kelas. Tabel, tambah, edit nama/role (role hanya superadmin), ubah sandi, **nonaktifkan via ban Supabase Auth** (riwayat tetap utuh, tidak bisa nonaktifkan diri sendiri/superadmin), **Audit Log UI** dengan diff nilai lama vs baru. Ditambah koreksi superadmin: reopen invoice, hapus pembayaran/DO/pembelian, koreksi tanggal & item. |
| DO tidak bisa dibuat dari menunya | Setengah gugur. Route `create/` sudah ada dan formnya bagus (tabel sisa/backorder, qty di-clamp) — tapi tanpa `?so_id=` dia redirect ke daftar SO, dan di daftar DO tetap **tidak ada tombol Buat DO**. |
| Produk duplikat & tanpa harga beli | Gugur sebagian. Guard Smart Paste kuat (tolak kode ganda dalam 1 paste, kelompok Baru/Sama/Perlu Review dengan diff), dan **Harga Beli Terakhir sudah jadi kolom** di daftar produk. |
| QO Basi/Batal belum ada | Sudah live persis desainnya: label turunan dari `valid_until` / umur >14 hari, status Cancelled + alasan + bisa restore ke Draft. |

## Skor revisi — `main` vs `dev`

| Modul | `main` (lama) | `dev` | Catatan |
|---|---|---|---|
| Dashboard | 4 | **7** | Alarm hanya untuk atasan/superadmin — admin operasional tidak kebagian |
| Monitoring | — | **8,5** | Modul terbaik di sistem |
| QO | 4,5 | **6,5** | |
| SO | 4,5 | **6** | |
| DO | 4 | **6** | |
| Invoice | 5 | **6,5** | Bulk payment hidup, fungsi keuangan terlengkap |
| Master Pelanggan | 4,5 | **4,5** | Satu-satunya yang tidak bergerak |
| Master Produk | 4 | **6** | |
| Vendor | — | **7,5** | Master teladan: detail page, riwayat, nonaktif bukan hapus |
| Pembelian | — | **7** | Detail data murni, hitung ulang di server |
| Laporan | 3,5* | **5** | *dulu digabung Tracking+KPI |
| Tracking | — | **4** | |
| KPI/Target | — | **7** | |
| Manajemen User | 3,5 | **6,5** | |

## Yang sudah bagus di `dev` — Monitoring (8,5)

- Pipeline 5 tahap per SO (Beli → Kirim → Invoice → Bayar) + umur di tiap tahap.
- Filter **Perlu Perhatian** jadi default (ambang bisa 7/14/30/45 hari).
- Sisa kirim per item bisa di-expand.
- Margin per pesanan: SO tanpa data beli diberi label "belum lengkap", bukan margin palsu.
- QO Basi, aging piutang + jatuh tempo 7/14 hari.
- Ini persis paket monitoring yang dirancang 9–10 Des 2026 — ternyata sudah dieksekusi di `dev`.

## Yang BENAR-BENAR masih kurang di `dev` (terbukti di code)

### 1. Detail = print sheet masih terjadi di 4 modul
Komponennya sudah dipisah file (QuotationPrintSheet, InvoicePrintSheets, dll), tapi tetap dirender sebagai badan halaman detail. Di Invoice malah edit alamat/term tertanam *di dalam suratnya*.

Yang benar (kesadaran fadli sendiri setelah melihat Kanakku, 10 Des 2026 — dicatat sebagai ide perbaikan, **bukan keputusan PRD**; Fase C yang terkunci tetap buat invoice via modal di detail SO):
1. **Menu Invoices → Buat Invoice (halaman sendiri).** Pilih SO → item & sisa tagih tampil → isi 5 field Fase C (kategori CBD/POD, franco, term, alamat billing, diskon) → simpan. Tombol di detail SO tetap boleh ada, tapi sebagai *shortcut* yang membuka halaman ini, bukan modal sempit yang jadi satu-satunya jalan.
2. **Detail Invoice = data saja, tidak ada surat.** Status & umur, kartu Total / Terbayar / Sisa / Jatuh Tempo, tabel item, riwayat pembayaran + input bayar, info penagihan, dokumen terkait (SO/DO), audit log.
3. **Print Sheet = surat saja, route/tampilan terpisah.** Kop, tabel, instruksi bayar, ttd — yang sekarang tampil di detail itu pindah utuh ke sini.

Pola yang sama berlaku untuk QO, SO, dan DO:
- **QO:** detail = status + hitung mundur `valid_until` + item (snapshot) + relasi SO-nya + audit. Surat pindah ke print sheet.
- **SO:** detail adalah hub — progress 4 tahap (dibeli / dikirim / ditagih / dibayar), tabel item dengan kolom qty SO − sudah dibeli − sudah dikirim − sisa, daftar Pembelian Terkait, DO terkait, Invoice terkait. SO saat ini menumpuk 3 fungsi: halaman data/hub, Surat Order Confirmation, dan Form Cek Barang Fase A (tanpa nominal). Yang benar: 2 print sheet terpisah — Order Confirmation (pakai nominal) dan Form Cek Barang (tanpa nominal, ada kolom cek kosong) — dan layar detailnya sendiri bukan keduanya.
- **DO:** detail = data pengiriman + posisi DO ini terhadap sisa kirim SO-nya. Surat jalan yang sekarang (formatnya bagus: tanpa harga, Deliver To terpisah, 4 kolom tanda tangan) jadi print sheet saja.

### 2. Tidak ada pagination / filter server di mana pun
Semua daftar memuat semua baris sekaligus. Monitoring lebih berbahaya: ada **limit senyap** (SO 1.000, DO/invoice/pembelian 2.000, payments 5.000) — lewat itu, angka monitoring bisa kurang **tanpa peringatan apa pun**.

### 3. Role viewer tetap tidak ada
Monitoring hanya atasan/superadmin. Permintaan klien "akun untuk memantau saja" **masih belum bisa dipenuhi** tanpa memberi hak tulis. Ini lubang yang sama seperti di `main`, belum tertutup. Standar ERP: pembuat dokumen ≠ penyetuju ≠ pencatat pembayaran ≠ penonton.

### 4. Laporan masih ambigu — kritik fadli bertahan
Tetap 2 tab, basis tanggal SO, "Sisa" angka live (laporan periode lalu tidak bisa direproduksi), tanpa katalog bernama. Fungsi aging & margin yang seharusnya milik Laporan malah hidup di Monitoring. **Tracking sekarang resmi duplikat**: subset Monitoring + Laporan dengan stepper visual sebagai satu-satunya nilai tambah — kandidat digabung/ditutup.

Seharusnya "Laporan" itu katalog bernama, masing-masing menjawab satu pertanyaan dan bisa dicetak/diekspor per periode: Penjualan (basis tgl invoice), Penerimaan (basis tgl bayar), Piutang & Aging (per tanggal potong), Pembelian & Margin, Pergerakan Barang per part, Kartu Piutang per customer. Basis tanggal harus dinyatakan: laporan yang tidak bisa direproduksi bukan laporan, itu tampilan live.

### 5. Definisi "omset bulan ini" ada 3 versi
- Dashboard: Σ invoice_total per tanggal invoice.
- Monitoring: Σ grand_total per `created_at` invoice.
- KPI: Σ total_order_value per tanggal invoice.

Tiga halaman bisa menunjukkan tiga angka berbeda untuk label yang sama.

### 6. Master lama tertinggal dari standar Vendor
Vendor sudah benar (detail page + riwayat + nonaktifkan). Pelanggan & Produk belum: tetap **hapus permanen**, tanpa halaman detail, tanpa status aktif.
- **Pelanggan (4,5 — tidak bergerak):** daftar menumpahkan semua alamat & PIC (1 customer bisa makan 1 layar), kontak perusahaan vs kontak PIC berebut tempat, NPWP tidak kelihatan. Kolom `tax_id`/NPWP **ada di skema tapi tidak dirujuk satu kali pun di app** — kolom mati. Master customer di ERP itu customer 360: total piutang aktif, order terakhir, rata-rata keterlambatan bayar, default payment term (CBD/POD), default franco — datanya sudah ada, halamannya tidak menampilkan.
- **Produk (6):** brand masih hidup di dalam `remark` teks bebas, tanpa kategori (compro punya 7 kategori) & cross-reference / nomor ekuivalen — padahal part yang sama bisa dijual dengan brand berbeda. Smart Paste Guard Fase A4 memperbaiki pintu masuknya; pembersihan & deteksi duplikat untuk data yang sudah terlanjur masuk belum ada.

### 7. Pembelian berhenti sebelum hutang
Tidak ada status/jatuh tempo pembayaran ke vendor, dan `vendor_invoice_no` tidak dicek duplikat — nota vendor yang sama bisa tercatat dua kali tanpa peringatan.

### 8. Detail kecil tapi nyata
- Status DO di daftar dihitung per-DO, di detail dihitung akumulasi semua DO — untuk SO multi-DO labelnya bisa beda.
- Tanggal kirim DO dipaksa hari ini saat buat.
- Di Monitoring, QO basi yang `created_by`-nya kosong diisi fallback hardcode "Fatin".
- Daftar user tanpa login terakhir & status tanda tangan, padahal datanya tersedia.
- Audit log tanpa filter tanggal & export, dan pencariannya hanya mencari di 150–200 baris terbaru.

## Urutan perbaikan yang diusulkan (satu fase UI/UX)

SO dulu (paling bertumpuk, dan jadi fondasi monitoring), lalu Invoice, lalu DO (perbaiki pintu buatnya), terakhir QO (tinggal pisah detail/print + tampilkan hitung mundur validitas). Semua ini murni pemisahan tampilan — skema data, snapshot, dan audit tidak perlu disentuh sama sekali.

Di luar urutan itu, yang perlu diputuskan terpisah: role viewer (butuh keputusan role, bukan sekadar tampilan), penggabungan/penutupan Laporan + Tracking, penyamaan definisi omset, dan menaikkan master Pelanggan/Produk ke standar Vendor (detail page + nonaktifkan, bukan hapus).

## Belum terverifikasi di `dev` — jangan diasumsikan selesai

Hal-hal ini tercatat di era `main` dan **tidak dikonfirmasi ulang** di audit `dev` ini, jadi jangan dianggap gugur:
- Akun **GUEST ber-role admin** masih aktif atau tidak.
- Satu orang dua akun (daris.c dan daris.ops) dan dampaknya ke audit trail `created_by`.
- Duplikat produk lama di data (contoh era `main`: "Pentil Ban Tubeles" dua kali, part code `-` / `----`) — sudah dibersihkan atau belum.

## Lampiran — penilaian lama (`main`, 30 Nov) — SUDAH USANG

Disimpan di sini hanya supaya tidak ada yang mengutipnya lagi tanpa sadar. Jangan dipakai sebagai acuan.

| Modul | Skor lama | Masalah utama saat itu |
|---|---|---|
| Dashboard | 4 | Angka pajangan, tanpa pengecualian |
| QO | 4,5 | Detail = surat, validitas tidak tampil |
| SO | 4,5 | 3 fungsi bertumpuk, hub yang tersembunyi |
| DO | 4 | Tidak ada pintu buat di menunya sendiri |
| Invoice | 5 | Detail = surat, buat via modal orang lain |
| Master Pelanggan | 4,5 | Buku alamat, bukan customer 360 |
| Master Produk | 4 | Duplikat & kode sampah, tanpa cross-reference |
| Laporan + Tracking + KPI | 3,5 | 4 menu tumpang tindih, basis angka ambigu |
| Manajemen User | 3,5 | Tanpa lifecycle, tanpa viewer, akuntabilitas bocor |
| Mesin di baliknya | 7,5 | Bagian terkuat |

Referensi template yang dipakai saat itu: Kanakku (paling mirip alur QO → SO → DO → Invoice → Payment + purchase/vendor, $16, versi Next.js ada), Dreams ERP (alur dokumen quote → order → delivery → invoice, Next.js 16 / Tailwind v4), Sellix (Figma, pipeline pengiriman), Stravix (Figma, ada Activity Log), ERPForAll (GitHub, gratis). Yang tidak akan ada di template mana pun: QO Basi dari `valid_until`, sisa kirim per item, margin per pesanan dari `purchases.so_id`, label CBD/POD, dan uang masuk per customer versi Daris — itu harus custom.
