import { test, expect } from "@playwright/test";

// Smoke test baca-saja: memastikan halaman-halaman utama bisa dibuka setelah
// login dan judulnya tampil. Tidak membuat/mengubah data apa pun.

const pages: { path: string; heading: string | RegExp }[] = [
  { path: "/dashboard", heading: /selamat/i },
  { path: "/dashboard/quotations", heading: "Dokumen Quotation" },
  { path: "/dashboard/sales-orders", heading: "Sales Order (SO)" },
  { path: "/dashboard/delivery-orders", heading: "Surat Jalan (Delivery Order)" },
  { path: "/dashboard/invoices", heading: "Tagihan (Invoices)" },
  { path: "/dashboard/products", heading: "Master Data Produk" },
  { path: "/dashboard/customers", heading: "Master Pelanggan" },
  { path: "/dashboard/reports", heading: "Pusat Laporan Eksekutif" },
  { path: "/dashboard/tracking", heading: "Tracking Dokumen Operasional" },
  { path: "/dashboard/profile", heading: "Profil Saya" },
];

test.describe("halaman utama (sudah login)", () => {
  for (const { path, heading } of pages) {
    test(`membuka ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    });
  }
});

test.describe("dashboard & Fase A (SO tanpa nominal)", () => {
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

  test("cetakan detail SO tampil sebagai form cek barang tanpa nominal", async ({
    page,
  }) => {
    await page.goto("/dashboard/sales-orders");
    const firstDetailLink = page
      .locator('a[href^="/dashboard/sales-orders/"]')
      .first();
    if ((await firstDetailLink.count()) === 0) {
      test.skip(true, "Belum ada dokumen SO untuk diuji");
    }

    await firstDetailLink.click();
    await expect(page).toHaveURL(/\/dashboard\/sales-orders\/.+/);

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
      const searchInput = page.locator('input[type="text"]').first();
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
