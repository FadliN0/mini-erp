import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabaseServer';
import CreateInvoiceClient, {
  type BillableSalesOrderOption,
} from './CreateInvoiceClient';

export const dynamic = 'force-dynamic';

export default async function CreateInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ so_id?: string }>;
}) {
  const supabase = await createClient();
  const sp = await searchParams;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  const role = profile?.role?.toLowerCase() ?? '';
  if (role !== 'admin' && role !== 'superadmin') {
    redirect('/dashboard/invoices');
  }

  // Blok akses langsung via URL ?so_id= apabila SO berstatus Delivery-Only
  if (sp.so_id) {
    const { data: preSo } = await supabase
      .from('sales_orders')
      .select('id, is_delivery_only')
      .eq('id', sp.so_id)
      .maybeSingle();
    if (preSo?.is_delivery_only) {
      redirect(`/dashboard/sales-orders/${preSo.id}`);
    }
  }

  // Ambil seluruh SO aktif & daftar SO yang sudah punya invoice non-Cancelled
  const [sosRes, activeInvsRes] = await Promise.all([
    supabase
      .from('sales_orders')
      .select(
        `id, so_number, po_number, status, grand_total, created_at, customer_id, address_id, quotation_id,
         customers(id, company_name),
         quotations(franco),
         sales_order_items(id, qty, unit_price, discount, total_price, part_code, part_name, unit, products(part_code, part_name, unit))`,
      )
      .eq('is_delivery_only', false)
      .not('status', 'in', '("Cancelled","Canceled")')
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('invoices')
      .select('so_id')
      .not('status', 'in', '("Cancelled","Canceled")')
      .is('canceled_at', null),
  ]);

  const invoicedSoIds = new Set(
    (activeInvsRes.data ?? []).map((inv) => inv.so_id).filter(Boolean),
  );

  const billableRaw = (sosRes.data ?? []).filter(
    (so) => !invoicedSoIds.has(so.id),
  );

  // Ambil alamat pelanggan untuk seluruh customer dari SO yang siap ditagih
  const customerIds = Array.from(
    new Set(
      billableRaw
        .map((so) => so.customer_id)
        .filter((cid): cid is string => Boolean(cid)),
    ),
  );

  const addressesByCustomer = new Map<
    string,
    Array<{
      id: string;
      address_type: string;
      complete_address: string;
      pic_name: string;
      pic_phone: string | null;
    }>
  >();

  if (customerIds.length > 0) {
    const { data: addrs } = await supabase
      .from('customer_addresses')
      .select(
        'id, customer_id, address_type, complete_address, pic_name, pic_phone, is_active',
      )
      .in('customer_id', customerIds)
      .eq('is_active', true)
      .order('is_default', { ascending: false });

    for (const a of addrs ?? []) {
      const list = addressesByCustomer.get(a.customer_id) ?? [];
      list.push({
        id: a.id,
        address_type: a.address_type,
        complete_address: a.complete_address,
        pic_name: a.pic_name,
        pic_phone: a.pic_phone,
      });
      addressesByCustomer.set(a.customer_id, list);
    }
  }

  const billableSalesOrders: BillableSalesOrderOption[] = billableRaw.map(
    (so) => {
      const custRel = Array.isArray(so.customers)
        ? so.customers[0]
        : so.customers;
      const qoRel = Array.isArray(so.quotations)
        ? so.quotations[0]
        : so.quotations;
      const rawItems = Array.isArray(so.sales_order_items)
        ? so.sales_order_items
        : [];

      const items = rawItems.map((it) => {
        const prod = Array.isArray(it.products) ? it.products[0] : it.products;
        return {
          id: it.id,
          part_code: it.part_code || prod?.part_code || '-',
          part_name: it.part_name || prod?.part_name || '-',
          unit: it.unit || prod?.unit || 'PCS',
          qty: Number(it.qty ?? 0),
          unit_price: Number(it.unit_price ?? 0),
          discount: Number(it.discount ?? 0),
          total_price: Number(it.total_price ?? 0),
        };
      });

      const subTotal = items.reduce((s, it) => s + it.total_price, 0);

      const custAddrs = addressesByCustomer.get(so.customer_id) ?? [];
      const defaultBillingAddrId =
        custAddrs.find((a) => a.address_type?.toLowerCase() === 'billing')
          ?.id ||
        custAddrs[0]?.id ||
        so.address_id;

      return {
        id: so.id,
        so_number: so.so_number,
        po_number: so.po_number,
        created_at: so.created_at,
        customer_id: so.customer_id,
        customer_name: custRel?.company_name ?? '-',
        default_address_id: defaultBillingAddrId,
        initial_franco: qoRel?.franco ?? '',
        grand_total: Number(so.grand_total ?? subTotal),
        sub_total: subTotal,
        items,
        addresses: custAddrs,
      };
    },
  );

  return (
    <CreateInvoiceClient
      billableSalesOrders={billableSalesOrders}
      initialSoId={sp.so_id ?? ''}
    />
  );
}
