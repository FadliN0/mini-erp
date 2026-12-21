'use client';

import React from 'react';
import { StatusBadge } from '@/components/ui/status-badges';
import type { MonitoringOrderRow } from '../queries';

export type MonitoringTab =
  | 'pesanan'
  | 'margin'
  | 'qo-expired'
  | 'qo-lost'
  | 'piutang';

export type OrderAlertFilter =
  | 'attention'
  | 'all'
  | 'overdue'
  | 'old_no_do'
  | 'done_no_inv'
  | 'not_purchased';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ags',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function fmtMonthKey(key: string): string {
  const [y, m] = key.split('-');
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12) return `${MONTH_LABELS[idx]} ${y}`;
  return key;
}

export function PurchaseBadge({
  status,
}: {
  status: MonitoringOrderRow['purchase_status'];
}) {
  if (status === 'sudah') {
    return <StatusBadge tone="success">Sudah</StatusBadge>;
  }
  if (status === 'sebagian') {
    return <StatusBadge tone="info">Sebagian</StatusBadge>;
  }
  return <StatusBadge tone="warning">Belum</StatusBadge>;
}

export function DeliveryBadge({
  status,
}: {
  status: MonitoringOrderRow['delivery_status'];
}) {
  if (status === 'selesai') {
    return <StatusBadge tone="success">Selesai</StatusBadge>;
  }
  if (status === 'dalam') {
    return <StatusBadge tone="info">Sebagian</StatusBadge>;
  }
  return <StatusBadge tone="neutral">Belum</StatusBadge>;
}

export function InvoiceBadge({
  status,
}: {
  status: MonitoringOrderRow['invoice_status'];
}) {
  if (status === 'terbit') {
    return <StatusBadge tone="success">Terbit</StatusBadge>;
  }
  if (status === 'tidak_ditagih') {
    return <StatusBadge tone="neutral">Tidak Ditagih</StatusBadge>;
  }
  return <StatusBadge tone="neutral">Belum</StatusBadge>;
}

export function PaymentBadge({
  status,
}: {
  status: MonitoringOrderRow['payment_status'];
}) {
  switch (status) {
    case 'lunas':
      return <StatusBadge tone="success">Lunas</StatusBadge>;
    case 'overdue':
      return <StatusBadge tone="danger">Overdue</StatusBadge>;
    case 'partial':
      return <StatusBadge tone="info">Partial</StatusBadge>;
    case 'belum':
      return <StatusBadge tone="warning">Belum</StatusBadge>;
    case 'tidak_ditagih':
      return <StatusBadge tone="neutral">Tidak Ditagih</StatusBadge>;
    default:
      return <span className="text-xs text-slate-600">-</span>;
  }
}
