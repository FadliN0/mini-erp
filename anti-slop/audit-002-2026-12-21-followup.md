# Laporan Tindak Lanjut Audit: `MonitoringClient.tsx` & `MonitoringCharts.tsx`

- **Referensi Audit:** `anti-slop/audit-002-2026-12-21.md`
- **Tanggal:** 2026-12-21
- **Temuan Disetujui:** Semua (#1 sampai #13)
- **File Diubah / Ditambahkan:**
  - `app/dashboard/monitoring/MonitoringClient.tsx`
  - `app/dashboard/monitoring/tabs/shared.tsx`
  - `app/dashboard/monitoring/tabs/OrdersTab.tsx`
  - `app/dashboard/monitoring/tabs/MarginTab.tsx`
  - `app/dashboard/monitoring/tabs/QuotationsTab.tsx`
  - `app/dashboard/monitoring/tabs/PiutangTab.tsx`
  - `components/MonitoringCharts.tsx`

---

## Ringkasan Perbaikan (#1 - #13)

1. **[R-02]** Seluruh karakter em dash (`—`) di teks UI dan komentar diganti dengan `-` atau tanda baca standar.
2. **[R-25]** Semua label `text-slate-400` pada KPI, tabel, meta baris, dan grafik (`Total SO`, persentase donut, label nilai QO) dinaikkan ke `text-slate-600` / `text-slate-700` (WCAG AA >= 4.5:1).
3. **[R-32]** `role="tablist"` diberi `aria-label`, setiap tab diberi `id`, roving `tabIndex`, serta navigasi keyboard (`ArrowLeft`, `ArrowRight`, `Home`, `End` + `scrollIntoView`), konten dibungkus `role="tabpanel"` + `aria-labelledby`, dan container scrollable pada rincian backorder serta tabel agregat margin diberi `tabIndex={0}` + `role="region"`.
4. **[R-39]** Tombol expand backorder diberi `aria-label` kontekstual per nomor SO, tombol toggle dan kartu antrean tindak lanjut diberi `aria-pressed`, dan seluruh ikon Lucide dekoratif diberi `aria-hidden="true"`.
5. **[R-03]** Tombol expand backorder (`min-w-[44px] min-h-[44px]`), tab (`min-h-[44px]`), kartu antrean, legend interaktif donut (`min-h-[44px]`), dan kontrol filter diperbesar agar nyaman disentuh di mobile.
6. **[R-01 / R-14 / C-3]** 4 kartu KPI terpisah diringkas menjadi 1 strip KPI terpadu (`divide-x`), dan 6 pengecualian dijadikan **Antrean Tindak Lanjut** dengan total item perlu dicek serta pembedaan visual antara item mendesak dan item bernilai nol.
7. **[R-26 / C-2 / UX]** Status pada `OrderStatusDonutChart` (irisan donut dan legend) kini dapat diklik untuk langsung memfilter tabel Pesanan; batang bulan pada `MarginByMonthChart` dan baris bulan pada tabel Agregat Margin per Bulan juga dapat diklik untuk langsung memfilter detail Margin SO.
8. **[C-2 / UX]** Pencarian cepat customer/nomor dokumen ditambahkan pada tab `Margin Pesanan`, `Quotation Expired`, `Quotation Lost`, dan `Piutang & Aging`.
9. **[UX / Navigasi]** Perubahan tab dan filter alert otomatis disinkronkan ke query URL (`?tab=...&alert=...` via `window.history.replaceState`), dan klik kartu pada Antrean Tindak Lanjut menggulir halus ke panel kerja (menghormati `prefers-reduced-motion`).
10. **[R-06 / R-09]** Istilah teknis `valid_until` diganti dengan "tanggal berlaku", dan gaya heading `OrderStatusDonutChart` disamakan dengan `MarginByMonthChart`.
11. **[Vercel React Best Practices: `bundle-dynamic-imports` & Modularisasi]** `MonitoringClient.tsx` dipecah menjadi 5 modul tab memoized (`OrdersTab`, `MarginTab`, `StaleQuotationsTab`, `LostQuotationsTab`, `PiutangTab`), dan `MarginByMonthChart` serta `AgingStackedBar` dimuat dinamis lewat `next/dynamic` dengan loading skeleton.
12. **[Vercel React Best Practices: `rerender-derived-state` & `rendering-conditional-render`]** `orderColumns` tidak lagi bergantung pada `expandedSoIds` (memakai ref agar tidak membangun ulang array kolom saat expand baris), dan conditional render memakai ternary eksplisit.
13. **[R-12 / R-11 / Chart UX]** Legend `OrderStatusDonutChart` dibersihkan dari kotak bersarang berborder, dan `MarginByMonthChart` menampilkan ringkasan Omset, Total Margin, serta Rata-rata % Margin periode di header grafik.

---

## Delivery Gate (Scoped PASS/FAIL Report)

- **Design Read:** Reading this as: executive operational monitoring dashboard for Atasan & Superadmin, in the H!-Part ERP Corporate Trust style (Neutral Slate + Blue-600 + semantic status accents), dial **ENERGY 1 / RHYTHM 2 / MOTION 1**.

### Block 1: Hard Gate
- **R-02 PASS:** Tidak ada em dash (`—`) pada `MonitoringClient.tsx`, modul `tabs/*`, maupun `MonitoringCharts.tsx`.
- **R-03 PASS:** Target sentuh `min-h-[44px]` pada tombol expand, tab, kartu antrean, dan legend interaktif; layout grid responsif dari mobile hingga desktop tanpa overflow halaman.
- **R-25 PASS:** Label teks dan angka persentase menggunakan `text-slate-600` / `text-slate-700` / `text-slate-900` (kontras >= 4.5:1).
- **R-26 PASS:** Seluruh tombol aksi, kartu antrean, tab, filter, legend donut, batang chart margin, baris agregat bulan, dan tombol reset menjalankan aksi nyata.
- **R-27 PASS:** Setiap tabel dan grafik memiliki empty state yang informatif, serta dynamic chart memiliki loading skeleton `.skeleton-block`.
- **R-32 PASS:** Tabs mendukung navigasi keyboard penuh (`ArrowLeft`/`ArrowRight`/`Home`/`End` + roving `tabIndex`), `role="tabpanel"` terhubung ke `aria-labelledby`, dan container tabel scrollable memiliki `tabIndex={0}` + `focus-visible:ring-2`.
- **R-35 PASS:** `npx tsc --noEmit` dan clean `npm run build` selesai dengan exit code 0 (0 error, 0 warning pada file yang diubah; `/dashboard/monitoring` First Load JS 267 kB). Klik langsung di browser belum dijalankan karena halaman dilindungi sesi Atasan/Superadmin Supabase; seluruh kontrol diverifikasi melalui inspeksi kode dan build produksi.
- **R-39 PASS:** Semua ikon dekoratif memakai `aria-hidden="true"`, tombol expand dan tautan `Buka QO` memiliki `aria-label` kontekstual, toggle memakai `aria-pressed`, dan scroll otomatis menghormati `prefers-reduced-motion`.

### Block 2: Purpose-Gate & Block 3-4: Liveliness & Quality Locks
- **R-01, R-06, R-09, R-11, R-12, R-14, R-19, R-29, C-1..C-4 PASS:** Hierarki jelas (strip KPI terpadu -> Antrean Tindak Lanjut -> Workspace Tab), palet konsisten, tidak ada kotak bersarang berlebih pada legend chart, dan motion terbatas pada hover/fokus serta smooth scroll yang menghormati preferensi OS.
- **Untouched blocks (outside this edit):** R-04, R-05, R-07, R-08, R-10, R-13, R-15, R-16, R-17, R-18, R-20, R-21, R-22, R-23, R-24, R-28, R-30, R-33, R-34, R-36, R-37, R-38, R-40 (N/A untuk refactor halaman monitoring ini).
