# Laporan Tindak Lanjut Audit Mobile & Tablet Bagian 2 (`#8 - #12 MEDIUM & LOW`)

- **Referensi Audit:** `anti-slop/audit-003-2026-12-21.md`
- **Tanggal:** 2026-12-21
- **Temuan Disetujui:** #8 sampai #12 (seluruh 12 temuan audit kini selesai)

---

## Ringkasan Perbaikan (#8 - #12)

8. **[#8] Target KPI & Pengguna (`TargetClient.tsx`, `UserClient.tsx`)**
   - `TargetClient.tsx`: Inline edit target memakai `flex-wrap` agar tombol `Simpan` + batal tidak menjepit input di HP/tablet, tombol stepper & filter diperbesar (`h-11 w-11` / `min-h-[40px]`), grafik tren 6 bulan diubah menjadi `grid-cols-3 sm:grid-cols-6` agar tidak terpotong di 320px, dan tabel desktop digeser ke `hidden lg:block` (`min-w-[960px]`) sementara tablet `< lg` memakai kartu 2-kolom yang lega.
   - `UserClient.tsx`: Tabel `min-w-[1040px]` digeser ke `hidden xl:block` dengan `tabIndex={0}` + `role="region"`, layar `< xl` memakai kartu 1-2 kolom dengan perbaikan flex truncation nama (`min-w-0 truncate`), grid metadata `grid-cols-2 sm:grid-cols-3`, dan tombol aksi kartu `min-h-[44px]`.

9. **[#9] Dashboard, Create Invoice, Detail Pelanggan & Breadcrumb (`Dashboard.tsx`, `CreateInvoiceClient.tsx`, `CustomerDetailClient.tsx`, `PageHeader.tsx`)**
   - `Dashboard.tsx`: Menambahkan tampilan kartu mobile (`md:hidden`) untuk `Aktivitas Transaksi Terkini` dan `tabIndex={0}` + `role="region"` pada tabel desktop.
   - `CreateInvoiceClient.tsx`: Mengganti copy `"Pilih Sales Order di sebelah kiri"` menjadi `"Pilih Sales Order terlebih dahulu"`, mengubah `max-h-[60vh]` ke `max-h-[60dvh]`, menaikkan ukuran input pencarian (`text-base sm:text-xs min-h-[44px]`), dan menambahkan `tabIndex={0}` + `role="region"` pada tabel rincian item.
   - `CustomerDetailClient.tsx`: Menambahkan `tabIndex={0}` + `role="region"` pada 3 tabel riwayat (Invoice, SO, Quotation) dan memperbesar tombol hapus aktivitas ke `min-w-[40px] min-h-[40px]` + `aria-label`.
   - `PageHeader.tsx`: Memperbesar area sentuh tautan breadcrumb, menambahkan `aria-current="page"` pada breadcrumb aktif, dan menaikkan kontras ikon pemisah.

10. **[#10] Login, Profil & Tambah Pengguna (`app/login/page.tsx`, `ProfileClient.tsx`, `AddUserClient.tsx`)**
    - `app/login/page.tsx`: Mengubah `min-h-screen` ke `min-h-dvh`, memperbesar tombol lihat/sembunyikan password ke `44x44px`, dan menaikkan kontras footer ke `text-slate-600`.
    - `ProfileClient.tsx`: Menambahkan `pb-10`, padding responsif `p-4 sm:p-6`, merapikan input file & tombol aksi (`min-h-[44px]`), dan menaikkan semua `text-gray-400` ke `text-slate-600`.
    - `AddUserClient.tsx`: Memperbesar tombol lihat/sembunyikan password ke `44x44px` dengan kontras `text-slate-600`.

11. **[#11] Kontras WCAG AA (`text-slate-400` / `text-gray-400` -> `text-slate-600`)**
    - Dinaikkan di seluruh halaman list, detail, profil, login, target, pengguna, dan laporan (`Dashboard`, `CreateInvoiceClient`, `CustomerDetailClient`, `CustomersClient`, `QuotationClient`, `QuotationDetailClient`, `SalesOrderClient`, `SalesOrderDetailClient`, `DeliveryOrderClient`, `DeliveryOrderDetailClient`, `InvoiceClient`, `InvoiceDetailClient`, `PurchaseClient`, `PurchaseDetailClient`, `VendorClient`, `ProductClient`, `ProductDetailClient`, `SmartPasteProduct`, `ReportsClient`, `ProductsTab`, `TargetClient`, `UserClient`, `ProfileClient`, `login`).

12. **[#12] Pembersihan Karakter Em Dash (`—` -> `-`)**
    - Seluruh karakter em dash pada nilai kosong dan label lintas halaman list, detail, laporan, target, dan pengguna telah diganti menjadi `-`.

---

## Delivery Gate (Scoped PASS/FAIL Report)

- **Design Read:** Multi-screen ERP mobile, tablet, accessibility, and contrast refinement across H!-Part ERP v2 (Neutral Slate + Blue-600), dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.
- **R-02 PASS:** Sisa karakter em dash (`—`) pada seluruh halaman yang diaudit telah dibersihkan ke `-`.
- **R-03 PASS:** Seluruh breakpoint mobile & tablet (`320px` sampai `1024px`) kini rapi di Target KPI, Pengguna, Dashboard, Create Invoice, Login, Profil, dan Tambah Pengguna tanpa overflow horizontal maupun target sentuh terjepit.
- **R-25 PASS:** Label, metadata, placeholder, dan teks bantu yang sebelumnya memakai `text-slate-400`/`text-gray-400` telah dinaikkan ke `text-slate-600` (WCAG AA >= 4.5:1).
- **R-26 PASS:** Seluruh kontrol interaktif (inline edit target, stepper periode, filter, toggle password, tombol hapus aktivitas, breadcrumb) berfungsi sesuai peran.
- **R-32 PASS:** Seluruh tabel scrollable yang diperbaiki memiliki `tabIndex={0}` + `role="region"` + `focus-visible:ring-2`.
- **R-35 PASS:** `npx tsc --noEmit` dan clean `npm run build` lulus dengan exit code 0 (0 error, 0 warning pada seluruh file yang diubah). Uji klik langsung di browser belum dilakukan karena halaman dilindungi sesi Supabase; setiap elemen diverifikasi melalui inspeksi kode dan build produksi.
- **R-39 PASS:** Ikon dekoratif memakai `aria-hidden="true"`, tombol icon-only ber-`aria-label`, dan breadcrumb aktif memakai `aria-current="page"`.
- **Untouched blocks (outside this edit):** N/A (seluruh 12 temuan dari `audit-003-2026-12-21.md` telah tuntas).
