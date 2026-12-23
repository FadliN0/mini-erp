import { test, expect } from "@playwright/test";

// Smoke test baca-saja: memastikan halaman-halaman utama bisa dibuka setelah
// login dan judulnya tampil. Tidak membuat/mengubah data apa pun.

const pages: { path: string; heading: string | RegExp }[] = [
  { path: "/dashboard", heading: /selamat|dashboard/i },
  { path: "/dashboard/monitoring", heading: /monitoring/i },
  { path: "/dashboard/quotations", heading: /quotation|penawaran/i },
  { path: "/dashboard/sales-orders", heading: /sales order/i },
  { path: "/dashboard/delivery-orders", heading: /surat jalan|delivery order/i },
  { path: "/dashboard/invoices", heading: /tagihan|invoice/i },
  { path: "/dashboard/vendors", heading: /vendor/i },
  { path: "/dashboard/purchases", heading: /pembelian/i },
  { path: "/dashboard/products", heading: /produk/i },
  { path: "/dashboard/customers", heading: /pelanggan/i },
  { path: "/dashboard/reports", heading: /laporan/i },
  { path: "/dashboard/profile", heading: /profil/i },
];

test.describe("halaman utama v2.0.0 (sudah login)", () => {
  for (const { path, heading } of pages) {
    test(`membuka ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
    });
  }

  test("/dashboard/tracking diarahkan ke /dashboard/monitoring (Fase 5)", async ({
    page,
  }) => {
    await page.goto("/dashboard/tracking");
    await expect(page).toHaveURL(/\/dashboard\/monitoring/);
  });
});

test.describe("dashboard, Fase A & Fase 2 (SO tanpa nominal di pratinjau cetak)", () => {
  test("kartu Dashboard SO Belum Dikirim mengarah ke daftar SO terfilter", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    const card = page.getByRole("link", { name: /SO Belum Dikirim/i });
    await expect(card).toBeVisible();
    await card.click();

    await expect(page).toHaveURL(/\/dashboard\/sales-orders\?kirim=belum/);
    await expect(
      page.getByLabel("Filter Status Pengiriman"),
    ).toHaveValue("belum");

    // Bersihkan filter setelah uji agar tidak memengaruhi test lain
    await page.getByRole("button", { name: "Reset Filter" }).click();
    await expect(page).toHaveURL(/\/dashboard\/sales-orders$/);
  });

  test("pratinjau cetak detail SO (?print=1) tampil sebagai form cek barang tanpa nominal", async ({
    page,
  }) => {
    await page.goto("/dashboard/sales-orders");
    const firstDetailLink = page
      .locator('a[href^="/dashboard/sales-orders/"]')
      .first();
    if ((await firstDetailLink.count()) === 0) {
      test.skip(true, "Belum ada dokumen SO untuk diuji");
    }

    const href = await firstDetailLink.getAttribute("href");
    await page.goto(`${href}?print=1`);
    await expect(page).toHaveURL(/\/dashboard\/sales-orders\/.+\?print=1/);

    await expect(
      page.getByRole("columnheader", { name: "Qty Diterima" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Cek / Keterangan" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Unit Price" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("columnheader", { name: "Total (IDR)" }),
    ).toHaveCount(0);
    await expect(page.getByText("GRAND TOTAL")).toHaveCount(0);
  });
});

test.describe("Req Januari & Delivery-Only (baca-saja)", () => {
  test("daftar QO & Monitoring tidak menyisakan teks Basi (rename Expired/Lost)", async ({
    page,
  }) => {
    await page.goto("/dashboard/quotations");
    await expect(page.getByText(/\bBasi\b/)).toHaveCount(0);

    await page.goto("/dashboard/monitoring");
    await expect(page.getByText(/\bBasi\b/)).toHaveCount(0);
  });

  test("daftar SO mendukung filter Penagihan Tidak Ditagih (Delivery-Only)", async ({
    page,
  }) => {
    await page.goto("/dashboard/sales-orders");
    await page.getByLabel("Filter Status Penagihan").selectOption("tidak_ditagih");
    await expect(page).toHaveURL(/tagih=tidak_ditagih/);

    await page.getByRole("button", { name: "Reset Filter" }).click();
    await expect(page).toHaveURL(/\/dashboard\/sales-orders$/);
  });

  test("pintu buat invoice (/dashboard/invoices/create) dapat diakses (Fase 3)", async ({
    page,
  }) => {
    await page.goto("/dashboard/invoices/create");
    await expect(page).toHaveURL(/\/dashboard\/invoices\/create/);
  });
});

test.describe("Fase A2 (filter persisten)", () => {
  test("filter SO bertahan saat reload, kembali via sidebar, dan bersih saat Reset", async ({
    page,
  }) => {
    await page.goto("/dashboard/sales-orders");

    await page.getByLabel("Filter Status Pengiriman").selectOption("belum");
    await page.getByLabel("Filter Status Penagihan").selectOption("belum");
    await expect(page).toHaveURL(/kirim=belum/);
    await expect(page).toHaveURL(/tagih=belum/);

    // Reload mempertahankan filter
    await page.reload();
    await expect(page.getByLabel("Filter Status Pengiriman")).toHaveValue("belum");
    await expect(page.getByLabel("Filter Status Penagihan")).toHaveValue("belum");

    // Buka halaman lain lalu kembali tanpa query params (simulasi klik sidebar)
    await page.goto("/dashboard");
    await page.goto("/dashboard/sales-orders");
    await expect(page).toHaveURL(/kirim=belum/);
    await expect(page.getByLabel("Filter Status Pengiriman")).toHaveValue("belum");
    await expect(page.getByLabel("Filter Status Penagihan")).toHaveValue("belum");

    // Reset Filter membersihkan URL & state
    await page.getByRole("button", { name: "Reset Filter" }).click();
    await expect(page).toHaveURL(/\/dashboard\/sales-orders$/);
    await expect(page.getByLabel("Filter Status Pengiriman")).toHaveValue("");
    await expect(page.getByLabel("Filter Status Penagihan")).toHaveValue("");
  });

  test("filter QO, DO, dan Invoice mendukung persistensi & Reset Filter", async ({
    page,
  }) => {
    for (const path of [
      "/dashboard/quotations",
      "/dashboard/delivery-orders",
      "/dashboard/invoices",
    ]) {
      await page.goto(path);
      const searchInput = page.locator('input[type="search"]').first();
      await searchInput.fill("TEST-FILTER");
      await expect(page).toHaveURL(/q=TEST-FILTER/);

      await page.goto("/dashboard");
      await page.goto(path);
      await expect(page).toHaveURL(/q=TEST-FILTER/);
      await expect(searchInput).toHaveValue("TEST-FILTER");

      await page.getByRole("button", { name: "Reset Filter" }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(searchInput).toHaveValue("");
    }
  });
});

test.describe("tanpa login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("dashboard mengarahkan ke halaman login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("button", { name: "Masuk ke Dashboard" }),
    ).toBeVisible();
  });

  test("profile mengarahkan ke halaman login", async ({ page }) => {
    await page.goto("/dashboard/profile");
    await expect(page).toHaveURL(/\/login$/);
  });
});
