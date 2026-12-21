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
  createPickingList,
  getDeliveryFormOptions,
  listPickingLists,
  updatePickingListStatus,
  type PickingList,
} from "./api.ts";

export default function PickingListsPage() {
  const queryClient = useQueryClient();
  const canCreate = useHasPermission("inventory:create");
  const canManage = useHasPermission("inventory:manage");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [salesOrderId, setSalesOrderId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [productId, setProductId] = useState("");
  const [requestedQty, setRequestedQty] = useState("1");
  const [binLocation, setBinLocation] = useState("MAIN-A1");
  const debouncedQ = useDebouncedValue(q, 300);

  const params = { q: debouncedQ || undefined, status: status || undefined, limit: 50 };
  const picking = useQuery({
    queryKey: queryKeys.list("inventory/picking-lists", params),
    queryFn: () => listPickingLists(params),
  });
  const options = useQuery({
    queryKey: ["deliveries", "form-options"],
    queryFn: getDeliveryFormOptions,
    enabled: open,
  });

  const create = useMutation({
    mutationFn: () =>
      createPickingList({
        salesOrderId: salesOrderId || undefined,
        customerId: customerId || undefined,
        location: "MAIN",
        lines: [{ productId, requestedQty, binLocation: binLocation.trim() || undefined }],
      }),
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["inventory/picking-lists"] });
    },
  });

  const changeStatus = useMutation({
    mutationFn: ({ id, next }: { id: string; next: PickingList["status"] }) => updatePickingListStatus(id, next),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory/picking-lists"] });
    },
  });

  const rows = picking.data?.items ?? [];

  const columns: DataTableColumn<PickingList>[] = [
    {
      id: "number",
      header: "Picking List",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.pickingNumber}</p>
          <p className="text-xs text-slate-600">{row.customer?.displayName ?? "Internal Pick"}</p>
        </div>
      ),
    },
    {
      id: "so",
      header: "Sales Order",
      cell: (row) => <span className="font-mono text-xs text-slate-600">{row.salesOrder?.salesOrderNumber ?? "—"}</span>,
    },
    {
      id: "date",
      header: "Pick Date / Location",
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <p>{formatDate(row.pickDate)}</p>
          <p className="text-slate-500">{row.location}</p>
        </div>
      ),
    },
    {
      id: "items",
      header: "Lines",
      cell: (row) => <span className="text-xs text-slate-700">{row._count?.lines ?? row.lines?.length ?? 0} item(s)</span>,
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} />,
    },
    {
      id: "actions",
      header: "Workflow",
      align: "right",
      cell: (row) => (
        <div className="flex justify-end gap-2">
          {row.status === "DRAFT" && canManage ? (
            <Button variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => changeStatus.mutate({ id: row.id, next: "PICKING" })}>
              Start Picking
            </Button>
          ) : null}
          {row.status === "PICKING" && canManage ? (
            <Button variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => changeStatus.mutate({ id: row.id, next: "PACKED" })}>
              Mark Packed
            </Button>
          ) : null}
          {(row.status === "PICKING" || row.status === "PACKED") && canManage ? (
            <Button className="h-8 px-2.5 text-xs" onClick={() => changeStatus.mutate({ id: row.id, next: "COMPLETED" })}>
              Complete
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
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-800">Inventory / Picking Lists</p>
          <h1 className="text-3xl font-semibold text-slate-950">Picking Lists</h1>
          <p className="mt-1 text-sm text-slate-600">
            Coordinate warehouse picking, bin allocation, and packing before delivery dispatch.
          </p>
        </div>
        {canCreate ? <Button onClick={() => setOpen(true)}>New Picking List</Button> : null}
      </header>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
        <Input placeholder="Search PKL #, customer…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select
          className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="PICKING">PICKING</option>
          <option value="PACKED">PACKED</option>
          <option value="COMPLETED">COMPLETED</option>
        </select>
        <Button variant="secondary" className="h-10" onClick={() => { setQ(""); setStatus(""); }}>
          Reset
        </Button>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={picking.isPending}
        emptyMessage="No picking lists yet. Create one to start warehouse picking."
      />

      <Modal open={open} title="New Picking List" onClose={() => setOpen(false)}>
        <form className="flex flex-col gap-3" onSubmit={handleCreate}>
          {create.isError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {getApiErrorMessage(create.error)}
            </div>
          ) : null}
          <FormField htmlFor="pkl-so" label="Sales Order (optional)">
            <select
              id="pkl-so"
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
                    setRequestedQty(so.lines[0].quantity);
                  }
                }
              }}
            >
              <option value="">Manual picking list</option>
              {options.data?.salesOrders.map((so) => (
                <option key={so.id} value={so.id}>
                  {so.salesOrderNumber}
                </option>
              ))}
            </select>
          </FormField>
          <FormField htmlFor="pkl-product" label="Product" required>
            <select
              id="pkl-product"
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
            <FormField htmlFor="pkl-qty" label="Requested Qty" required>
              <Input id="pkl-qty" required inputMode="decimal" value={requestedQty} onChange={(e) => setRequestedQty(e.target.value)} />
            </FormField>
            <FormField htmlFor="pkl-bin" label="Bin Location">
              <Input id="pkl-bin" value={binLocation} onChange={(e) => setBinLocation(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || !productId}>
              {create.isPending ? "Creating…" : "Create Picking List"}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
