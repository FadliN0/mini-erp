import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import { todayJakartaISO } from '@/lib/invoice-terms';
import { diffCalendarDays } from '@/lib/quotation-status';
import CustomerDetailClient, {
  type CustomerActivityRow,
  type CustomerDocInvoice,
  type CustomerDocQuotation,
  type CustomerDocSalesOrder,
} from './CustomerDetailClient';

export const dynamic = 'force-dynamic';

const DORMANT_THRESHOLD_DAYS = 180; // 6 bulan tanpa order

function toDateOnly(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return iso.trim();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return todayJakartaISO(d);
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const todayISO = todayJakartaISO();

  const [
    custRes,
    soRes,
    invRes,
    qoRes,
    actRes,
    userRes,
  ] = await Promise.all([
    supabase
      .from('customers')
      .select('*, customer_addresses(*)')
      .eq('id', id)
      .single(),
    supabase
      .from('sales_orders')
      .select('id, so_number, po_number, status, grand_total, created_at', {
        count: 'exact',
      })
      .eq('customer_id', id)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('invoices')
      .select(
        'id, invoice_number, status, grand_total, amount_paid, due_date, created_at, payment_category',
        { count: 'exact' },
      )
      .eq('customer_id', id)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('quotations')
      .select('id, quotation_number, status, grand_total, valid_until, created_at', {
        count: 'exact',
      })
      .eq('customer_id', id)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('customer_activities')
      .select('*')
      .eq('customer_id', id)
      .order('activity_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.auth.getUser(),
  ]);

  if (!custRes.data) {
    notFound();
  }

  const customer = custRes.data;
  const userId = userRes.data.user?.id ?? null;
  let userRole: string | null = null;
  if (userId) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    userRole = profile?.role?.toLowerCase() ?? null;
  }

  const allSOs = soRes.data ?? [];
  const allInvoices = invRes.data ?? [];

  // Ambil pembayaran aktual dari tabel payments (source of truth konsisten dengan Dashboard & Laporan)
  const invoiceIds = allInvoices.map((inv) => inv.id);
  const paidByInvoice = new Map<string, number>();
  if (invoiceIds.length > 0) {
    const { data: payRows } = await supabase
      .from('payments')
      .select('invoice_id, amount_paid')
      .in('invoice_id', invoiceIds);
    for (const p of payRows ?? []) {
      paidByInvoice.set(
        p.invoice_id,
        (paidByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount_paid ?? 0),
      );
    }
  }

  const getEffectivePaid = (inv: (typeof allInvoices)[number]): number => {
    const st = (inv.status ?? '').toLowerCase();
    const total = Number(inv.grand_total ?? 0);
    const fromPayments = paidByInvoice.get(inv.id) ?? 0;
    const fromColumn = Number(inv.amount_paid ?? 0);
    const basePaid = Math.max(fromPayments, fromColumn);
    return st === 'paid' ? Math.max(basePaid, total) : basePaid;
  };
  const recentQuotations: CustomerDocQuotation[] = (qoRes.data ?? []).map((q) => ({
    id: q.id,
    quotation_number: q.quotation_number,
    status: q.status,
    grand_total: Number(q.grand_total ?? 0),
    valid_until: q.valid_until,
    created_at: q.created_at,
  }));

  // Hitung order terakhir & status dorman (SO non-Cancelled)
  const activeSOs = allSOs.filter((so) => {
    const s = (so.status ?? '').toLowerCase();
    return s !== 'cancelled' && s !== 'canceled';
  });
  const lastOrderRaw = activeSOs[0]?.created_at ?? null;
  const lastOrderDate = lastOrderRaw ? toDateOnly(lastOrderRaw, todayISO) : null;
  const daysSinceLastOrder = lastOrderDate
    ? Math.max(0, diffCalendarDays(todayISO, lastOrderDate))
    : null;

  const createdDate = customer.created_at
    ? toDateOnly(customer.created_at, todayISO)
    : null;
  const daysSinceCreated = createdDate
    ? Math.max(0, diffCalendarDays(todayISO, createdDate))
    : 0;

  const isDormant =
    customer.is_active &&
    ((daysSinceLastOrder !== null &&
      daysSinceLastOrder >= DORMANT_THRESHOLD_DAYS) ||
      (daysSinceLastOrder === null &&
        daysSinceCreated >= DORMANT_THRESHOLD_DAYS));

  // Hitung piutang aktif & overdue dari invoice non-Cancelled
  let activeReceivable = 0;
  let overdueReceivable = 0;
  let overdueCount = 0;
  let totalBilled = 0;

  for (const inv of allInvoices) {
    const st = (inv.status ?? '').toLowerCase();
    if (st === 'cancelled' || st === 'canceled') continue;
    const total = Number(inv.grand_total ?? 0);
    const paid = getEffectivePaid(inv);
    totalBilled += total;
    const balance = Math.max(0, total - paid);
    if (balance > 0) {
      activeReceivable += balance;
      const due = toDateOnly(inv.due_date, todayISO);
      if (diffCalendarDays(todayISO, due) > 0) {
        overdueReceivable += balance;
        overdueCount += 1;
      }
    }
  }

  const recentSalesOrders: CustomerDocSalesOrder[] = allSOs.slice(0, 15).map((so) => ({
    id: so.id,
    so_number: so.so_number,
    po_number: so.po_number,
    status: so.status,
    grand_total: Number(so.grand_total ?? 0),
    created_at: so.created_at,
  }));

  const recentInvoices: CustomerDocInvoice[] = allInvoices.slice(0, 15).map((inv) => ({
    id: inv.id,
    invoice_number: inv.invoice_number,
    status: inv.status,
    grand_total: Number(inv.grand_total ?? 0),
    amount_paid: getEffectivePaid(inv),
    due_date: inv.due_date,
    created_at: inv.created_at,
    payment_category: inv.payment_category,
  }));

  const activities: CustomerActivityRow[] = (actRes.data ?? []).map((a) => ({
    id: a.id,
    customer_id: a.customer_id,
    activity_date: a.activity_date,
    pic_contacted: a.pic_contacted,
    notes: a.notes,
    follow_up: a.follow_up,
    created_by: a.created_by,
    created_by_id: a.created_by_id,
    created_at: a.created_at,
  }));

  return (
    <CustomerDetailClient
      customer={{
        id: customer.id,
        company_name: customer.company_name,
        tax_id: customer.tax_id,
        email: customer.email,
        phone: customer.phone,
        requires_invoice_on_do: customer.requires_invoice_on_do,
        is_active: customer.is_active,
        logo_path: customer.logo_path,
        customer_addresses: customer.customer_addresses ?? [],
      }}
      todayISO={todayISO}
      userId={userId}
      userRole={userRole}
      summary={{
        activeReceivable,
        overdueReceivable,
        overdueCount,
        totalBilled,
        lastOrderDate,
        daysSinceLastOrder,
        isDormant,
        totalSoCount: soRes.count ?? allSOs.length,
        totalInvoiceCount: invRes.count ?? allInvoices.length,
        totalQuotationCount: qoRes.count ?? recentQuotations.length,
      }}
      recentSalesOrders={recentSalesOrders}
      recentInvoices={recentInvoices}
      recentQuotations={recentQuotations}
      initialActivities={activities}
    />
  );
}
