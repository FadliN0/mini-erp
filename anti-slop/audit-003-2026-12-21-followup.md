# Laporan Tindak Lanjut Audit Mobile & Tablet (`#1 - #7 HIGH`)

- **Referensi Audit:** `anti-slop/audit-003-2026-12-21.md`
- **Tanggal:** 2026-12-21
- **Temuan Disetujui:** Semua HIGH (#1 sampai #7)
- **Temuan Belum Disetujui (Tidak Disentuh):** #8 sampai #12 (MEDIUM & LOW)

---

## Ringkasan Perbaikan (#1 - #7)

1. **[#1] Shell Navigasi Mobile (`app/dashboard/layout.tsx`)**
   - Mengganti `h-screen` ke `h-dvh` agar tidak terpotong address bar browser mobile.
   - Header mobile kini menampilkan judul halaman aktif + grup modul, dengan tombol menu `min-w-[44px] min-h-[44px]` dan `paddingTop: env(safe-area-inset-top)`.
   - Menu mobile diubah menjadi drawer overlay tetap (`fixed inset-0`) dengan backdrop klik-untuk-tutup, penutupan lewat tombol `Escape`, item navigasi `min-h-[44px]`, dan `safe-area-inset-bottom`.

2. **[#2] Fondasi Komponen Bersama (`app/globals.css`, `DataTable.tsx`, `FilterBar.tsx`, `DetailLayout.tsx`, `PrintPreviewToolbar.tsx`)**
   - `app/globals.css`: Menambahkan `@media (pointer: coarse)` untuk target sentuh 44px pada perangkat sentuh dan menaikkan `.btn-icon-mobile` ke `44x44px` di mobile.
   - `components/ui/DataTable.tsx`: Menambahkan tampilan kartu mobile otomatis (`md:hidden`) + prop opsional `renderMobileCard` untuk seluruh tabel daftar, `tabIndex={0}` + `role="region"` pada wrapper tabel desktop, serta tombol pagination `min-w-[44px] min-h-[44px]` di mobile.
   - `components/ui/FilterBar.tsx`: Input pencarian menggunakan `text-base sm:text-sm` (mencegah auto-zoom iOS Safari), tombol clear & reset `min-h-[44px]`, dan tab mendukung navigasi panah keyboard (`ArrowLeft`/`ArrowRight`/`Home`/`End`).
   - `components/ui/DetailLayout.tsx`: Tautan kembali & tab `min-h-[44px]`, navigasi panah keyboard + `role="tabpanel"` + `aria-labelledby`, serta peningkatan kontras hint kartu ke `text-slate-600`.
   - `components/document/PrintPreviewToolbar.tsx`: Stack vertikal rapi di HP, tombol `min-h-[44px]`, dan `safe-area-inset-top`.

3. **[#3] Form Transaksi Multi-Kolom (`QuotationItemRows.tsx`, `CreateQuotationClient.tsx`, `EditQuotationClient.tsx`, `CreateDOClient.tsx`, `CreatePurchaseClient.tsx`)**
   - `QuotationItemRows.tsx` & header Create/Edit QO: Breakpoint grid 12-kolom dinaikkan dari `md:` ke `xl:` agar tablet (768px-1279px) menggunakan layout kartu lega tanpa input terjepit; baris tanggal+MR diubah ke `grid-cols-1 sm:grid-cols-2`.
   - `CreateDOClient.tsx`: Menambahkan tampilan kartu mobile (`md:hidden`) dengan input `Kirim Sekarang` `min-h-[44px]` dan `tabIndex={0}` + `role="region"` di tabel desktop.
   - `CreatePurchaseClient.tsx`: Menambahkan tampilan kartu mobile/tablet (`lg:hidden`) dengan checkbox 20px dalam label `min-h-[44px]` dan input 44px, `flex-wrap` pada baris select SO, `tabIndex={0}` pada tabel desktop, dan box total `w-full sm:w-auto`.

4. **[#4 & #5] Modal Custom & Action Bar Detail SO/Invoice (`QuotationDetailClient.tsx`, `InvoiceClient.tsx`, `InvoiceDetailClient.tsx`, `CustomerFormModal.tsx`, `SalesOrderDetailClient.tsx`)**
   - `QuotationDetailClient.tsx`: Modal Convert ke SO diubah ke `max-h-[90dvh]`, body diberi `overflow-y-auto flex-1`, tombol tutup `44x44px`.
   - `InvoiceClient.tsx`: Modal Bulk Payment kini memiliki tampilan kartu mobile (`sm:hidden`) dengan input nominal `min-h-[44px]` dan `tabIndex={0}` di tabel desktop.
   - `InvoiceDetailClient.tsx`: Dropdown overflow memakai `left-0 sm:left-auto sm:right-0 max-w-[calc(100vw-2rem)]`, modal Payment & Cancel memakai `max-h-[90dvh]`, dan tanggal+referensi Payment memakai `grid-cols-1 sm:grid-cols-2`.
   - `CustomerFormModal.tsx`: Grid 3 kolom yang sempit diubah ke `grid-cols-1 sm:grid-cols-2`, tombol logo/hapus alamat diperbesar.
   - `SalesOrderDetailClient.tsx`: Aksi sekunder & Superadmin dipindahkan ke menu overflow (`MoreVertical`) sehingga action bar tetap ringkas di HP/tablet, dan tabel progress item diberi `tabIndex={0}` + `role="region"`.

5. **[#6] Produk (`SmartPasteProduct.tsx`, `ProductDetailClient.tsx`, `ProductClient.tsx`)**
   - `SmartPasteProduct.tsx`: Header 5 kolom dibungkus container `overflow-x-auto` ber-`tabIndex={0}` agar tidak meluap/terpotong di HP.
   - `ProductDetailClient.tsx`: Tombol hapus subcode diperbesar ke `min-w-[32px] min-h-[32px]` (naik dari 12x12px) dengan focus ring, tabel riwayat penjualan/pembelian diberi `tabIndex={0}` + `role="region"`, dan modal edit memakai `grid-cols-1 sm:grid-cols-2`.
   - `ProductClient.tsx`: Modal edit/tambah produk memakai `grid-cols-1 sm:grid-cols-2`.

6. **[#7] Pusat Laporan (`ReportsClient.tsx`, `ProductsTab.tsx`, `ReportCharts.tsx`)**
   - `ReportsClient.tsx`: Menambahkan pemilih laporan ringkas `<select>` khusus mobile (`md:hidden`) agar konten laporan langsung terlihat tanpa scroll 7 kartu, mengubah filter 5-6 kolom ke `lg:grid-cols-3 xl:grid-cols-5/6`, dan menambahkan `tabIndex={0}` + `role="region"` pada seluruh 10 tabel laporan.
   - `ProductsTab.tsx`: Filter diubah ke `lg:grid-cols-3 xl:grid-cols-6` dan wrapper tabel diberi `tabIndex={0}` + `role="region"`.
   - `ReportCharts.tsx`: `YAxis width` pada `ReceivablesByCustomerBarChart` diperkecil dari `140` ke `104` + `interval="preserveStartEnd"` agar grafik batang tetap lega di HP 320px-360px.

---

## Delivery Gate (Scoped PASS/FAIL Report)

- **Design Read:** Multi-screen ERP mobile & tablet adaptation across H!-Part ERP v2 (Neutral Slate + Blue-600), dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.
- **R-03 PASS:** Navigasi drawer mobile (`h-dvh` + `safe-area-inset`), kartu mobile otomatis pada `DataTable`, kartu mobile khusus pada `CreateDOClient`, `CreatePurchaseClient`, dan Bulk Payment, target sentuh 44px (`@media (pointer: coarse)` + kelas eksplisit), dan grafik/form responsif mulai 320px.
- **R-25 PASS:** Label & hint yang disentuh dinaikkan ke `text-slate-600` / `text-slate-700` (WCAG AA >= 4.5:1).
- **R-26 PASS:** Seluruh kontrol baru (drawer mobile, menu overflow SO, pemilih laporan mobile, kartu mobile, tombol reset/clear/pagination) terhubung ke handler nyata.
- **R-32 PASS:** Drawer mobile mendukung `Escape`, tab pada `FilterBar` dan `DetailLayout` mendukung `ArrowLeft`/`ArrowRight`/`Home`/`End`, dan container tabel scrollable memiliki `tabIndex={0}` + `role="region"`.
- **R-35 PASS:** `npx tsc --noEmit` dan clean `npm run build` selesai dengan exit code 0 (0 error, 0 warning pada seluruh 17 file yang diubah). Uji klik langsung di browser belum dijalankan karena seluruh rute dashboard dilindungi autentikasi Supabase; setiap elemen diverifikasi melalui inspeksi kode dan build produksi.
- **R-39 PASS:** Ikon dekoratif memakai `aria-hidden="true"`, tombol icon-only memiliki `aria-label`, dan kontrol toggle memakai `aria-pressed`/`aria-expanded`.
- **Untouched blocks (outside this edit):** Temuan #8-#12 (MEDIUM & LOW) sengaja tidak disentuh sesuai persetujuan pengguna.
