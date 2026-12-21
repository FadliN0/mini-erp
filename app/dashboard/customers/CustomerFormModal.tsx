'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import { useToast } from '@/components/ui/Alert';
import { supabase } from '@/lib/supabase';
import { getErrorMessage } from '@/lib/errors';
import {
  ALLOWED_CUSTOMER_LOGO_TYPES,
  CUSTOMER_LOGO_BUCKET,
  MAX_CUSTOMER_LOGO_BYTES,
} from '@/lib/customer-logo';
import { addCustomer, updateCustomer } from './actions';

export interface CustomerAddressRow {
  id: string;
  address_type: string;
  pic_name: string;
  pic_phone: string | null;
  complete_address: string;
  is_default: boolean | null;
  site_code?: string | null;
  site_name?: string | null;
  is_active?: boolean;
}

export interface CustomerEditable {
  id: string;
  company_name: string;
  tax_id: string | null;
  email: string | null;
  phone: string | null;
  requires_invoice_on_do: boolean;
  is_active: boolean;
  logo_path: string | null;
  customer_addresses: CustomerAddressRow[];
}

interface CustomerFormModalProps {
  isOpen: boolean;
  mode: 'add' | 'edit';
  customer?: CustomerEditable | null;
  onClose: () => void;
  onSaved?: () => void;
}

type AddressDraft = {
  id: string;
  address_type: string;
  pic_name: string;
  pic_phone: string;
  complete_address: string;
  is_default: boolean;
  site_code: string;
  site_name: string;
  is_active: boolean;
};

type FormState = {
  id: string;
  company_name: string;
  tax_id: string;
  email: string;
  phone: string;
  requires_invoice_on_do: boolean;
  logo_path: string | null;
  addresses: AddressDraft[];
};

const EMPTY_ADDRESS: AddressDraft = {
  id: '',
  address_type: 'Billing',
  pic_name: '',
  pic_phone: '',
  complete_address: '',
  is_default: true,
  site_code: '',
  site_name: '',
  is_active: true,
};

function buildInitialState(
  mode: 'add' | 'edit',
  customer?: CustomerEditable | null,
): FormState {
  if (mode === 'edit' && customer) {
    return {
      id: customer.id,
      company_name: customer.company_name || '',
      tax_id: customer.tax_id || '',
      email: customer.email || '',
      phone: customer.phone || '',
      requires_invoice_on_do: Boolean(customer.requires_invoice_on_do),
      logo_path: customer.logo_path ?? null,
      addresses:
        customer.customer_addresses?.length > 0
          ? customer.customer_addresses.map((addr) => ({
              id: addr.id,
              address_type: addr.address_type,
              pic_name: addr.pic_name,
              pic_phone: addr.pic_phone || '',
              complete_address: addr.complete_address,
              is_default: addr.is_default ?? false,
              site_code: addr.site_code || '',
              site_name: addr.site_name || '',
              is_active: addr.is_active ?? true,
            }))
          : [{ ...EMPTY_ADDRESS }],
    };
  }
  return {
    id: '',
    company_name: '',
    tax_id: '',
    email: '',
    phone: '',
    requires_invoice_on_do: false,
    logo_path: null,
    addresses: [{ ...EMPTY_ADDRESS }],
  };
}

function getFileExt(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(fromName)) {
    return fromName === 'jpeg' ? 'jpg' : fromName;
  }
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/svg+xml') return 'svg';
  return 'jpg';
}

export default function CustomerFormModal({
  isOpen,
  mode,
  customer = null,
  onClose,
  onSaved,
}: CustomerFormModalProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [formData, setFormData] = useState<FormState>(() =>
    buildInitialState(mode, customer),
  );
  const [selectedLogoFile, setSelectedLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [logoRemoved, setLogoRemoved] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormData(buildInitialState(mode, customer));
    setSelectedLogoFile(null);
    setLogoRemoved(false);
    setLogoError(null);
    setError(null);
    setLogoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [isOpen, mode, customer]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
    }

    if (!file) {
      setSelectedLogoFile(null);
      setLogoError(null);
      return;
    }

    if (!ALLOWED_CUSTOMER_LOGO_TYPES.has(file.type)) {
      setSelectedLogoFile(null);
      setLogoError('Format tidak didukung. Gunakan PNG, JPG, WebP, atau SVG.');
      return;
    }
    if (file.size > MAX_CUSTOMER_LOGO_BYTES) {
      setSelectedLogoFile(null);
      setLogoError('Ukuran file maksimal 1 MB.');
      return;
    }

    setLogoError(null);
    setLogoRemoved(false);
    setSelectedLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearLogo = () => {
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
    }
    setSelectedLogoFile(null);
    setLogoRemoved(true);
    setLogoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const addAddressField = () => {
    setFormData((prev) => ({
      ...prev,
      addresses: [
        ...prev.addresses,
        {
          id: '',
          address_type: 'Shipping',
          pic_name: '',
          pic_phone: '',
          complete_address: '',
          is_default: false,
          site_code: '',
          site_name: '',
          is_active: true,
        },
      ],
    }));
  };

  const removeAddressField = (i: number) => {
    setFormData((prev) => ({
      ...prev,
      addresses: prev.addresses.filter((_, idx) => idx !== i),
    }));
  };

  const existingSiteOptions = (() => {
    const byCode = new Map<string, string>();
    for (const a of formData.addresses) {
      const code = a.site_code.trim().toUpperCase();
      if (!code) continue;
      const name = a.site_name.trim();
      const prev = byCode.get(code) ?? '';
      if (!prev && name) byCode.set(code, name);
      else if (!byCode.has(code)) byCode.set(code, name);
    }
    return Array.from(byCode.entries())
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.code.localeCompare(b.code));
  })();

  const updateAddressField = (
    index: number,
    field:
      | 'address_type'
      | 'pic_name'
      | 'pic_phone'
      | 'complete_address'
      | 'site_code'
      | 'site_name',
    value: string,
  ) => {
    setFormData((prev) => {
      const updated = [...prev.addresses];
      const current = updated[index];
      const next = { ...current, [field]: value };
      if (field === 'site_code' && !current.site_name.trim()) {
        const matched = existingSiteOptions.find(
          (o) => o.code === value.trim().toUpperCase(),
        );
        if (matched?.name) {
          next.site_name = matched.name;
        }
      }
      updated[index] = next;
      return { ...prev, addresses: updated };
    });
  };

  const duplicateAddressForNewPic = (index: number) => {
    setFormData((prev) => {
      const src = prev.addresses[index];
      if (!src) return prev;
      const copy: AddressDraft = {
        id: '',
        address_type: src.address_type,
        pic_name: '',
        pic_phone: '',
        complete_address: src.complete_address,
        is_default: false,
        site_code: src.site_code,
        site_name: src.site_name,
        is_active: true,
      };
      const next = [...prev.addresses];
      next.splice(index + 1, 0, copy);
      return { ...prev, addresses: next };
    });
  };

  const toggleAddressActive = (index: number, checked: boolean) => {
    setFormData((prev) => {
      const updated = [...prev.addresses];
      updated[index] = { ...updated[index], is_active: checked };
      return { ...prev, addresses: updated };
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      let uploadedPath: string | null = null;
      try {
        let nextLogoPath: string | null = logoRemoved ? null : formData.logo_path;

        if (selectedLogoFile) {
          const ext = getFileExt(selectedLogoFile);
          const folder = formData.id || 'company';
          const randomPart = Math.random().toString(36).slice(2, 8);
          const path = `${folder}/${Date.now()}-${randomPart}.${ext}`;

          const { error: uploadErr } = await supabase.storage
            .from(CUSTOMER_LOGO_BUCKET)
            .upload(path, selectedLogoFile, {
              contentType: selectedLogoFile.type,
              upsert: false,
            });

          if (uploadErr) {
            throw new Error(`Gagal mengunggah logo: ${uploadErr.message}`);
          }
          uploadedPath = path;
          nextLogoPath = path;
        }

        const payload = {
          company_name: formData.company_name.trim().toUpperCase(),
          tax_id: formData.tax_id,
          email: formData.email,
          phone: formData.phone,
          requires_invoice_on_do: formData.requires_invoice_on_do,
          logo_path: nextLogoPath,
          addresses: formData.addresses,
        };

        if (mode === 'add') {
          await addCustomer(payload);
        } else {
          await updateCustomer({ ...payload, id: formData.id });
        }

        toast.success('Data pelanggan berhasil disimpan.', 'Sukses');
        onClose();
        onSaved?.();
      } catch (err) {
        if (uploadedPath) {
          await supabase.storage.from(CUSTOMER_LOGO_BUCKET).remove([uploadedPath]);
        }
        const msg = getErrorMessage(err);
        setError(msg);
        toast.error(`Gagal menyimpan pelanggan: ${msg}`, 'Error');
      }
    });
  };

  const effectiveLogoPath = logoRemoved ? null : formData.logo_path;
  const hasVisibleLogo = Boolean(logoPreviewUrl || effectiveLogoPath);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'add' ? 'Tambah Pelanggan Baru' : 'Edit Data Pelanggan'}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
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

        {/* Identitas PT + Logo */}
        <div className="space-y-3.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-2">
            1. Identitas Perusahaan Utama
          </h3>

          {/* Logo Perusahaan (UI Internal) */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
            <CustomerAvatar
              companyName={formData.company_name || 'Perusahaan'}
              logoPath={effectiveLogoPath}
              previewUrl={logoPreviewUrl}
              size="detail"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-xs font-semibold text-slate-700 hover:text-blue-700 cursor-pointer transition-colors shadow-sm">
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  {hasVisibleLogo ? 'Ganti Logo' : 'Unggah Logo'}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoChange}
                    className="sr-only"
                  />
                </label>
                {hasVisibleLogo && (
                  <button
                    type="button"
                    onClick={handleClearLogo}
                    className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Hapus Logo
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                Opsional · PNG/JPG/WebP/SVG maks. 1 MB. Hanya tampil di UI internal (tidak muncul pada dokumen cetak).
              </p>
              {logoError && (
                <p className="text-[11px] font-semibold text-rose-600">
                  {logoError}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="label-modern">Nama Perusahaan (B2B)</label>
            <input
              type="text"
              required
              value={formData.company_name}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  company_name: e.target.value.toUpperCase(),
                })
              }
              className="input-modern uppercase font-semibold mt-1"
              placeholder="PT. ANCARA COAL TERMINAL"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="label-modern">NPWP</label>
              <input
                type="text"
                value={formData.tax_id}
                onChange={(e) =>
                  setFormData({ ...formData, tax_id: e.target.value })
                }
                className="input-modern font-mono mt-1"
                placeholder="01.234.567.8-901.000"
              />
            </div>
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
              2. Daftar Alamat, Site &amp; PIC Klien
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
            {existingSiteOptions.length > 0 && (
              <datalist id="customer-site-codes-datalist">
                {existingSiteOptions.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.name ? `${opt.code} - ${opt.name}` : opt.code}
                  </option>
                ))}
              </datalist>
            )}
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
                    className="absolute top-1.5 right-1.5 inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-rose-600 hover:text-rose-800 hover:bg-rose-100 rounded-lg transition-colors"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div>
                    <label className="label-modern">Kode Site (Opsional)</label>
                    <input
                      type="text"
                      list="customer-site-codes-datalist"
                      value={addr.site_code}
                      onChange={(e) =>
                        updateAddressField(
                          index,
                          'site_code',
                          e.target.value.toUpperCase(),
                        )
                      }
                      className="input-modern mt-1 font-mono font-bold uppercase"
                      placeholder="Mis. TBG (kosongkan utk HO)"
                    />
                  </div>
                  <div>
                    <label className="label-modern">Nama Site (Opsional)</label>
                    <input
                      type="text"
                      value={addr.site_name}
                      onChange={(e) =>
                        updateAddressField(index, 'site_name', e.target.value)
                      }
                      className="input-modern mt-1"
                      placeholder="Mis. Site Tabang"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={addr.is_active}
                        onChange={(e) =>
                          toggleAddressActive(index, e.target.checked)
                        }
                        className="w-4 h-4 accent-blue-600"
                      />
                      Alamat / Site Aktif
                    </label>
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
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => duplicateAddressForNewPic(index)}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 bg-blue-50/70 hover:bg-blue-100 px-2.5 py-1 rounded-md transition-colors"
                  >
                    + Tambah PIC di Alamat/Site Ini
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
