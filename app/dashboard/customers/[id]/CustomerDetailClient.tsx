'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Calendar,
  Clock,
  FileText,
  Mail,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Phone,
  Plus,
  Power,
  Receipt,
  Trash2,
  UserCheck,
} from 'lucide-react';
import DetailLayout, {
  type DetailSummaryCard,
  type DetailTabItem,
} from '@/components/ui/DetailLayout';
import Modal from '@/components/ui/Modal';
import CustomerAvatar from '@/components/ui/CustomerAvatar';
import EmptyState from '@/components/ui/EmptyState';
import {
  InvoiceStatusBadge,
  QuotationStatusBadge,
  SalesOrderStatusBadge,
  StatusBadge,
} from '@/components/ui/status-badges';
import { useToast } from '@/components/ui/Alert';
import { fmtDateID, fmtRp } from '@/lib/format';
import { getErrorMessage } from '@/lib/errors';
import {
  addCustomerActivityAction,
  deleteCustomerActivityAction,
  toggleCustomerActiveAction,
  updateCustomerAddressSiteAction,
} from '../actions';
import CustomerFormModal, {
  type CustomerAddressRow,
  type CustomerEditable,
} from '../CustomerFormModal';

export type CustomerDocSalesOrder = {
  id: string;
  so_number: string;
  po_number: string | null;
  status: string | null;
  grand_total: number;
  created_at: string | null;
};

export type CustomerDocInvoice = {
  id: string;
  invoice_number: string;
  status: string | null;
  grand_total: number;
  amount_paid: number;
  due_date: string | null;
  created_at: string | null;
  payment_category: string | null;
};

export type CustomerDocQuotation = {
  id: string;
  quotation_number: string;
  status: string | null;
  grand_total: number;
  valid_until: string | null;
  created_at: string | null;
};

export type CustomerActivityRow = {
  id: string;
  customer_id: string;
  activity_date: string;
  pic_contacted: string | null;
  notes: string;
  follow_up: string | null;
  created_by: string | null;
  created_by_id: string | null;
  created_at: string;
};

type Props = {
  customer: CustomerEditable;
  todayISO: string;
  userId: string | null;
  userRole: string | null;
  summary: {
    activeReceivable: number;
    overdueReceivable: number;
    overdueCount: number;
    totalBilled: number;
    lastOrderDate: string | null;
    daysSinceLastOrder: number | null;
    isDormant: boolean;
    totalSoCount: number;
    totalInvoiceCount: number;
    totalQuotationCount: number;
  };
  recentSalesOrders: CustomerDocSalesOrder[];
  recentInvoices: CustomerDocInvoice[];
  recentQuotations: CustomerDocQuotation[];
  initialActivities: CustomerActivityRow[];
};

export default function CustomerDetailClient({
  customer,
  todayISO,
  userId,
  userRole,
  summary,
  recentSalesOrders,
  recentInvoices,
  recentQuotations,
  initialActivities,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const canMutate = userRole === 'admin' || userRole === 'superadmin';
  const canLogActivity =
    userRole === 'admin' ||
    userRole === 'atasan' ||
    userRole === 'superadmin';

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [isSavingActivity, startActivityTransition] = useTransition();
  const [deletingActivityId, setDeletingActivityId] = useState<string | null>(
    null,
  );

  // Form state aktivitas (CRM ringan)
  const [activityDate, setActivityDate] = useState(todayISO);
  const [picContacted, setPicContacted] = useState('');
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState('');

  // Modal cepat edit Kode Site pada alamat yang sudah ada (Modul 4)
  const [editingSiteAddr, setEditingSiteAddr] =
    useState<CustomerAddressRow | null>(null);
  const [siteCode, setSiteCode] = useState('');
  const [siteName, setSiteName] = useState('');
  const [siteIsActive, setSiteIsActive] = useState(true);
  const [isSavingSite, setIsSavingSite] = useState(false);

  const existingSiteOptions = (() => {
    const byCode = new Map<string, string>();
    for (const a of customer.customer_addresses) {
      const code = a.site_code?.trim().toUpperCase() || '';
      if (!code) continue;
      const name = a.site_name?.trim() || '';
      const prev = byCode.get(code) ?? '';
      if (!prev && name) byCode.set(code, name);
      else if (!byCode.has(code)) byCode.set(code, name);
    }
    return Array.from(byCode.entries())
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.code.localeCompare(b.code));
  })();

  const openEditAddrSiteModal = (addr: CustomerAddressRow) => {
    setEditingSiteAddr(addr);
    setSiteCode(addr.site_code || '');
    setSiteName(addr.site_name || '');
    setSiteIsActive(addr.is_active ?? true);
  };

  const handleSaveAddrSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSiteAddr) return;
    setIsSavingSite(true);
    try {
      const res = await updateCustomerAddressSiteAction({
        id: editingSiteAddr.id,
        customer_id: customer.id,
        site_code: siteCode,
        site_name: siteName,
        is_active: siteIsActive,
      });
      if (!res.success) throw new Error(res.error);
      toast.success('Kode site alamat berhasil diperbarui.');
      setEditingSiteAddr(null);
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal Menyimpan Kode Site');
    } finally {
      setIsSavingSite(false);
    }
  };

  const picSuggestions = Array.from(
    new Set(
      (customer.customer_addresses ?? [])
        .map((a) => a.pic_name?.trim())
        .filter((v): v is string => Boolean(v)),
    ),
  );

  const handleToggleActive = async () => {
    const nextActive = !customer.is_active;
    const verb = nextActive ? 'mengaktifkan' : 'menonaktifkan';
    if (
      !window.confirm(
        `Yakin ingin ${verb} pelanggan "${customer.company_name}"?${
          !nextActive
            ? '\nPelanggan nonaktif tidak akan muncul di pilihan form dokumen baru, namun seluruh dokumen lama tetap utuh.'
            : ''
        }`,
      )
    ) {
      return;
    }

    setIsToggling(true);
    try {
      const res = await toggleCustomerActiveAction(customer.id, nextActive);
      if (!res.success) throw new Error(res.error);
      toast.success(
        `Pelanggan berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      );
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal');
    } finally {
      setIsToggling(false);
    }
  };

  const handleAddActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim()) {
      toast.error('Isi catatan aktivitas wajib diisi.');
      return;
    }

    startActivityTransition(async () => {
      const res = await addCustomerActivityAction({
        customer_id: customer.id,
        activity_date: activityDate,
        pic_contacted: picContacted,
        notes,
        follow_up: followUp,
      });

      if (!res.success) {
        toast.error(res.error, 'Gagal Menyimpan');
        return;
      }

      setNotes('');
      setFollowUp('');
      setPicContacted('');
      setActivityDate(todayISO);
      toast.success('Catatan aktivitas berhasil ditambahkan.');
      router.refresh();
    });
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!window.confirm('Hapus catatan aktivitas ini?')) return;
    setDeletingActivityId(activityId);
    try {
      const res = await deleteCustomerActivityAction(activityId, customer.id);
      if (!res.success) throw new Error(res.error);
      toast.info('Catatan aktivitas dihapus.');
      router.refresh();
    } catch (err) {
      toast.error(getErrorMessage(err), 'Gagal');
    } finally {
      setDeletingActivityId(null);
    }
  };

  const statusBadge = (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {customer.is_active ? (
        <StatusBadge tone="success" dot>
          Aktif
        </StatusBadge>
      ) : (
        <StatusBadge tone="neutral" dot>
          Nonaktif
        </StatusBadge>
      )}
      {summary.isDormant && (
        <StatusBadge tone="warning" dot>
          Dorman (&gt;6 bln)
        </StatusBadge>
      )}
      {customer.requires_invoice_on_do && (
        <StatusBadge tone="info">Ref INV di DO</StatusBadge>
      )}
    </div>
  );

  const summaryCards: DetailSummaryCard[] = [
    {
      label: 'Total Piutang Aktif',
      value: fmtRp(summary.activeReceivable),
      hint:
        summary.overdueCount > 0
          ? `${summary.overdueCount} invoice overdue (${fmtRp(summary.overdueReceivable)})`
          : summary.activeReceivable > 0
            ? 'Semua piutang belum jatuh tempo'
            : 'Tidak ada piutang beredar',
      tone:
        summary.overdueCount > 0
          ? 'danger'
          : summary.activeReceivable > 0
            ? 'accent'
            : 'success',
    },
    {
      label: 'Order Terakhir',
      value: summary.lastOrderDate ? fmtDateID(summary.lastOrderDate) : '-',
      hint:
        summary.daysSinceLastOrder !== null
          ? `${summary.daysSinceLastOrder} hari lalu${summary.isDormant ? ' · Dorman' : ''}`
          : 'Belum ada Sales Order tercatat',
      tone: summary.isDormant ? 'warning' : 'default',
    },
    {
      label: 'Riwayat Transaksi',
      value: `${summary.totalSoCount} SO · ${summary.totalInvoiceCount} Inv`,
      hint: `${summary.totalQuotationCount} Quotation · Total tagihan ${fmtRp(summary.totalBilled)}`,
    },
    {
      label: 'Aktivitas Follow-up',
      value: `${initialActivities.length} Catatan`,
      hint:
        initialActivities.length > 0
          ? `Terakhir: ${fmtDateID(initialActivities[0].activity_date)}`
          : 'Belum ada log aktivitas manual',
    },
  ];

  const overviewTabContent = (
    <div className="space-y-5">
      {/* Identitas Perusahaan */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3.5">
          Informasi Perusahaan
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-sm">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5" />
              NPWP
            </span>
            <p className="font-mono font-semibold text-slate-800 mt-1 text-xs sm:text-sm">
              {customer.tax_id || '-'}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <Mail className="w-3.5 h-3.5" />
              Email Kantor
            </span>
            <p className="font-semibold text-slate-800 mt-1 text-xs sm:text-sm break-words">
              {customer.email || '-'}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <Phone className="w-3.5 h-3.5" />
              Telepon Kantor
            </span>
            <p className="font-mono font-semibold text-slate-800 mt-1 text-xs sm:text-sm">
              {customer.phone || '-'}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5" />
              Ref. Invoice di DO
            </span>
            <p className="font-semibold text-slate-800 mt-1 text-xs sm:text-sm">
              {customer.requires_invoice_on_do
                ? 'Aktif (Tampil No. INV di DO)'
                : 'Standar (Tidak wajib)'}
            </p>
          </div>
        </div>
      </div>

      {/* Daftar Alamat, Site & Kontak PIC */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Alamat, Site &amp; Kontak PIC ({customer.customer_addresses.length})
            </h2>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Kode site unik per customer pada alamat pengiriman. Tagihan Invoice tetap ditujukan ke alamat Billing (HO).
            </p>
          </div>
        </div>

        {customer.customer_addresses.length === 0 ? (
          <EmptyState
            icon={<MapPin className="w-5 h-5" />}
            title="Belum ada alamat terdaftar"
            description="Tambahkan alamat billing atau shipping/site lewat tombol Edit."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {customer.customer_addresses.map((addr) => {
              const isInactive = addr.is_active === false;
              return (
                <div
                  key={addr.id}
                  className={`p-4 rounded-xl border space-y-2 ${
                    isInactive
                      ? 'bg-slate-50/50 border-slate-200/50 opacity-75'
                      : 'bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        tone={addr.address_type === 'Billing' ? 'info' : 'neutral'}
                      >
                        {addr.address_type}
                      </StatusBadge>
                      {addr.is_default && (
                        <StatusBadge tone="success">Utama</StatusBadge>
                      )}
                      {addr.site_code && (
                        <span
                          title={addr.site_name || undefined}
                          className="font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded"
                        >
                          {addr.site_code}
                          {addr.site_name ? ` - ${addr.site_name}` : ''}
                        </span>
                      )}
                      {isInactive && (
                        <StatusBadge tone="neutral" dot>
                          Nonaktif
                        </StatusBadge>
                      )}
                    </div>
                    <span className="text-xs font-mono text-slate-500">
                      {addr.pic_phone || '-'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    PIC: {addr.pic_name}
                  </p>
                  <p className="text-xs text-slate-600 whitespace-pre-line leading-relaxed">
                    {addr.complete_address}
                  </p>
                  {canMutate && (
                    <div className="pt-1 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditAddrSiteModal(addr)}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        {addr.site_code ? (
                          <Pencil className="w-3 h-3" />
                        ) : (
                          <Plus className="w-3 h-3" />
                        )}
                        {addr.site_code ? 'Edit Kode Site' : 'Beri Kode Site'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dokumen Terbaru: Invoice + Sales Order */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Invoice Terbaru */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Invoice Terbaru
            </h3>
            <span className="text-[11px] text-slate-600 tabular-nums">
              Menampilkan {recentInvoices.length} dari {summary.totalInvoiceCount}
            </span>
          </div>
          {recentInvoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600">
              Belum ada invoice untuk pelanggan ini.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel invoice terbaru pelanggan"
              className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            >
              <table className="w-full text-left text-xs border-collapse min-w-[480px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                      No. Invoice
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                      Jatuh Tempo
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                      Total / Sisa
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-center">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentInvoices.map((inv) => {
                    const sisa = Math.max(0, inv.grand_total - inv.amount_paid);
                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-slate-50 transition-colors"
                      >
                        <td className="px-3.5 py-2.5">
                          <Link
                            href={`/dashboard/invoices/${inv.id}`}
                            className="font-mono font-semibold text-blue-600 hover:text-blue-700"
                          >
                            {inv.invoice_number}
                          </Link>
                          <div className="text-[11px] text-slate-600">
                            {inv.created_at ? fmtDateID(inv.created_at) : '-'}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                          {inv.due_date ? fmtDateID(inv.due_date) : '-'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {fmtRp(inv.grand_total)}
                          </div>
                          {sisa > 0 &&
                            (inv.status ?? '').toLowerCase() !== 'cancelled' && (
                              <div className="text-[11px] text-rose-600 font-medium">
                                Sisa {fmtRp(sisa)}
                              </div>
                            )}
                        </td>
                        <td className="px-3.5 py-2.5 text-center">
                          <InvoiceStatusBadge status={inv.status ?? 'Unpaid'} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sales Order Terbaru */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Sales Order Terbaru
            </h3>
            <span className="text-[11px] text-slate-600 tabular-nums">
              Menampilkan {recentSalesOrders.length} dari {summary.totalSoCount}
            </span>
          </div>
          {recentSalesOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600">
              Belum ada Sales Order untuk pelanggan ini.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel sales order terbaru pelanggan"
              className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
            >
              <table className="w-full text-left text-xs border-collapse min-w-[460px]">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                      No. SO / PO
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                      Tanggal
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                      Nilai SO
                    </th>
                    <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-center">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentSalesOrders.map((so) => (
                    <tr
                      key={so.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-3.5 py-2.5">
                        <Link
                          href={`/dashboard/sales-orders/${so.id}`}
                          className="font-mono font-semibold text-blue-600 hover:text-blue-700"
                        >
                          {so.so_number}
                        </Link>
                        {so.po_number && (
                          <div className="text-[11px] text-slate-600 truncate max-w-[180px]">
                            PO: {so.po_number}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                        {so.created_at ? fmtDateID(so.created_at) : '-'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                        {fmtRp(so.grand_total)}
                      </td>
                      <td className="px-3.5 py-2.5 text-center">
                        <SalesOrderStatusBadge
                          status={so.status}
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
      </div>

      {/* Quotation Terbaru */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Penawaran (Quotation) Terbaru
          </h3>
          <span className="text-[11px] text-slate-600 tabular-nums">
            Menampilkan {recentQuotations.length} dari{' '}
            {summary.totalQuotationCount}
          </span>
        </div>
        {recentQuotations.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-600">
            Belum ada penawaran (Quotation) untuk pelanggan ini.
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel penawaran terbaru pelanggan"
            className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <table className="w-full text-left text-xs border-collapse min-w-[540px]">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                    No. Quotation
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                    Tanggal Dibuat
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500">
                    Berlaku s/d
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-right">
                    Nilai Penawaran
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold uppercase text-[11px] text-slate-500 text-center">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentQuotations.map((qo) => (
                  <tr
                    key={qo.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="px-3.5 py-2.5">
                      <Link
                        href={`/dashboard/quotations/${qo.id}`}
                        className="font-mono font-semibold text-blue-600 hover:text-blue-700"
                      >
                        {qo.quotation_number}
                      </Link>
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                      {qo.created_at ? fmtDateID(qo.created_at) : '-'}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600 whitespace-nowrap">
                      {qo.valid_until ? fmtDateID(qo.valid_until) : '-'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {fmtRp(qo.grand_total)}
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      <QuotationStatusBadge status={qo.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );

  const activityTabContent = (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Form Catat Aktivitas Manual */}
      {canLogActivity && (
        <form
          onSubmit={handleAddActivity}
          className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <MessageSquarePlus className="w-4 h-4 text-blue-600" />
              Catat Aktivitas / Follow-up
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekam komunikasi penagihan, konfirmasi pesanan, atau catatan PIC.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="label-modern">Tanggal</label>
              <input
                type="date"
                required
                value={activityDate}
                onChange={(e) => setActivityDate(e.target.value)}
                className="input-modern mt-1"
              />
            </div>

            <div>
              <label className="label-modern">PIC yang Dihubungi</label>
              <input
                type="text"
                list="customer-pic-list"
                value={picContacted}
                onChange={(e) => setPicContacted(e.target.value)}
                placeholder="Nama PIC / bagian finance"
                className="input-modern mt-1"
              />
              {picSuggestions.length > 0 && (
                <datalist id="customer-pic-list">
                  {picSuggestions.map((pic) => (
                    <option key={pic} value={pic} />
                  ))}
                </datalist>
              )}
            </div>

            <div>
              <label className="label-modern">Isi Catatan</label>
              <textarea
                required
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Follow-up invoice INV-xxx via WhatsApp, PIC konfirmasi berkas sudah masuk finance..."
                className="input-modern mt-1 resize-none"
              />
            </div>

            <div>
              <label className="label-modern">Tindak Lanjut (Opsional)</label>
              <input
                type="text"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Contoh: Cek transfer tgl 15 / kirim ulang softcopy"
                className="input-modern mt-1"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingActivity}
            className="btn-primary w-full text-xs"
          >
            {isSavingActivity ? 'Menyimpan...' : 'Simpan Catatan Aktivitas'}
          </button>
        </form>
      )}

      {/* Timeline Aktivitas */}
      <div
        className={`${
          canLogActivity ? 'lg:col-span-8' : 'lg:col-span-12'
        } bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Log Aktivitas Pelanggan
            </h3>
            <p className="text-[11px] text-slate-600">
              Urutan dari aktivitas terbaru.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {initialActivities.length} catatan
          </span>
        </div>

        {initialActivities.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="Belum ada catatan aktivitas"
              description="Gunakan formulir di samping untuk mencatat hasil follow-up penagihan atau komunikasi dengan PIC pelanggan."
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {initialActivities.map((act) => {
              const canDelete =
                userRole === 'superadmin' ||
                userRole === 'atasan' ||
                (userId && act.created_by_id === userId);
              return (
                <div
                  key={act.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 transition-colors space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        {fmtDateID(act.activity_date)}
                      </span>
                      {act.pic_contacted && (
                        <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                          <UserCheck className="w-3.5 h-3.5 text-slate-600" />
                          PIC: {act.pic_contacted}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-600 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {act.created_by || 'Pengguna'}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={deletingActivityId === act.id}
                          onClick={() => handleDeleteActivity(act.id)}
                          title="Hapus Catatan"
                          aria-label="Hapus catatan aktivitas"
                          className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-slate-600 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                    {act.notes}
                  </p>

                  {act.follow_up && (
                    <div className="inline-flex items-start gap-1.5 text-xs bg-amber-50/80 text-amber-800 border border-amber-200/80 px-2.5 py-1.5 rounded-lg">
                      <span className="font-semibold shrink-0">
                        Tindak lanjut:
                      </span>
                      <span>{act.follow_up}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const tabs: DetailTabItem[] = [
    {
      id: 'overview',
      label: 'Ringkasan & Transaksi',
      content: overviewTabContent,
    },
    {
      id: 'activities',
      label: 'Aktivitas',
      count: initialActivities.length,
      content: activityTabContent,
    },
  ];

  return (
    <>
      <DetailLayout
        backHref="/dashboard/customers"
        backLabel="Kembali ke Master Pelanggan"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Master Pelanggan', href: '/dashboard/customers' },
          { label: customer.company_name },
        ]}
        leadingVisual={
          <CustomerAvatar
            companyName={customer.company_name}
            logoPath={customer.logo_path}
            size="detail"
          />
        }
        title={customer.company_name}
        subtitle={
          customer.tax_id
            ? `NPWP ${customer.tax_id}${customer.email ? ` · ${customer.email}` : ''}`
            : customer.email || 'Profil pelanggan B2B & riwayat transaksi'
        }
        statusBadge={statusBadge}
        actions={
          canMutate ? (
            <>
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="btn-secondary text-xs"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                disabled={isToggling}
                onClick={handleToggleActive}
                className="btn-secondary text-xs"
              >
                <Power className="w-3.5 h-3.5" />
                {customer.is_active ? 'Nonaktifkan' : 'Aktifkan'}
              </button>
              {customer.is_active && (
                <Link
                  href="/dashboard/quotations/create"
                  className="btn-primary text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Buat Quotation
                </Link>
              )}
            </>
          ) : undefined
        }
        summaryCards={summaryCards}
        tabs={tabs}
        defaultTab="overview"
      />

      <CustomerFormModal
        isOpen={canMutate && isEditOpen}
        mode="edit"
        customer={customer}
        onClose={() => setIsEditOpen(false)}
        onSaved={() => router.refresh()}
      />

      <Modal
        isOpen={canMutate && Boolean(editingSiteAddr)}
        onClose={() => {
          if (!isSavingSite) setEditingSiteAddr(null);
        }}
        title={
          editingSiteAddr
            ? `Atur Kode Site - [${editingSiteAddr.address_type}] ${editingSiteAddr.pic_name}`
            : 'Atur Kode Site'
        }
      >
        <form onSubmit={handleSaveAddrSite} className="space-y-4">
          {editingSiteAddr && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              {editingSiteAddr.complete_address}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="site-code-input" className="label-modern">
                Kode Site
              </label>
              {existingSiteOptions.length > 0 && (
                <datalist id="detail-site-codes-datalist">
                  {existingSiteOptions.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.name ? `${opt.code} - ${opt.name}` : opt.code}
                    </option>
                  ))}
                </datalist>
              )}
              <input
                id="site-code-input"
                type="text"
                list="detail-site-codes-datalist"
                value={siteCode}
                onChange={(e) => {
                  const nextCode = e.target.value.toUpperCase();
                  setSiteCode(nextCode);
                  if (!siteName.trim()) {
                    const matched = existingSiteOptions.find(
                      (o) => o.code === nextCode.trim(),
                    );
                    if (matched?.name) setSiteName(matched.name);
                  }
                }}
                placeholder="mis. TBG"
                className="input-modern mt-1 font-mono font-bold uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="site-name-input" className="label-modern">
                Nama Site (opsional)
              </label>
              <input
                id="site-name-input"
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="mis. Site Tabang"
                className="input-modern mt-1"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={siteIsActive}
              onChange={(e) => setSiteIsActive(e.target.checked)}
              className="w-4 h-4 accent-blue-600"
            />
            Alamat / Site Aktif (muncul di pilihan dokumen baru)
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSavingSite}
              onClick={() => setEditingSiteAddr(null)}
              className="btn-secondary text-xs"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingSite}
              className="btn-primary text-xs"
            >
              {isSavingSite ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
