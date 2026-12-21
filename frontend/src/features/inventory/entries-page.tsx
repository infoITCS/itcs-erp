import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/forms/FormField.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { formatQuantity } from "@/features/purchasing/shared.tsx";
import { StatusPill } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { queryKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createInventoryEntry,
  getInventoryFormOptions,
  listInventoryEntries,
  type InventoryMovement,
} from "./api.ts";

export default function InventoryEntriesPage() {
  const queryClient = useQueryClient();
  const canManage = useHasPermission("inventory:manage");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [location, setLocation] = useState("MAIN");
  const [reason, setReason] = useState("Opening / manual stock receipt");
  const debouncedQ = useDebouncedValue(q, 300);

  const params = { q: debouncedQ || undefined, limit: 50 };
  const entries = useQuery({
    queryKey: queryKeys.list("inventory/entries", params),
    queryFn: () => listInventoryEntries(params),
  });
  const options = useQuery({
    queryKey: ["inventory", "form-options"],
    queryFn: getInventoryFormOptions,
    enabled: open,
  });

  const create = useMutation({
    mutationFn: () => createInventoryEntry({ productId, quantity, location, reason }),
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["inventory/entries"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory/stock"] });
    },
  });

  const rows = entries.data?.items ?? [];

  const columns: DataTableColumn<InventoryMovement>[] = [
    {
      id: "date",
      header: "Date",
      cell: (row) => <span className="text-xs text-slate-600">{row.createdAt ? row.createdAt.slice(0, 16).replace("T", " ") : "—"}</span>,
    },
    {
      id: "product",
      header: "Product",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs text-slate-500">{row.product?.code ?? "—"}</p>
          <p className="font-semibold text-slate-900">{row.product?.name ?? "Product"}</p>
        </div>
      ),
    },
    {
      id: "type",
      header: "Entry Type",
      cell: (row) => <StatusPill status={row.movementType ?? "ADJUSTMENT_IN"} />,
    },
    {
      id: "location",
      header: "Warehouse",
      cell: (row) => <span className="text-xs text-slate-700">{row.location ?? "MAIN"}</span>,
    },
    {
      id: "qty",
      header: "Qty In",
      align: "right",
      cell: (row) => <span className="font-semibold tabular-nums text-emerald-700">+{formatQuantity(row.quantity)}</span>,
    },
    {
      id: "balance",
      header: "Balance After",
      align: "right",
      cell: (row) => <span className="tabular-nums text-slate-700">{formatQuantity(row.balanceAfter ?? "0")}</span>,
    },
  ];

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <header className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-800">Inventory / Entries</p>
          <h1 className="text-3xl font-semibold text-slate-950">Inventory Entries</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track all inward stock lines from goods receipts, customer returns, and direct stock entries.
          </p>
        </div>
        {canManage ? <Button onClick={() => setOpen(true)}>Record Stock Entry</Button> : null}
      </header>

      <div className="flex gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <Input placeholder="Search SKU, product, warehouse…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={entries.isPending}
        emptyMessage="No inventory entry lines recorded yet."
      />

      <Modal open={open} title="Record Inventory Entry" onClose={() => setOpen(false)}>
        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          {create.isError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {getApiErrorMessage(create.error)}
            </div>
          ) : null}
          <FormField htmlFor="ie-product" label="Product" required>
            <select
              id="ie-product"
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
            <FormField htmlFor="ie-qty" label="Quantity In" required>
              <Input id="ie-qty" required inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </FormField>
            <FormField htmlFor="ie-loc" label="Warehouse">
              <Input id="ie-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
            </FormField>
          </div>
          <FormField htmlFor="ie-reason" label="Reason" required>
            <Input id="ie-reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || !productId}>
              {create.isPending ? "Recording…" : "Post Entry"}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
