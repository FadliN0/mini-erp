/**
 * Feature flags aplikasi mini-erp.
 *
 * Modul Vendor & Pembelian (serta turunan Harga Beli & Margin) dinonaktifkan
 * secara default sampai siap tayang di produksi.
 * Untuk mengaktifkan di Vercel / environment lokal, set:
 *   NEXT_PUBLIC_ENABLE_PURCHASING=true
 */
export const IS_PURCHASING_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_PURCHASING === 'true';
