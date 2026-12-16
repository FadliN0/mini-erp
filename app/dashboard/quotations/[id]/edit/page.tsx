import { createClient } from "@/lib/supabaseServer";
import { notFound, redirect } from "next/navigation";
import {
  getQuotationLostInfo,
  isQuotationCancelled,
} from "@/lib/quotation-status";
import EditQuotationClient from "./EditQuotationClient";

export const dynamic = "force-dynamic";

export default async function EditQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const role = profile?.role?.toLowerCase() ?? "";
  if (role !== "admin" && role !== "superadmin") {
    redirect("/dashboard/quotations");
  }

  const [productsRes, subcodesRes, customerRes, quoteRes] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("part_code"),

    supabase
      .from("product_subcodes")
      .select("product_id, sub_code")
      .order("sub_code", { ascending: true }),

    supabase
      .from("customers")
      .select("*")
      .eq("is_active", true)
      .order("company_name"),

    supabase.from("quotations").select("*").eq("id", id).single(),
  ]);

  const subcodesByProduct: Record<string, string[]> = {};
  for (const sc of subcodesRes.data ?? []) {
    const list = subcodesByProduct[sc.product_id] ?? [];
    list.push(sc.sub_code);
    subcodesByProduct[sc.product_id] = list;
  }

  const quote = quoteRes.data;
  let products = productsRes.data ?? [];
  let customers = customerRes.data ?? [];

  if (!quote) notFound();
  if (isQuotationCancelled(quote.status) || getQuotationLostInfo(quote).isLost) {
    redirect(`/dashboard/quotations/${id}`);
  }

  const [addressesRes, itemsRes] = await Promise.all([
    supabase
      .from("customer_addresses")
      .select("*")
      .eq("customer_id", quote.customer_id)
      .order("site_code", { ascending: true, nullsFirst: false })
      .order("is_default", { ascending: false }),
    supabase
      .from("quotation_items")
      .select(`*, products(part_code, part_name, unit, price, remark)`)
      .eq("quotation_id", id),
  ]);

  const addresses = (addressesRes.data ?? []).filter(
    (a) => a.is_active || a.id === quote.address_id,
  );

  // Pertahankan pelanggan/produk lama yang sudah terikat di dokumen ini meski sekarang nonaktif
  if (quote.customer_id && !customers.some((c) => c.id === quote.customer_id)) {
    const { data: currentCust } = await supabase
      .from("customers")
      .select("*")
      .eq("id", quote.customer_id)
      .maybeSingle();
    if (currentCust) customers = [currentCust, ...customers];
  }

  const existingItemProdIds = Array.from(
    new Set((itemsRes.data ?? []).map((i) => i.product_id).filter(Boolean)),
  );
  const loadedProdIdSet = new Set(products.map((p) => p.id));
  const missingProdIds = existingItemProdIds.filter(
    (pid) => !loadedProdIdSet.has(pid),
  );
  if (missingProdIds.length > 0) {
    const { data: extraProds } = await supabase
      .from("products")
      .select("*")
      .in("id", missingProdIds);
    if (extraProds && extraProds.length > 0) {
      products = [...extraProds, ...products];
    }
  }

  const itemsData = itemsRes.data;

  const initialItems = (itemsData || []).map((i) => ({
    product_id: i.product_id,
    part_code: i.products?.part_code ?? "",
    part_name: i.products?.part_name ?? "",
    sub_code: i.sub_code ?? "",
    unit: i.products?.unit ?? "",
    qty: i.qty,
    unit_price: i.unit_price,
    discount: i.discount ?? 0,
    remark: i.products?.remark ?? "",
    _db_price: i.products?.price ?? i.unit_price,
    _db_remark: i.products?.remark ?? "",
  }));

  return (
    <EditQuotationClient
      id={id}
      products={products || []}
      subcodesByProduct={subcodesByProduct}
      customers={customers || []}
      initialAddresses={addresses}
      initialQuotationNumber={quote.quotation_number}
      initialValidUntil={quote.valid_until || ""}
      initialCustomerId={quote.customer_id}
      initialAddressId={quote.address_id}
      initialMrNumber={quote.mr_number || ""}
      initialNotes={quote.notes || ""}
      initialFranco={quote.franco || ""}
      initialItems={initialItems}
      initialGrandTotal={quote.grand_total || 0}
    />
  );
}
