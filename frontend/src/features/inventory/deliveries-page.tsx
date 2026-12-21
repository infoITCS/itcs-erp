import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/forms/FormField.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { queryKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createDeliveryNote,
  deliverDeliveryNote,
  dispatchDeliveryNote,
  getDeliveryFormOptions,
  listDeliveryNotes,
  type DeliveryNote,
} from "./api.ts";

export default function DeliveryNotesPage() {
  const queryClient = useQueryClient();
  const canManage = useHasPermission(["deliveries:create", "inventory:manage"]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [salesOrderId, setSalesOrderId] = useState("");
  const [location, setLocation] = useState("MAIN");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const debouncedQ = useDebouncedValue(q, 300);

  const params = { q: debouncedQ || undefined, status: status || undefined, limit: 50 };
  const deliveries = useQuery({
    queryKey: queryKeys.list("deliveries", params),
    queryFn: () => listDeliveryNotes(params),
  });
  const options = useQuery({
    queryKey: ["deliveries", "form-options"],
    queryFn: getDeliveryFormOptions,
    enabled: open,
  });

  const create = useMutation({
    mutationFn: () =>
      createDeliveryNote({
        customerId,
        salesOrderId: salesOrderId || undefined,
        location: location || "MAIN",
        carrier: carrier.trim() || undefined,
        trackingNumber: trackingNumber.trim() || undefined,
        lines: [{ productId, quantity }],
      }),
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["deliveries"] });
    },
  });

  const dispatch = useMutation({
    mutationFn: dispatchDeliveryNote,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["deliveries"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });

  const deliver = useMutation({
    mutationFn: deliverDeliveryNote,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["deliveries"] });
    },
  });

  const rows = deliveries.data?.items ?? [];

  const columns: DataTableColumn<DeliveryNote>[] = [
    {
      id: "number",
      header: "Delivery Note",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.deliveryNumber}</p>
          <p className="text-xs text-slate-600">{row.customer?.displayName ?? "—"}</p>
        </div>
      ),
    },
    {
      id: "so",
      header: "Sales Order",
      cell: (row) => <span className="font-mono text-xs text-slate-600">{row.salesOrder?.salesOrderNumber ?? "Standalone"}</span>,
    },
    {
      id: "date",
      header: "Date / Warehouse",
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <p>{formatDate(row.deliveryDate)}</p>
          <p className="text-slate-500">{row.location}</p>
        </div>
      ),
    },
    {
      id: "carrier",
      header: "Carrier / Tracking",
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.carrier || row.trackingNumber ? `${row.carrier ?? ""} ${row.trackingNumber ?? ""}`.trim() : "—"}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} />,
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex justify-end gap-2">
          {row.status === "DRAFT" && canManage ? (
            <Button className="h-8 px-2.5 text-xs" onClick={() => dispatch.mutate(row.id)} disabled={dispatch.isPending}>
              Dispatch Stock
            </Button>
          ) : null}
          {row.status === "DISPATCHED" && canManage ? (
            <Button variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => deliver.mutate(row.id)}>
              Mark Delivered
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <header className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-800">Inventory / Delivery Notes</p>
          <h1 className="text-3xl font-semibold text-slate-950">Delivery Notes</h1>
          <p className="mt-1 text-sm text-slate-600">
            Create outbound delivery notes, dispatch stock from warehouse, and confirm customer delivery.
          </p>
        </div>
        {canManage ? <Button onClick={() => setOpen(true)}>New Delivery Note</Button> : null}
      </header>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
        <Input placeholder="Search DN #, customer, tracking…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select
          className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="DISPATCHED">DISPATCHED</option>
          <option value="DELIVERED">DELIVERED</option>
        </select>
        <Button variant="secondary" className="h-10" onClick={() => { setQ(""); setStatus(""); }}>
          Reset
        </Button>
      </div>

      {dispatch.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {getApiErrorMessage(dispatch.error)}
        </div>
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={deliveries.isPending}
        emptyMessage="No delivery notes yet. Create one to dispatch customer shipments."
      />

      <Modal open={open} title="New Delivery Note" onClose={() => setOpen(false)}>
        <form className="flex flex-col gap-3" onSubmit={handleCreate}>
          {create.isError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {getApiErrorMessage(create.error)}
            </div>
          ) : null}
          <FormField htmlFor="dn-customer" label="Customer" required>
            <select
              id="dn-customer"
              required
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Select customer…</option>
              {options.data?.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerNumber} · {c.displayName}
                </option>
              ))}
            </select>
          </FormField>
          <FormField htmlFor="dn-so" label="Sales Order (optional)">
            <select
              id="dn-so"
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={salesOrderId}
              onChange={(e) => {
                const soId = e.target.value;
                setSalesOrderId(soId);
                const so = options.data?.salesOrders.find((o) => o.id === soId);
                if (so) {
                  setCustomerId(so.customerId);
                  if (so.lines[0]?.productId) {
                    setProductId(so.lines[0].productId);
                    setQuantity(so.lines[0].quantity);
                  }
                }
              }}
            >
              <option value="">Standalone delivery</option>
              {options.data?.salesOrders.map((so) => (
                <option key={so.id} value={so.id}>
                  {so.salesOrderNumber}
                </option>
              ))}
            </select>
          </FormField>
          <FormField htmlFor="dn-product" label="Product" required>
            <select
              id="dn-product"
              required
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">Select product…</option>
              {options.data?.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField htmlFor="dn-qty" label="Quantity" required>
              <Input id="dn-qty" required inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </FormField>
            <FormField htmlFor="dn-loc" label="Warehouse">
              <Input id="dn-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField htmlFor="dn-carrier" label="Carrier">
              <Input id="dn-carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="TCS / DHL / Fleet" />
            </FormField>
            <FormField htmlFor="dn-track" label="Tracking #">
              <Input id="dn-track" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || !customerId || !productId}>
              {create.isPending ? "Creating…" : "Create Draft"}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
