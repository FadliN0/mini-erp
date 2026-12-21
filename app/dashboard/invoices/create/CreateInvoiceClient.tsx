'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, Receipt, Search } from 'lucide-react';
import { createInvoiceFromSoAction } from '@/app/dashboard/sales-orders/[id]/actions';
import PageHeader from '@/components/ui/PageHeader';
import EmptyState from '@/components/ui/EmptyState';
import CurrencyInput from '@/components/ui/CurrencyInput';
import { useToast } from '@/components/ui/Alert';
import { getErrorMessage } from '@/lib/errors';
import { fmtDateGB, fmtDateID, fmtRp } from '@/lib/format';
import {
  DUE_TERM_UNITS,
  FRANCO_SUGGESTIONS,
  PAYMENT_CATEGORIES,
  computeInvoiceDueDateISO,
  todayJakartaISO,
  type DueTermUnit,
  type PaymentCategory,
} from '@/lib/invoice-terms';

export type BillableSalesOrderOption = {
  id: string;
  so_number: string;
  po_number: string;
  created_at: string | null;
  customer_id: string;
  customer_name: string;
  default_address_id: string;
  initial_franco: string;
  grand_total: number;
  sub_total: number;
  items: Array<{
    id: string;
    part_code: string;
    part_name: string;
    unit: string;
    qty: number;
    unit_price: number;
    discount: number;
    total_price: number;
  }>;
  addresses: Array<{
    id: string;
    address_type: string;
    complete_address: string;
    pic_name: string;
    pic_phone: string | null;
  }>;
};

export default function CreateInvoiceClient({
  billableSalesOrders,
  initialSoId = '',
}: {
  billableSalesOrders: BillableSalesOrderOption[];
  initialSoId?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const initialSelected = useMemo(
    () => billableSalesOrders.find((s) => s.id === initialSoId) ?? null,
    [billableSalesOrders, initialSoId],
  );

  const [soSearch, setSoSearch] = useState('');
  const [selectedSoId, setSelectedSoId] = useState<string>(
    initialSelected?.id ?? '',
  );

  const selectedSo = useMemo(
    () => billableSalesOrders.find((s) => s.id === selectedSoId) ?? null,
    [billableSalesOrders, selectedSoId],
  );

  const [deliveryTerm, setDeliveryTerm] = useState(
    initialSelected?.initial_franco ?? '',
  );
  const [paymentCategory, setPaymentCategory] = useState<PaymentCategory>(
    'Payment on Delivery (POD)',
  );
  const [dueTermValue, setDueTermValue] = useState<string>('30');
  const [dueTermUnit, setDueTermUnit] = useState<DueTermUnit>('Hari');
  const [addressId, setAddressId] = useState<string>(
    initialSelected?.default_address_id ??
      initialSelected?.addresses[0]?.id ??
      '',
  );
  const [discountAmount, setDiscountAmount] = useState<number>(0);

  const filteredSOs = useMemo(() => {
    const q = soSearch.trim().toLowerCase();
    if (!q) return billableSalesOrders;
    return billableSalesOrders.filter(
      (s) =>
        s.so_number.toLowerCase().includes(q) ||
        s.customer_name.toLowerCase().includes(q) ||
        s.po_number.toLowerCase().includes(q),
    );
  }, [billableSalesOrders, soSearch]);

  const handleSelectSo = (so: BillableSalesOrderOption) => {
    setSelectedSoId(so.id);
    setDeliveryTerm(so.initial_franco || '');
    setPaymentCategory('Payment on Delivery (POD)');
    setDueTermValue('30');
    setDueTermUnit('Hari');
    const defaultAddr =
      so.addresses.find((a) => a.id === so.default_address_id)?.id ||
      so.addresses[0]?.id ||
      so.default_address_id;
    setAddressId(defaultAddr);
    setDiscountAmount(0);
  };

  const parsedDueTermValue =
    dueTermValue.trim() !== '' && Number(dueTermValue) >= 0
      ? Math.floor(Number(dueTermValue))
      : 0;
  const previewDueDateISO = computeInvoiceDueDateISO(
    todayJakartaISO(),
    parsedDueTermValue,
    dueTermUnit,
  );

  const subTotal = selectedSo?.sub_total ?? 0;
  const clampedDiscount = Math.min(Math.max(0, discountAmount), subTotal);
  const grandTotalPreview = Math.max(0, subTotal - clampedDiscount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSo) {
      toast.warning('Pilih Sales Order terlebih dahulu.');
      return;
    }
    if (dueTermValue.trim() === '' || Number(dueTermValue) < 0) {
      toast.warning('Term jatuh tempo wajib diisi angka 0 atau lebih.');
      return;
    }
    if (!addressId) {
      toast.warning('Alamat billing wajib dipilih.');
      return;
    }

    startTransition(async () => {
      try {
        const { invoice_id, invoice_number } = await createInvoiceFromSoAction(
          selectedSo.id,
          {
            deliveryTerm: deliveryTerm.trim() || null,
            paymentCategory,
            dueTermValue: parsedDueTermValue,
            dueTermUnit,
            addressId,
            discountAmount: clampedDiscount,
          },
        );
        toast.success(
          `Invoice ${invoice_number} berhasil diterbitkan!`,
          'Sukses',
        );
        router.push(
          invoice_id
            ? `/dashboard/invoices/${invoice_id}`
            : '/dashboard/invoices',
        );
      } catch (err) {
        toast.error(
          `Gagal menerbitkan Invoice: ${getErrorMessage(err)}`,
          'Error',
        );
      }
    });
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-5 pb-12">
      <PageHeader
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Invoice', href: '/dashboard/invoices' },
          { label: 'Buat Invoice' },
        ]}
        title="Terbitkan Invoice Baru"
        subtitle="Pilih Sales Order yang belum ditagihkan, periksa rincian item, lalu atur term penagihan."
        actions={
          <Link href="/dashboard/invoices" className="btn-secondary text-xs">
            Batal &amp; Kembali
          </Link>
        }
      />

      {billableSalesOrders.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <EmptyState
            icon={<Receipt className="w-5 h-5" />}
            title="Tidak ada Sales Order yang siap ditagih"
            description="Seluruh Sales Order aktif sudah memiliki invoice. Buat Sales Order baru terlebih dahulu."
            action={
              <Link href="/dashboard/sales-orders" className="btn-secondary text-xs">
                Buka Daftar Sales Order
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* KOLOM KIRI: PEMILIH SO */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="erp-card-header">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  1. Pilih Sales Order ({billableSalesOrders.length})
                </h2>
                <p className="text-xs text-slate-500">
                  SO aktif yang belum memiliki invoice.
                </p>
              </div>
            </div>

            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari No. SO, Customer, atau No. PO..."
                  value={soSearch}
                  onChange={(e) => setSoSearch(e.target.value)}
                  className="input-modern pl-9 py-2 text-base sm:text-xs min-h-[44px] sm:min-h-[36px]"
                />
              </div>
            </div>

            <div className="max-h-[60dvh] overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
              {filteredSOs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-600">
                  Sales Order tidak ditemukan.
                </div>
              ) : (
                filteredSOs.map((so) => {
                  const isSelected = selectedSoId === so.id;
                  return (
                    <button
                      key={so.id}
                      type="button"
                      onClick={() => handleSelectSo(so)}
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 border-l-2 border-l-blue-600'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700">
                          {so.so_number}
                        </span>
                        <span className="text-xs font-bold text-slate-900 tabular-nums">
                          {fmtRp(so.grand_total)}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                        {so.customer_name}
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                        PO: {so.po_number || '-'} ·{' '}
                        {so.created_at ? fmtDateID(so.created_at) : '-'} ·{' '}
                        {so.items.length} item
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* KOLOM KANAN: ITEM & FORM FIELD FASE C */}
          <div className="lg:col-span-7 space-y-5">
            {!selectedSo ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
                <EmptyState
                  icon={<Receipt className="w-5 h-5" aria-hidden="true" />}
                  title="Pilih Sales Order terlebih dahulu"
                  description="Rincian item, sisa tagih, dan form ketentuan invoice akan muncul setelah Anda memilih Sales Order dari daftar."
                />
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Item & Sisa Tagih */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="erp-card-header">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        2. Rincian Item &amp; Nilai Tagihan
                      </h2>
                      <p className="text-xs text-slate-500">
                        {selectedSo.so_number} · {selectedSo.customer_name} ·
                        PO: {selectedSo.po_number || '-'}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="text-[11px] text-slate-600 block">
                        Sisa Tagih (Subtotal)
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {fmtRp(subTotal)}
                      </span>
                    </div>
                  </div>
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label="Rincian item tagihan"
                    className="overflow-x-auto max-h-64 custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
                  >
                    <table className="erp-table text-xs min-w-[540px]">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Part Code</th>
                          <th>Nama Barang</th>
                          <th className="text-right">Qty</th>
                          <th className="text-right">Harga</th>
                          <th className="text-right">Jumlah</th>
                        </tr>
                      </thead>
                      <tbody className="tabular-nums">
                        {selectedSo.items.map((it) => (
                          <tr key={it.id}>
                            <td className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                              {it.part_code}
                            </td>
                            <td className="text-slate-700">{it.part_name}</td>
                            <td className="text-right whitespace-nowrap">
                              {it.qty} {it.unit}
                            </td>
                            <td className="text-right text-slate-600 whitespace-nowrap">
                              {fmtRp(it.unit_price)}
                            </td>
                            <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                              {fmtRp(it.total_price)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Form Field Identik dengan Modal Fase C */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
                  <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
                    3. Ketentuan Penagihan (Term, Franco, Alamat &amp; Diskon)
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="create-inv-franco" className="label-modern">
                        Delivery Term (Franco)
                      </label>
                      <input
                        id="create-inv-franco"
                        type="text"
                        list="create-inv-franco-options"
                        value={deliveryTerm}
                        onChange={(e) => setDeliveryTerm(e.target.value)}
                        placeholder="Pilih atau ketik Franco (mis. Franco Site)"
                        className="input-modern mt-1"
                      />
                      <datalist id="create-inv-franco-options">
                        {FRANCO_SUGGESTIONS.map((opt) => (
                          <option key={opt} value={opt} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label htmlFor="create-inv-cat" className="label-modern">
                        Kategori Pembayaran
                      </label>
                      <select
                        id="create-inv-cat"
                        required
                        value={paymentCategory}
                        onChange={(e) =>
                          setPaymentCategory(e.target.value as PaymentCategory)
                        }
                        className="input-modern mt-1"
                      >
                        {PAYMENT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="create-inv-term" className="label-modern">
                      Term Jatuh Tempo
                    </label>
                    <div className="grid grid-cols-2 gap-3 mt-1">
                      <input
                        id="create-inv-term"
                        type="number"
                        min={0}
                        step={1}
                        required
                        value={dueTermValue}
                        onChange={(e) => setDueTermValue(e.target.value)}
                        className="input-modern"
                      />
                      <select
                        aria-label="Satuan term jatuh tempo"
                        value={dueTermUnit}
                        onChange={(e) =>
                          setDueTermUnit(e.target.value as DueTermUnit)
                        }
                        className="input-modern"
                      >
                        {DUE_TERM_UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div
                    role="status"
                    aria-live="polite"
                    className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center justify-between"
                  >
                    <div>
                      <span className="block text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                        Pratinjau Tanggal Jatuh Tempo
                      </span>
                      <span className="text-xs text-blue-700">
                        Terbit hari ini + {parsedDueTermValue} {dueTermUnit}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-blue-900 tabular-nums">
                      {fmtDateGB(previewDueDateISO)}
                    </span>
                  </div>

                  <div>
                    <label htmlFor="create-inv-addr" className="label-modern">
                      Alamat Billing
                    </label>
                    <select
                      id="create-inv-addr"
                      required
                      value={addressId}
                      onChange={(e) => setAddressId(e.target.value)}
                      className="input-modern mt-1"
                    >
                      {selectedSo.addresses.map((addr) => (
                        <option key={addr.id} value={addr.id}>
                          {addr.address_type} - {addr.pic_name}
                          {addr.pic_phone ? ` (${addr.pic_phone})` : ''}
                        </option>
                      ))}
                    </select>
                    {addressId && (
                      <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                        <span className="font-semibold text-slate-700">
                          Alamat Lengkap:
                        </span>{' '}
                        {selectedSo.addresses.find((a) => a.id === addressId)
                          ?.complete_address || '-'}
                      </div>
                    )}
                  </div>

                  <div>
                    <label htmlFor="create-inv-disc" className="label-modern">
                      Diskon Awal (Rp)
                    </label>
                    <CurrencyInput
                      id="create-inv-disc"
                      value={discountAmount}
                      onValueChange={(num) =>
                        setDiscountAmount(Math.min(num, subTotal))
                      }
                      placeholder="0"
                      prefixClassName="left-3 font-bold text-slate-600"
                      className="input-modern pl-10 mt-1 font-semibold"
                    />
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="tabular-nums">
                      <span className="text-[11px] font-semibold uppercase text-slate-600 block">
                        Grand Total Invoice
                      </span>
                      <span className="text-lg font-bold text-slate-900">
                        {fmtRp(grandTotalPreview)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Link
                        href="/dashboard/invoices"
                        className="btn-secondary"
                      >
                        Batal
                      </Link>
                      <button
                        type="submit"
                        disabled={isPending}
                        className="btn-primary"
                      >
                        {isPending ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Menerbitkan...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            Terbitkan Invoice
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
