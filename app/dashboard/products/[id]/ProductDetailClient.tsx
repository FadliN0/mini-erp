'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Calendar,
  FileText,
  Package,
  Pencil,
  Plus,
  Power,
  ShoppingBag,
  Tag,
  Trash2,
} from 'lucide-react';
import type { Tables } from '@/lib/database.types';
import DetailLayout, {
  type DetailSummaryCard,
  type DetailTabItem,
} from '@/components/ui/DetailLayout';
import Modal from '@/components/ui/Modal';
import CurrencyInput from '@/components/ui/CurrencyInput';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import EmptyState from '@/components/ui/EmptyState';
import {
  SalesOrderStatusBadge,
  StatusBadge,
} from '@/components/ui/status-badges';
import { useToast } from '@/components/ui/Alert';
import { fmtDateID, fmtRp } from '@/lib/format';
import { getErrorMessage } from '@/lib/errors';
import {
  addProductSubcodeAction,
  deleteProductSubcodeAction,
  toggleProductActiveAction,
  updateProductAction,
} from '../actions';

export type ProductPurchaseHistoryRow = {
  id: string;
  purchase_id: string;
  purchase_date: string;
  created_at: string;
  vendor_id: string | null;
  vendor_name: string;
  vendor_invoice_no: string | null;
  so_id: string | null;
  so_number: string | null;
  qty: number;
  unit_price: number;
  total_price: number;
};

export type ProductSalesHistoryRow = {
  id: string;
  so_id: string;
  so_number: string;
  po_number: string | null;
  status: string | null;
  so_date: string;
  customer_id: string | null;
  customer_name: string;
  customer_logo_path: string | null;
  qty: number;
  unit_price: number;
  discount: number;
  total_price: number;
};

type Props = {
  product: Tables<'products'>;
  userRole: string | null;
  initialSubcodes: Tables<'product_subcodes'>[];
  purchaseHistory: ProductPurchaseHistoryRow[];
  salesHistory: ProductSalesHistoryRow[];
};

export default function ProductDetailClient({
  product,
  userRole,
  initialSubcodes,
  purchaseHistory,
  salesHistory,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const canMutate = userRole === 'admin' || userRole === 'superadmin';

  const [subcodes, setSubcodes] =
    useState<Tables<'product_subcodes'>[]>(initialSubcodes);
  const [newSubcode, setNewSubcode] = useState('');
  const [isAddingSubcode, setIsAddingSubcode] = useState(false);
  const [deletingSubcodeId, setDeletingSubcodeId] = useState<string | null>(
    null,
  );

  const handleAddSubcode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSubcode.trim();
    if (!cleaned) return;
    setIsAddingSubcode(true);
    try {
      const res = await addProductSubcodeAction(product.id, cleaned);
      if (!res.success) throw new Error(res.error);
      setSubcodes((prev) =>
        [...prev, res.data].sort((a, b) => a.sub_code.localeCompare(b.sub_code)),
      );
      setNewSubcode('');
      toast.success(`Subcode "${res.data.sub_code}" berhasil ditambahkan.`);
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal menambah subcode');
    } finally {
      setIsAddingSubcode(false);
    }
  };

  const handleDeleteSubcode = async (sc: Tables<'product_subcodes'>) => {
    if (
      !window.confirm(
        `Hapus subcode "${sc.sub_code}" dari produk ${product.part_code}?\nDokumen transaksi lama yang sudah memakai subcode ini tetap utuh.`,
      )
    ) {
      return;
    }
    setDeletingSubcodeId(sc.id);
    try {
      const res = await deleteProductSubcodeAction(sc.id, product.id);
      if (!res.success) throw new Error(res.error);
      setSubcodes((prev) => prev.filter((item) => item.id !== sc.id));
      toast.success(`Subcode "${sc.sub_code}" dihapus.`);
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal menghapus subcode');
    } finally {
      setDeletingSubcodeId(null);
    }
  };

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [formData, setFormData] = useState({
    part_code: product.part_code || '',
    part_name: product.part_name || '',
    unit: product.unit || 'PCS',
    price: Number(product.price || 0),
    remark: product.remark || '',
  });

  const latestPurchase = purchaseHistory[0] ?? null;

  const activeSales = salesHistory.filter((s) => {
    const st = (s.status ?? '').toLowerCase();
    return st !== 'cancelled' && st !== 'canceled';
  });
  const totalQtySold = activeSales.reduce((acc, r) => acc + r.qty, 0);
  const totalQtyBought = purchaseHistory.reduce((acc, r) => acc + r.qty, 0);

  const marginPerUnit =
    latestPurchase !== null
      ? Number(product.price || 0) - latestPurchase.unit_price
      : null;
  const marginPct =
    marginPerUnit !== null && Number(product.price || 0) > 0
      ? (marginPerUnit / Number(product.price)) * 100
      : null;

  const openEdit = () => {
    setFormData({
      part_code: product.part_code || '',
      part_name: product.part_name || '',
      unit: product.unit || 'PCS',
      price: Number(product.price || 0),
      remark: product.remark || '',
    });
    setIsEditOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await updateProductAction(product.id, formData);
      if (!res.success) throw new Error(res.error);
      setIsEditOpen(false);
      toast.success('Data produk berhasil diperbarui.');
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async () => {
    const nextActive = !product.is_active;
    const verb = nextActive ? 'mengaktifkan' : 'menonaktifkan';
    if (
      !window.confirm(
        `Yakin ingin ${verb} produk "${product.part_code} - ${product.part_name}"?${
          !nextActive
            ? '\nProduk nonaktif tidak akan muncul di pilihan form dokumen baru, namun riwayat transaksi lama tetap utuh.'
            : ''
        }`,
      )
    ) {
      return;
    }

    setIsToggling(true);
    try {
      const res = await toggleProductActiveAction(product.id, nextActive);
      if (!res.success) throw new Error(res.error);
      toast.success(
        `Produk berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      );
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal');
    } finally {
      setIsToggling(false);
    }
  };

  const statusBadge = product.is_active ? (
    <StatusBadge tone="success" dot>
      Aktif
    </StatusBadge>
  ) : (
    <StatusBadge tone="neutral" dot>
      Nonaktif
    </StatusBadge>
  );

  const summaryCards: DetailSummaryCard[] = [
    {
      label: 'Harga Jual Patokan (Base)',
      value: fmtRp(Number(product.price || 0)),
      hint: `Satuan: ${product.unit}`,
      tone: 'accent',
    },
    {
      label: 'Harga Beli Terakhir',
      value: latestPurchase ? fmtRp(latestPurchase.unit_price) : '-',
      hint: latestPurchase
        ? `${latestPurchase.vendor_name} · ${fmtDateID(latestPurchase.purchase_date)}`
        : 'Belum ada transaksi pembelian tercatat',
    },
    {
      label: 'Selisih Patokan vs Beli',
      value:
        marginPerUnit !== null
          ? `${fmtRp(marginPerUnit)}${marginPct !== null ? ` (${marginPct.toFixed(1)}%)` : ''}`
          : '-',
      hint:
        marginPerUnit !== null
          ? 'Berdasarkan Base Price vs harga beli terakhir'
          : 'Data beli belum tersedia',
      tone:
        marginPerUnit === null
          ? 'default'
          : marginPerUnit >= 0
            ? 'success'
            : 'danger',
    },
    {
      label: 'Pergerakan Transaksi',
      value: `${activeSales.length} Jual · ${purchaseHistory.length} Beli`,
      hint: `Qty terjual: ${totalQtySold} ${product.unit} · Dibeli: ${totalQtyBought} ${product.unit}`,
    },
  ];

  const overviewTab = (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Spesifikasi Master Produk */}
      <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Informasi Master Produk
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <Tag className="w-3.5 h-3.5" />
              Part Code / Number
            </span>
            <p className="font-mono font-bold text-blue-700 mt-1">
              {product.part_code}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <Package className="w-3.5 h-3.5" />
              Satuan (Unit)
            </span>
            <p className="font-semibold text-slate-800 mt-1">{product.unit}</p>
          </div>
          <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 block">
              Deskripsi / Nama Part
            </span>
            <p className="font-semibold text-slate-800 mt-1">
              {product.part_name}
            </p>
          </div>
          <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 block">
              Default Remark / Brand / Keterangan
            </span>
            <p className="text-slate-700 mt-1">{product.remark || '-'}</p>
          </div>
        </div>

        {/* Subcode / Cross-Reference Produk */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Subcode / Cross-Reference ({subcodes.length})
              </h3>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Daftar kode referensi alternatif yang dapat dipilih saat membuat
                Quotation.
              </p>
            </div>
          </div>

          {canMutate && (
            <form onSubmit={handleAddSubcode} className="flex items-center gap-2">
              <input
                type="text"
                value={newSubcode}
                onChange={(e) => setNewSubcode(e.target.value)}
                placeholder="Tambah subcode baru (mis. 1R-0716 / P550596)..."
                className="input-modern text-xs py-1.5 flex-1 font-mono"
                disabled={isAddingSubcode}
              />
              <button
                type="submit"
                disabled={isAddingSubcode || !newSubcode.trim()}
                className="btn-primary text-xs py-1.5 px-3 shrink-0 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAddingSubcode ? 'Menyimpan...' : 'Tambah'}
              </button>
            </form>
          )}

          {subcodes.length === 0 ? (
            <p className="text-xs text-slate-600 italic">
              Belum ada subcode terdaftar untuk produk ini.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {subcodes.map((sc) => (
                <span
                  key={sc.id}
                  className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 text-slate-800 pl-2.5 pr-1 py-0.5 rounded-lg font-mono text-xs font-semibold"
                >
                  <span>{sc.sub_code}</span>
                  {canMutate && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSubcode(sc)}
                      disabled={deletingSubcodeId === sc.id}
                      className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-md text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      title={`Hapus subcode ${sc.sub_code}`}
                      aria-label={`Hapus subcode ${sc.sub_code}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Kartu Harga Beli Terakhir */}
      <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Referensi Pembelian Terakhir
          </h2>
          {latestPurchase && (
            <Link
              href={`/dashboard/purchases/${latestPurchase.purchase_id}`}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Lihat Nota →
            </Link>
          )}
        </div>

        {!latestPurchase ? (
          <EmptyState
            icon={<ShoppingBag className="w-5 h-5" />}
            title="Belum pernah dibeli"
            description="Harga beli terakhir akan otomatis terisi setelah transaksi pembelian produk ini dicatat."
          />
        ) : (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Harga Beli Satuan Terakhir
              </span>
              <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {fmtRp(latestPurchase.unit_price)}{' '}
                <span className="text-xs font-medium text-slate-500">
                  / {product.unit}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  Vendor
                </span>
                {latestPurchase.vendor_id ? (
                  <Link
                    href={`/dashboard/vendors/${latestPurchase.vendor_id}`}
                    className="font-semibold text-blue-600 hover:text-blue-700 mt-1 block"
                  >
                    {latestPurchase.vendor_name}
                  </Link>
                ) : (
                  <p className="font-semibold text-slate-800 mt-1">
                    {latestPurchase.vendor_name}
                  </p>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Tanggal Beli
                </span>
                <p className="font-semibold text-slate-800 mt-1">
                  {fmtDateID(latestPurchase.purchase_date)}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" />
                  No. Invoice Vendor
                </span>
                <p className="font-mono font-semibold text-slate-700 mt-1">
                  {latestPurchase.vendor_invoice_no || '-'}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 block">
                  Qty &amp; Ref. SO
                </span>
                <p className="font-semibold text-slate-800 mt-1 tabular-nums">
                  {latestPurchase.qty} {product.unit}
                  {latestPurchase.so_id && latestPurchase.so_number && (
                    <>
                      {' · '}
                      <Link
                        href={`/dashboard/sales-orders/${latestPurchase.so_id}`}
                        className="font-mono text-blue-600 hover:text-blue-700"
                      >
                        {latestPurchase.so_number}
                      </Link>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const salesHistoryTab = (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Riwayat Penjualan (Sales Order)
          </h3>
          <p className="text-[11px] text-slate-600">
            Diurutkan dari tanggal pesanan terbaru.
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums">
          {salesHistory.length} transaksi
        </span>
      </div>

      {salesHistory.length === 0 ? (
        <div className="p-8">
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="Belum ada riwayat penjualan"
            description="Produk ini belum pernah masuk ke dokumen Sales Order."
          />
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Riwayat penjualan produk"
          className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
        >
          <table className="w-full text-left text-xs border-collapse min-w-[760px]">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  Tanggal
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  No. SO / PO
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  Pelanggan
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                  Qty
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                  Harga Jual
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                  Subtotal
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-center">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {salesHistory.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                    {row.so_date ? fmtDateID(row.so_date) : '-'}
                  </td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <Link
                      href={`/dashboard/sales-orders/${row.so_id}`}
                      className="font-mono font-semibold text-blue-600 hover:text-blue-700"
                    >
                      {row.so_number}
                    </Link>
                    {row.po_number && (
                      <div className="text-[11px] text-slate-600">
                        PO: {row.po_number}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CustomerAvatar
                        companyName={row.customer_name}
                        logoPath={row.customer_logo_path}
                        size="list"
                      />
                      {row.customer_id ? (
                        <Link
                          href={`/dashboard/customers/${row.customer_id}`}
                          className="font-semibold text-slate-800 hover:text-blue-600 truncate max-w-[240px]"
                        >
                          {row.customer_name}
                        </Link>
                      ) : (
                        <span className="font-semibold text-slate-800 truncate max-w-[240px]">
                          {row.customer_name}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                    {row.qty} {product.unit}
                  </td>
                  <td className="px-3.5 py-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {fmtRp(row.unit_price)}
                    {row.discount > 0 && (
                      <span className="block text-[11px] text-amber-600">
                        Disc {row.discount}%
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {fmtRp(row.total_price)}
                  </td>
                  <td className="px-3.5 py-2.5 text-center">
                    <SalesOrderStatusBadge
                      status={row.status}
                      hasInvoice={false}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const purchaseHistoryTab = (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Riwayat Pembelian dari Vendor
          </h3>
          <p className="text-[11px] text-slate-600">
            Diurutkan dari tanggal pembelian terbaru.
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums">
          {purchaseHistory.length} transaksi
        </span>
      </div>

      {purchaseHistory.length === 0 ? (
        <div className="p-8">
          <EmptyState
            icon={<ShoppingBag className="w-5 h-5" />}
            title="Belum ada riwayat pembelian"
            description="Produk ini belum pernah dicatat pada transaksi pembelian vendor."
          />
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Riwayat pembelian produk"
          className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
        >
          <table className="w-full text-left text-xs border-collapse min-w-[740px]">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  Tanggal Beli
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  Vendor
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  No. Invoice Vendor
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                  Ref. SO
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                  Qty
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                  Harga Beli
                </th>
                <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                  Subtotal
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchaseHistory.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <Link
                      href={`/dashboard/purchases/${row.purchase_id}`}
                      className="font-semibold text-blue-600 hover:text-blue-700"
                    >
                      {fmtDateID(row.purchase_date)}
                    </Link>
                  </td>
                  <td className="px-3.5 py-2.5">
                    {row.vendor_id ? (
                      <Link
                        href={`/dashboard/vendors/${row.vendor_id}`}
                        className="font-semibold text-slate-800 hover:text-blue-600"
                      >
                        {row.vendor_name}
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-800">
                        {row.vendor_name}
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-slate-600">
                    {row.vendor_invoice_no || '-'}
                  </td>
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    {row.so_id && row.so_number ? (
                      <Link
                        href={`/dashboard/sales-orders/${row.so_id}`}
                        className="font-mono font-semibold text-blue-600 hover:text-blue-700"
                      >
                        {row.so_number}
                      </Link>
                    ) : (
                      <span className="text-slate-600">-</span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                    {row.qty} {product.unit}
                  </td>
                  <td className="px-3.5 py-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {fmtRp(row.unit_price)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {fmtRp(row.total_price)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const tabs: DetailTabItem[] = [
    {
      id: 'overview',
      label: 'Ringkasan & Harga Beli',
      content: overviewTab,
    },
    {
      id: 'sales',
      label: 'Riwayat Jual',
      count: salesHistory.length,
      content: salesHistoryTab,
    },
    {
      id: 'purchases',
      label: 'Riwayat Beli',
      count: purchaseHistory.length,
      content: purchaseHistoryTab,
    },
  ];

  return (
    <>
      <DetailLayout
        backHref="/dashboard/products"
        backLabel="Kembali ke Master Produk"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Master Produk', href: '/dashboard/products' },
          { label: product.part_code },
        ]}
        title={`${product.part_code} - ${product.part_name}`}
        subtitle={
          product.remark
            ? `Remark: ${product.remark} · Satuan: ${product.unit}`
            : `Satuan: ${product.unit}`
        }
        statusBadge={statusBadge}
        actions={
          canMutate ? (
            <>
              <button
                type="button"
                onClick={openEdit}
                className="btn-secondary text-xs"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Produk
              </button>
              <button
                type="button"
                disabled={isToggling}
                onClick={handleToggleActive}
                className="btn-secondary text-xs"
              >
                <Power className="w-3.5 h-3.5" />
                {product.is_active ? 'Nonaktifkan' : 'Aktifkan'}
              </button>
            </>
          ) : undefined
        }
        summaryCards={summaryCards}
        tabs={tabs}
        defaultTab="overview"
      />

      <Modal
        isOpen={canMutate && isEditOpen}
        onClose={() => setIsEditOpen(false)}
        title="Edit Data Produk"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsEditOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              form="productDetailEditForm"
              disabled={isSaving}
              className="btn-primary"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </>
        }
      >
        <form
          id="productDetailEditForm"
          onSubmit={handleSave}
          className="space-y-4"
        >
          <div>
            <label className="label-modern">Part Code / Number</label>
            <input
              type="text"
              required
              value={formData.part_code}
              onChange={(e) =>
                setFormData({ ...formData, part_code: e.target.value })
              }
              className="input-modern font-mono mt-1"
            />
          </div>
          <div>
            <label className="label-modern">Description (Nama Part)</label>
            <input
              type="text"
              required
              value={formData.part_name}
              onChange={(e) =>
                setFormData({ ...formData, part_name: e.target.value })
              }
              className="input-modern mt-1"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label-modern">Unit (Satuan)</label>
              <select
                value={formData.unit}
                onChange={(e) =>
                  setFormData({ ...formData, unit: e.target.value })
                }
                className="input-modern mt-1"
              >
                <option value="PCS">Pcs</option>
                <option value="UNIT">Unit</option>
                <option value="SET">Set</option>
                <option value="Ltr">Ltr</option>
              </select>
            </div>
            <div>
              <label className="label-modern">Base Price (Rp)</label>
              <CurrencyInput
                required
                showZero
                value={formData.price}
                onValueChange={(num) =>
                  setFormData({ ...formData, price: num })
                }
                prefixClassName="left-3 text-sm font-bold text-slate-600"
                className="input-modern pl-10 mt-1 text-right font-bold"
              />
            </div>
          </div>
          <div>
            <label className="label-modern">Default Remark / Keterangan</label>
            <input
              type="text"
              value={formData.remark}
              onChange={(e) =>
                setFormData({ ...formData, remark: e.target.value })
              }
              className="input-modern mt-1"
            />
          </div>
        </form>
      </Modal>
    </>
  );
}
