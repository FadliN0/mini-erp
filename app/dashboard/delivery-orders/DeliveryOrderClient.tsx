"use client";
import { useMemo } from "react";
import Link from "next/link";
import type { Tables } from "@/lib/database.types";
import { DeliveryStatusBadge } from "@/components/ui/status-badges";
import { usePersistentFilters } from "@/lib/use-persistent-filters";

type DeliveryOrderListRow = Tables<"delivery_orders"> & {
  sales_orders: (Pick<Tables<"sales_orders">, "so_number" | "customer_id"> & {
    customers: Pick<Tables<"customers">, "company_name"> | null;
    sales_order_items: Pick<Tables<"sales_order_items">, "id" | "qty">[];
  }) | null;
  delivery_order_items: Pick<
    Tables<"delivery_order_items">,
    "qty_delivered" | "so_item_id"
  >[];
  calculatedStatus: "Partial" | "Completed";
};

const DO_FILTER_DEFAULTS = { q: "", customer: "" };

export default function DeliveryOrderListClient({
  initialOrders,
  userRole: _userRole = null,
}: {
  initialOrders: DeliveryOrderListRow[];
  userRole?: string | null;
}) {
  void _userRole;
  const { filters, setFilter, resetFilters, hasActiveFilters } =
    usePersistentFilters("filters:delivery-orders", DO_FILTER_DEFAULTS);
  const deliveryOrders = initialOrders;

  const customerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const doItem of deliveryOrders) {
      const cid = doItem.sales_orders?.customer_id;
      const cname = doItem.sales_orders?.customers?.company_name;
      if (cid && cname) {
        map.set(cid, cname);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [deliveryOrders]);

  const searchLower = filters.q.trim().toLowerCase();
  const filteredOrders = deliveryOrders.filter((doItem) => {
    const matchSearch =
      !searchLower ||
      doItem.do_number?.toLowerCase().includes(searchLower) ||
      (doItem.sales_orders?.so_number &&
        doItem.sales_orders.so_number.toLowerCase().includes(searchLower)) ||
      (doItem.sales_orders?.customers?.company_name &&
        doItem.sales_orders.customers.company_name
          .toLowerCase()
          .includes(searchLower));

    if (!matchSearch) return false;
    if (filters.customer && doItem.sales_orders?.customer_id !== filters.customer) {
      return false;
    }
    return true;
  });


  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-10 animate-in fade-in duration-500 text-black">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 card-modern p-6 border-l-4 border-l-teal-500">
        <div>
          <h1 className="text-2xl font-black text-slate-800">
            Surat Jalan (Delivery Order)
          </h1>
          <p className="text-sm text-slate-500 mt-1 font-medium">
            Pantau status pengiriman fisik suku cadang ke lokasi pelanggan.
          </p>
        </div>
      </div>

      <div className="card-modern p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <input
            type="text"
            placeholder="Cari berdasarkan No. DO, No. SO, atau Nama Klien..."
            className="input-modern pl-11 text-sm font-bold text-teal-900 focus:border-teal-500 focus:ring-teal-500/20 w-full"
            value={filters.q}
            onChange={(e) => setFilter("q", e.target.value)}
          />
          <svg
            className="w-5 h-5 absolute left-4 top-3 text-slate-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        <div className="md:w-72 shrink-0">
          <select
            aria-label="Filter Nama Perusahaan"
            value={filters.customer}
            onChange={(e) => setFilter("customer", e.target.value)}
            className="input-modern w-full font-semibold text-slate-700 bg-slate-50 focus:border-teal-500 focus:ring-teal-500/20"
          >
            <option value="">Semua Perusahaan</option>
            {customerOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          Reset Filter
        </button>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="card-modern p-16 text-center flex flex-col items-center justify-center border-dashed border-2 bg-slate-50/50">
          <h3 className="text-lg font-black text-slate-700">
            Tidak ada pengiriman
          </h3>
          <p className="text-sm text-slate-500 mt-1 font-medium">
            Belum ada Surat Jalan yang diterbitkan dari modul Sales Order.
          </p>
        </div>
      ) : (
        <>
          {/* ── TAMPILAN TABEL (DESKTOP) ── */}
          <div className="hidden md:block card-modern overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead className="bg-slate-50 border-b-2 border-slate-200">
                  <tr>
                    <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">
                      No. Surat Jalan
                    </th>
                    <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">
                      Ref. Sales Order
                    </th>
                    <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">
                      Tanggal Kirim
                    </th>
                    <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider">
                      Klien (Ship To)
                    </th>
                    <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider text-center">
                      Status
                    </th>
                    <th className="p-4 text-xs font-black text-slate-500 uppercase tracking-wider text-center w-32">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((doItem) => (
                    <tr
                      key={doItem.id}
                      className="hover:bg-teal-50/50 transition-colors group"
                    >
                      <td className="p-4">
                        <div className="font-mono text-sm font-black text-teal-700">
                          {doItem.do_number}
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="inline-block bg-slate-100 border border-slate-200 px-2.5 py-1 rounded text-[11px] font-mono font-bold text-slate-600 shadow-sm">
                          {doItem.sales_orders?.so_number || "-"}
                        </div>
                      </td>
                      <td className="p-4 text-sm font-bold text-slate-700">
                        {new Date(
                          doItem.delivery_date || doItem.created_at || "",
                        ).toLocaleDateString("id-ID", {
                          day: "2-digit",
                          month: "long",
                          year: "numeric",
                        })}
                      </td>
                      <td className="p-4 text-sm font-black text-slate-800 uppercase">
                        {doItem.sales_orders?.customers?.company_name || (
                          <span className="text-rose-400 italic">
                            Klien Terhapus
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <DeliveryStatusBadge status={doItem.calculatedStatus} />
                      </td>
                      <td className="p-4 text-center">
                        <Link
                          href={`/dashboard/delivery-orders/${doItem.id}`}
                          className="text-xs font-bold text-teal-700 bg-white border border-teal-200 hover:bg-teal-600 hover:text-white hover:border-teal-600 px-4 py-2 rounded-xl transition-all shadow-sm inline-flex items-center gap-1.5 w-full justify-center"
                        >
                          Buka
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── TAMPILAN KARTU (MOBILE) ── */}
          <div className="md:hidden space-y-3">
            {filteredOrders.map((doItem) => (
              <Link
                key={doItem.id}
                href={`/dashboard/delivery-orders/${doItem.id}`}
                className="block card-modern p-4 active:scale-[0.99] transition-transform"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-black text-teal-700 truncate">
                      {doItem.do_number}
                    </div>
                    <div className="mt-1 inline-block bg-slate-100 border border-slate-200 px-2 py-0.5 rounded text-[10px] font-mono font-bold text-slate-600">
                      SO: {doItem.sales_orders?.so_number || "-"}
                    </div>
                  </div>
                  <DeliveryStatusBadge status={doItem.calculatedStatus} />
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-400 font-bold uppercase tracking-wider w-20 shrink-0">
                      Klien
                    </span>
                    <span className="font-black text-slate-800 uppercase truncate">
                      {doItem.sales_orders?.customers?.company_name || (
                        <span className="text-rose-400 italic normal-case">
                          Klien Terhapus
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-400 font-bold uppercase tracking-wider w-20 shrink-0">
                      Tgl Kirim
                    </span>
                    <span className="font-bold text-slate-700">
                      {new Date(
                        doItem.delivery_date || doItem.created_at || "",
                      ).toLocaleDateString("id-ID", {
                        day: "2-digit",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-end gap-1.5 text-xs font-bold text-teal-700">
                  Buka detail
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
