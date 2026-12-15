import React from 'react';

// Badge status bersama H!-Part ERP v2.
// Palet terkunci: netral slate, aksen blue, semantik emerald (sukses/uang masuk),
// amber (peringatan/menunggu), rose (bahaya/overdue/batal).

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Record<StatusTone, string> = {
  neutral:
    'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/15',
  info:
    'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20',
  success:
    'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
  warning:
    'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25',
  danger:
    'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/25',
};

const DOT_CLASS: Record<StatusTone, string> = {
  neutral: 'bg-slate-400',
  info: 'bg-blue-600',
  success: 'bg-emerald-600',
  warning: 'bg-amber-500',
  danger: 'bg-rose-600',
};

export function StatusBadge({
  tone = 'neutral',
  dot = false,
  size = 'sm',
  title,
  className = '',
  children,
}: {
  tone?: StatusTone;
  dot?: boolean;
  size?: 'sm' | 'md';
  title?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const sizeCls =
    size === 'md'
      ? 'px-2.5 py-1 text-xs font-semibold'
      : 'px-2 py-0.5 text-[11px] font-semibold';

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-md tracking-tight whitespace-nowrap ${sizeCls} ${TONE_CLASS[tone]} ${className}`}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT_CLASS[tone]}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

export function QuotationStatusBadge({ status }: { status: string | null }) {
  switch (status) {
    case 'Draft':
      return <StatusBadge tone="neutral" dot>Draft</StatusBadge>;
    case 'Sent':
      return <StatusBadge tone="info" dot>Dikirim</StatusBadge>;
    case 'Approved':
      return <StatusBadge tone="success" dot>Disetujui</StatusBadge>;
    case 'Processed':
      return <StatusBadge tone="warning" dot>Diproses</StatusBadge>;
    case 'Cancelled':
    case 'Canceled':
      return <StatusBadge tone="danger" dot>Batal</StatusBadge>;
    case 'Rejected':
      return <StatusBadge tone="danger" dot>Ditolak</StatusBadge>;
    default:
      return <StatusBadge tone="neutral">{status || '-'}</StatusBadge>;
  }
}

export function QuotationStaleBadge({ daysOverdue }: { daysOverdue?: number }) {
  return (
    <StatusBadge
      tone="warning"
      title={
        daysOverdue && daysOverdue > 0
          ? `Lewat masa berlaku ${daysOverdue} hari`
          : 'Penawaran sudah lewat masa berlaku'
      }
      className="font-bold tabular-nums"
    >
      Expired{daysOverdue && daysOverdue > 0 ? ` (${daysOverdue}h)` : ''}
    </StatusBadge>
  );
}

export function QuotationLostBadge({ ageDays }: { ageDays?: number }) {
  return (
    <StatusBadge
      tone="danger"
      title={
        ageDays && ageDays > 0
          ? `Quotation Lost — berumur ${ageDays} hari (>30 hari) tanpa Sales Order`
          : 'Quotation Lost (>30 hari tanpa Sales Order)'
      }
      className="font-bold tabular-nums"
    >
      Lost{ageDays && ageDays > 0 ? ` (${ageDays}h)` : ''}
    </StatusBadge>
  );
}

export function SalesOrderStatusBadge({
  status,
  hasInvoice,
}: {
  status: string | null;
  hasInvoice: boolean;
}) {
  if (status === 'Cancelled') {
    return <StatusBadge tone="danger" dot>Batal</StatusBadge>;
  }

  const delivery =
    status === 'Completed'
      ? 'full'
      : status === 'Partial'
        ? 'partial'
        : 'none';

  if (hasInvoice) {
    if (delivery === 'full') {
      return <StatusBadge tone="success" dot>Terkirim &amp; Ditagih</StatusBadge>;
    }
    if (delivery === 'partial') {
      return <StatusBadge tone="info" dot>Parsial &amp; Ditagih</StatusBadge>;
    }
    return <StatusBadge tone="info" dot>Ditagih</StatusBadge>;
  }

  if (delivery === 'full') {
    return <StatusBadge tone="success" dot>Terkirim</StatusBadge>;
  }
  if (delivery === 'partial') {
    return <StatusBadge tone="warning" dot>Parsial</StatusBadge>;
  }
  return <StatusBadge tone="neutral" dot>Open</StatusBadge>;
}

export function DeliveryStatusBadge({ status }: { status: string }) {
  if (status === 'Partial') {
    return (
      <StatusBadge tone="info" dot size="md">
        Partial (Sebagian)
      </StatusBadge>
    );
  }
  if (status === 'Completed') {
    return (
      <StatusBadge tone="success" dot size="md">
        Selesai (Full)
      </StatusBadge>
    );
  }
  return (
    <StatusBadge tone="neutral" dot size="md">
      {status}
    </StatusBadge>
  );
}

export function InvoiceStatusBadge({ status }: { status: string }) {
  switch (status?.toLowerCase()) {
    case 'paid':
      return <StatusBadge tone="success" dot>Lunas</StatusBadge>;
    case 'partial':
      return <StatusBadge tone="info" dot>Parsial</StatusBadge>;
    case 'cancelled':
    case 'canceled':
      return <StatusBadge tone="danger" dot>Dibatalkan</StatusBadge>;
    case 'unpaid':
    default:
      return <StatusBadge tone="danger" dot>Belum Bayar</StatusBadge>;
  }
}
