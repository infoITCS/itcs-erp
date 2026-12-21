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
  createCountSheet,
  getInventoryFormOptions,
  listCountSheets,
  postCountSheet,
  type InventoryCountSheet,
} from "./api.ts";

export default function InventoryCountSheetsPage() {
  const queryClient = useQueryClient();
  const canCreate = useHasPermission("inventory:create");
  const canManage = useHasPermission("inventory:manage");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState("MAIN");
  const [productId, setProductId] = useState("");
  const [countedQty, setCountedQty] = useState("0");
  const [notes, setNotes] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);

  const params = { q: debouncedQ || undefined, limit: 50 };
  const sheets = useQuery({
    queryKey: queryKeys.list("inventory/count-sheets", params),
    queryFn: () => listCountSheets(params),
  });
  const options = useQuery({
    queryKey: ["inventory", "form-options"],
    queryFn: getInventoryFormOptions,
    enabled: open,
  });

  const create = useMutation({
    mutationFn: () =>
      createCountSheet({
        location: location || "MAIN",
        notes: notes.trim() || undefined,
        lines: [{ productId, countedQty }],
      }),
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["inventory/count-sheets"] });
    },
  });

  const post = useMutation({
    mutationFn: postCountSheet,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["inventory/count-sheets"] });
      await queryClient.invalidateQueries({ queryKey: ["inventory/stock"] });
    },
  });

  const rows = sheets.data?.items ?? [];

  const columns: DataTableColumn<InventoryCountSheet>[] = [
    {
      id: "sheet",
      header: "Count Sheet",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.sheetNumber}</p>
          <p className="text-xs text-slate-500">Warehouse: {row.location}</p>
        </div>
      ),
    },
    {
      id: "date",
      header: "Count Date",
      cell: (row) => <span className="text-xs text-slate-600">{formatDate(row.countDate)}</span>,
    },
    {
      id: "variance",
      header: "Items / Variance",
      cell: (row) => {
        const line = row.lines?.[0];
        return (
          <div className="text-xs">
            <p className="font-medium text-slate-800">{row._count?.lines ?? row.lines?.length ?? 0} SKU(s)</p>
            {line ? (
              <p className="text-slate-500">
                Sys {line.systemQty} → Counted {line.countedQty} (Var {line.varianceQty})
              </p>
            ) : null}
          </div>
        );
      },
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
      cell: (row) =>
        row.status === "DRAFT" && canManage ? (
          <Button className="h-8 px-2.5 text-xs" onClick={() => post.mutate(row.id)} disabled={post.isPending}>
            Post Count Adjustment
          </Button>
        ) : (
          <span className="text-xs text-slate-400">{row.postedAt ? `Posted ${formatDate(row.postedAt)}` : "—"}</span>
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
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-800">
            Inventory / Count Sheets
          </p>
          <h1 className="text-3xl font-semibold text-slate-950">Inventory Count Sheets</h1>
          <p className="mt-1 text-sm text-slate-600">
            Perform physical cycle counts, compare against system stock balances, and post variance adjustments.
          </p>
        </div>
        {canCreate ? <Button onClick={() => setOpen(true)}>New Count Sheet</Button> : null}
      </header>

      <div className="flex gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <Input placeholder="Search ICS #, warehouse…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {post.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {getApiErrorMessage(post.error)}
        </div>
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={sheets.isPending}
        emptyMessage="No inventory count sheets yet. Create a count sheet to reconcile physical stock."
      />

      <Modal open={open} title="New Inventory Count Sheet" onClose={() => setOpen(false)}>
        <form className="flex flex-col gap-3" onSubmit={handleCreate}>
          {create.isError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {getApiErrorMessage(create.error)}
            </div>
          ) : null}
          <FormField htmlFor="ics-product" label="Product" required>
            <select
              id="ics-product"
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
            <FormField htmlFor="ics-qty" label="Counted Quantity" required>
              <Input id="ics-qty" required inputMode="decimal" value={countedQty} onChange={(e) => setCountedQty(e.target.value)} />
            </FormField>
            <FormField htmlFor="ics-loc" label="Warehouse">
              <Input id="ics-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
            </FormField>
          </div>
          <FormField htmlFor="ics-notes" label="Notes">
            <Input id="ics-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Monthly cycle count" />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || !productId}>
              {create.isPending ? "Saving…" : "Create Count Sheet"}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
