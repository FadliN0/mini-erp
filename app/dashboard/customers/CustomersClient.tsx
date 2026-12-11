'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import FilterBar from '@/components/ui/FilterBar';
import DataTable, { type DataTableColumnDef } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/status-badges';
import { addCustomer, updateCustomer, deleteCustomer } from './actions';
import { useToast } from '@/components/ui/Alert';
import { getErrorMessage } from '@/lib/errors';
import { usePersistentFilters } from '@/lib/use-persistent-filters';

interface Address {
  id: string;
  address_type: string;
  pic_name: string;
  pic_phone: string | null;
  complete_address: string;
  is_default: boolean | null;
}

interface Customer {
  id: string;
  company_name: string;
  email: string | null;
  phone: string | null;
  requires_invoice_on_do: boolean;
  customer_addresses: Address[];
}

interface Props {
  initialCustomers: Customer[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  userRole?: string | null;
}

const CUSTOMER_FILTER_DEFAULTS = {
  q: '',
  page: '1',
  pageSize: '25',
};

const emptyForm = {
  id: '',
  company_name: '',
  email: '',
  phone: '',
  requires_invoice_on_do: false,
  addresses: [
    {
      id: '',
      address_type: 'Billing',
      pic_name: '',
      pic_phone: '',
      complete_address: '',
      is_default: true,
    },
  ],
};

export default function CustomersClient({
  initialCustomers,
  totalCount,
  pageIndex,
  pageSize,
  userRole = null,
}: Props) {
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const [isPending, startTransition] = useTransition();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [formData, setFormData] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const { filters, setFilter, setPageState, resetFilters, hasActiveFilters } =
    usePersistentFilters('filters:customers', CUSTOMER_FILTER_DEFAULTS);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const t = setTimeout(() => setFilter('q', searchDraft), 250);
    return () => clearTimeout(t);
  }, [searchDraft, filters.q, setFilter]);

  const openModal = useCallback(
    (mode: 'add' | 'edit', customer: Customer | null = null) => {
      if (!canMutate) return;
      setError(null);
      setModalMode(mode);
      if (mode === 'edit' && customer) {
        setFormData({
          id: customer.id,
          company_name: customer.company_name || '',
          email: customer.email || '',
          phone: customer.phone || '',
          requires_invoice_on_do: customer.requires_invoice_on_do || false,
          addresses:
            customer.customer_addresses?.length > 0
              ? customer.customer_addresses.map((addr) => ({
                  ...addr,
                  pic_phone: addr.pic_phone || '',
                  is_default: addr.is_default ?? false,
                }))
              : [
                  {
                    id: '',
                    address_type: 'Billing',
                    pic_name: '',
                    pic_phone: '',
                    complete_address: '',
                    is_default: true,
                  },
                ],
        });
      } else {
        setFormData(emptyForm);
      }
      setIsModalOpen(true);
    },
    [canMutate],
  );

  const addAddressField = () => {
    setFormData({
      ...formData,
      addresses: [
        ...formData.addresses,
        {
          id: '',
          address_type: 'Shipping',
          pic_name: '',
          pic_phone: '',
          complete_address: '',
          is_default: false,
        },
      ],
    });
  };

  const removeAddressField = (i: number) => {
    setFormData({
      ...formData,
      addresses: formData.addresses.filter((_, idx) => idx !== i),
    });
  };

  const updateAddressField = (
    index: number,
    field: 'address_type' | 'pic_name' | 'pic_phone' | 'complete_address',
    value: string,
  ) => {
    const updated = [...formData.addresses];
    updated[index] = { ...updated[index], [field]: value };
    setFormData({ ...formData, addresses: updated });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        if (modalMode === 'add') {
          await addCustomer(formData);
        } else {
          await updateCustomer(formData);
        }
        toast.success('Pelanggan berhasil disimpan!', 'Sukses');
        setIsModalOpen(false);
      } catch (err) {
        setError(getErrorMessage(err));
        toast.error(
          `Gagal menyimpan pelanggan: ${getErrorMessage(err)}`,
          'Error',
        );
      }
    });
  };

  const handleDelete = useCallback(
    (id: string, company_name: string) => {
      if (
        !window.confirm(
          `Yakin ingin menghapus "${company_name}" beserta semua alamatnya?\n(Akan ditolak jika klien sudah punya transaksi)`,
        )
      )
        return;
      startTransition(async () => {
        try {
          await deleteCustomer(id);
          toast.success('Pelanggan berhasil dihapus!', 'Sukses');
        } catch {
          toast.error(
            'Gagal menghapus. Pelanggan ini sedang digunakan di dokumen transaksi.',
            'Error',
          );
        }
      });
    },
    [toast],
  );

  const columns = useMemo<DataTableColumnDef<Customer>[]>(() => {
    const cols: DataTableColumnDef<Customer>[] = [
      {
        accessorKey: 'company_name',
        header: 'Nama Perusahaan',
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div>
              <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                {c.company_name}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {c.email || 'Tanpa email'}
                {c.phone ? ` · ${c.phone}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'pic',
        header: 'PIC Utama',
        enableSorting: false,
        cell: ({ row }) => {
          const addrs = row.original.customer_addresses || [];
          const primary = addrs.find((a) => a.is_default) || addrs[0];
          if (!primary) return <span className="text-xs text-slate-400">—</span>;
          return (
            <div className="text-xs">
              <div className="font-semibold text-slate-800">
                {primary.pic_name}
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                {primary.pic_phone || '-'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'addresses',
        header: 'Alamat Terdaftar',
        enableSorting: false,
        cell: ({ row }) => {
          const addrs = row.original.customer_addresses || [];
          const primary = addrs.find((a) => a.is_default) || addrs[0];
          return (
            <div className="max-w-xs">
              <p className="text-xs text-slate-600 truncate">
                {primary?.complete_address || 'Belum ada alamat'}
              </p>
              <span className="text-[11px] text-slate-400">
                {addrs.length} alamat terdaftar
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: 'requires_invoice_on_do',
        header: 'Ref INV di DO',
        meta: { align: 'center' },
        cell: ({ row }) =>
          row.original.requires_invoice_on_do ? (
            <StatusBadge tone="info">Aktif</StatusBadge>
          ) : (
            <span className="text-xs text-slate-400">—</span>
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
          const c = row.original;
          return (
            <div className="inline-flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => openModal('edit', c)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => handleDelete(c.id, c.company_name)}
                className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 p-1.5 rounded-md transition-colors"
                title="Hapus Pelanggan"
                aria-label={`Hapus ${c.company_name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [canMutate, handleDelete, openModal]);

  return (
    <div className="space-y-5 max-w-[1520px] mx-auto pb-10">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Master Pelanggan' },
        ]}
        title="Master Pelanggan"
        subtitle={`Kelola daftar klien B2B dan multi-alamat pengiriman (${totalCount} pelanggan).`}
        actions={
          canMutate && (
            <button
              type="button"
              onClick={() => openModal('add')}
              className="btn-primary text-xs"
            >
              <Plus className="w-4 h-4" />
              Tambah Pelanggan
            </button>
          )
        }
      />

      <FilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder="Cari Nama Perusahaan, Email, Telepon, atau PIC..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchDraft('');
          resetFilters();
        }}
      />

      <DataTable
        data={initialCustomers}
        columns={columns}
        getRowId={(r) => r.id}
        manualPagination
        totalRows={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        onPaginationChange={(next) =>
          setPageState(next.pageIndex, next.pageSize)
        }
        minWidthClass="min-w-[780px]"
        emptyIcon={<Users className="w-5 h-5" />}
        emptyTitle="Tidak ada pelanggan"
        emptyDescription="Data pelanggan tidak ditemukan atau belum ada klien terdaftar."
      />

      {/* MODAL ADD/EDIT */}
      <Modal
        isOpen={canMutate && isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          modalMode === 'add' ? 'Tambah Pelanggan Baru' : 'Edit Data Pelanggan'
        }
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
              form="customerForm"
              disabled={isPending}
              className="btn-primary"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Pelanggan'}
            </button>
          </>
        }
      >
        <form id="customerForm" onSubmit={handleSave} className="space-y-6">
          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium px-3.5 py-2.5 rounded-lg">
              {error}
            </div>
          )}

          {/* Identitas PT */}
          <div className="space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-2">
              1. Identitas Perusahaan Utama
            </h3>
            <div>
              <label className="label-modern">Nama Perusahaan (B2B)</label>
              <input
                type="text"
                required
                value={formData.company_name}
                onChange={(e) =>
                  setFormData({ ...formData, company_name: e.target.value })
                }
                className="input-modern uppercase font-semibold mt-1"
                placeholder="PT. ANCARA COAL TERMINAL"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="label-modern">Email Kantor</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  className="input-modern mt-1"
                  placeholder="info@perusahaan.com"
                />
              </div>
              <div>
                <label className="label-modern">Telp Kantor</label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  className="input-modern mt-1"
                  placeholder="(021) 1234567"
                />
              </div>
            </div>
            <label className="flex items-center gap-2.5 p-3 bg-slate-50 rounded-lg border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.requires_invoice_on_do}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    requires_invoice_on_do: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-blue-600"
              />
              <div>
                <span className="text-xs font-semibold text-slate-800 block">
                  Tampilkan No. Invoice di Surat Jalan (DO)
                </span>
                <span className="text-[11px] text-slate-500">
                  Aktifkan untuk klien yang membayar dulu sebelum barang dikirim.
                </span>
              </div>
            </label>
          </div>

          {/* Array Alamat */}
          <div>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2 mb-3.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                2. Daftar Alamat &amp; PIC Klien
              </h3>
              <button
                type="button"
                onClick={addAddressField}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md transition-colors"
              >
                + Tambah Alamat
              </button>
            </div>
            <div className="space-y-3.5">
              {formData.addresses.map((addr, index) => (
                <div
                  key={index}
                  className="bg-slate-50 p-4 rounded-xl border border-slate-200 relative"
                >
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={() => removeAddressField(index)}
                      aria-label="Hapus alamat"
                      className="absolute top-2.5 right-2.5 text-rose-500 hover:text-rose-700 hover:bg-rose-100 p-1 rounded-md transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                    <div>
                      <label className="label-modern">Tipe Alamat</label>
                      <select
                        value={addr.address_type}
                        onChange={(e) =>
                          updateAddressField(
                            index,
                            'address_type',
                            e.target.value,
                          )
                        }
                        className="input-modern mt-1"
                      >
                        <option value="Billing">Billing (Kantor Pusat)</option>
                        <option value="Shipping">Shipping (Site/Gudang)</option>
                      </select>
                    </div>
                    <div>
                      <label className="label-modern">Nama PIC</label>
                      <input
                        type="text"
                        required
                        value={addr.pic_name}
                        onChange={(e) =>
                          updateAddressField(index, 'pic_name', e.target.value)
                        }
                        className="input-modern mt-1"
                        placeholder="Nama PIC"
                      />
                    </div>
                    <div>
                      <label className="label-modern">No HP PIC</label>
                      <input
                        type="text"
                        required
                        value={addr.pic_phone}
                        onChange={(e) =>
                          updateAddressField(index, 'pic_phone', e.target.value)
                        }
                        className="input-modern mt-1"
                        placeholder="0812..."
                      />
                    </div>
                  </div>
                  <div>
                    <label className="label-modern">
                      Alamat Lengkap Site / Kantor
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={addr.complete_address}
                      onChange={(e) =>
                        updateAddressField(
                          index,
                          'complete_address',
                          e.target.value,
                        )
                      }
                      className="input-modern mt-1 resize-none"
                      placeholder="Jln. Raya Proyek Site A..."
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
