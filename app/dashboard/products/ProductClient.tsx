'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { useToast } from '@/components/ui/Alert';
import { supabase } from '@/lib/supabase';
import SmartPasteProduct from './SmartPasteProduct';
import Modal from '@/components/ui/Modal';
import CurrencyInput from '@/components/ui/CurrencyInput';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { getErrorMessage } from '@/lib/errors';
import { usePersistentFilters } from '@/lib/use-persistent-filters';
import {
  createProductAction,
  updateProductAction,
  deleteProductAction,
} from './actions';
import type { Tables } from '@/lib/database.types';
import { fmtRp } from '@/lib/format';

type ProductClientProps = {
  initialProducts: Tables<'products'>[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  lastPurchasePrices: Record<string, number>;
  userRole?: string | null;
};

const PRODUCT_FILTER_DEFAULTS = {
  q: '',
  page: '1',
  pageSize: '25',
};

export default function ProductClient({
  initialProducts,
  totalCount,
  pageIndex,
  pageSize,
  lastPurchasePrices,
  userRole = null,
}: ProductClientProps) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const router = useRouter();
  const toast = useToast();

  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:products', PRODUCT_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  // State untuk Modal Form
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState({
    id: '',
    part_code: '',
    part_name: '',
    unit: 'PCS',
    price: 0,
    remark: '',
  });

  useEffect(() => {
    const productChannel = supabase
      .channel('katalog-produk-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        () => {
          router.refresh();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(productChannel);
    };
  }, [router]);

  const openModal = useCallback(
    (mode: 'add' | 'edit', product: Tables<'products'> | null = null) => {
      if (!canMutate) return;
      setModalMode(mode);
      if (mode === 'edit' && product) {
        setFormData({
          id: product.id,
          part_code: product.part_code || '',
          part_name: product.part_name || '',
          unit: product.unit || 'PCS',
          price: product.price || 0,
          remark: product.remark || '',
        });
      } else {
        setFormData({
          id: '',
          part_code: '',
          part_name: '',
          unit: 'PCS',
          price: 0,
          remark: '',
        });
      }
      setIsModalOpen(true);
    },
    [canMutate],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        part_code: formData.part_code,
        part_name: formData.part_name,
        unit: formData.unit,
        price: formData.price,
        remark: formData.remark,
      };

      const res =
        modalMode === 'add'
          ? await createProductAction(payload)
          : await updateProductAction(formData.id, payload);

      if (!res.success) throw new Error(res.error);

      setIsModalOpen(false);
      toast.success('Produk berhasil disimpan!', 'Sukses');
      router.refresh();
    } catch (error) {
      toast.error(`Gagal menyimpan: ${getErrorMessage(error)}`, 'Error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = useCallback(
    async (id: string, part_name: string) => {
      if (
        !window.confirm(
          `Yakin ingin menghapus produk "${part_name}"? \nCatatan: Produk yang sudah pernah ditransaksikan tidak bisa dihapus.`,
        )
      )
        return;

      const res = await deleteProductAction(id);
      if (!res.success) {
        toast.error(
          res.error ?? 'Terjadi kesalahan saat menghapus produk.',
          'Gagal Menghapus',
        );
        return;
      }
      toast.info(`Produk ${part_name} telah dihapus.`);
      router.refresh();
    },
    [router, toast],
  );

  const columns = useMemo<DataTableColumnDef<Tables<'products'>>[]>(() => {
    const cols: DataTableColumnDef<Tables<'products'>>[] = [
      {
        accessorKey: 'part_code',
        header: 'Part Code',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
            {row.original.part_code}
          </span>
        ),
      },
      {
        accessorKey: 'part_name',
        header: 'Description',
        cell: ({ row }) => (
          <span className="font-semibold text-slate-800 text-xs sm:text-sm">
            {row.original.part_name}
          </span>
        ),
      },
      {
        accessorKey: 'unit',
        header: 'Unit',
        meta: { align: 'center' },
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">{row.original.unit}</span>
        ),
      },
      {
        accessorKey: 'price',
        header: 'Base Price',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-bold text-slate-900 whitespace-nowrap">
            {fmtRp(row.original.price)}
          </span>
        ),
      },
      {
        id: 'last_purchase_price',
        header: 'Harga Beli Terakhir',
        enableSorting: false,
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => {
          const lp = lastPurchasePrices[row.original.id];
          return lp !== undefined ? (
            <span className="font-semibold text-slate-700 whitespace-nowrap">
              {fmtRp(lp)}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          );
        },
      },
      {
        accessorKey: 'remark',
        header: 'Remark',
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">
            {row.original.remark || '—'}
          </span>
        ),
      },
    ];

    if (canMutate) {
      cols.push({
        id: 'actions',
        header: 'Aksi',
        enableSorting: false,
        meta: { align: 'center' },
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="inline-flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => openModal('edit', p)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => handleDelete(p.id, p.part_name)}
                className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-md transition-colors"
                title="Hapus Produk"
                aria-label={`Hapus ${p.part_name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [canMutate, handleDelete, lastPurchasePrices, openModal]);

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Master Produk' },
        ]}
        title="Master Data Produk"
        subtitle={`Kelola katalog barang dan suku cadang CV HJP (${totalCount} produk).`}
        actions={
          canMutate && (
            <>
              <SmartPasteProduct />
              <Link href="/dashboard/products/add" className="btn-primary text-xs">
                <Plus className="w-4 h-4" />
                Tambah Manual
              </Link>
            </>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari Part Code, Nama Part, atau Remark..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      />

      <DataTable
        data={initialProducts}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        minWidthClass="min-w-[820px]"
        emptyIcon={<Package className="w-5 h-5" />}
        emptyTitle="Barang tidak ditemukan"
        emptyDescription="Tidak ada produk yang cocok dengan pencarian."
      />

      {/* MODAL ADD/EDIT */}
      <Modal
        isOpen={canMutate && isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={modalMode === 'add' ? 'Tambah Produk Baru' : 'Edit Produk'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              form="productForm"
              disabled={isSaving}
              className="btn-primary"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Produk'}
            </button>
          </>
        }
      >
        <form id="productForm" onSubmit={handleSave} className="space-y-4">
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
              placeholder="Contoh: 11841523"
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
              placeholder="Contoh: Expansion Valve"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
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
                prefixClassName="left-3 text-sm font-bold text-slate-400"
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
              placeholder="Contoh: OEM China"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
