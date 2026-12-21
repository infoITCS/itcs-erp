import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { queryKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "../payments/api.ts";
import { StatusPill, formatDate, formatMoney } from "../sales/shared.tsx";
import {
  SALES_RECEIPT_STATUSES,
  listSalesReceipts,
  restoreSalesReceipt,
  type SalesReceipt,
} from "./api.ts";

const PAGE_SIZE = 50;

export default function SalesReceiptsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canCreate = useHasPermission("sales-receipts:create");
  const canDelete = useHasPermission("sales-receipts:delete");
  const canRestore = useHasPermission("sales-receipts:restore");
  const canSeeDeleted = canDelete || canRestore;

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const debouncedQ = useDebouncedValue(q, 300);
  const cursor = cursors.at(-1);

  const params = {
    q: debouncedQ || undefined,
    status: status || undefined,
    method: method || undefined,
    includeDeleted: includeDeleted ? "true" : undefined,
    cursor,
    limit: PAGE_SIZE,
  };

  const receipts = useQuery({
    queryKey: queryKeys.list("sales-receipts", params),
    queryFn: () => listSalesReceipts(params),
  });

  const restore = useMutation({
    mutationFn: restoreSalesReceipt,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-receipts"] });
    },
  });

  const rows = receipts.data?.items ?? [];
  const postedTotal = rows
    .filter((row) => row.status === "POSTED")
    .reduce((sum, row) => sum + Number(row.total), 0);
  const currency = rows[0]?.currencyCode ?? "PKR";
  const error = receipts.isError ? getApiErrorMessage(receipts.error) : null;

  function resetPage() {
    setCursors([undefined]);
  }

  const columns: DataTableColumn<SalesReceipt>[] = [
    {
      id: "receipt",
      header: "Sales Receipt",
      cell: (row) => (
        <div className="min-w-[175px]">
          <p className="font-mono text-xs text-slate-500">{row.receiptNumber}</p>
          {row.deletedAt ? (
            <p className="mt-0.5 font-semibold text-slate-500">{row.customer?.displayName ?? "—"}</p>
          ) : (
            <Link
              className="mt-0.5 block font-semibold text-slate-950 transition hover:text-brand-800"
              to={`/sales-receipts/${row.id}`}
            >
              {row.customer?.displayName ?? "—"}
            </Link>
          )}
          {row.reference ? <p className="mt-0.5 truncate text-xs text-slate-500">{row.reference}</p> : null}
        </div>
      ),
    },
    {
      id: "date",
      header: "Receipt Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.receiptDate)}</span>,
    },
    {
      id: "method",
      header: "Method & Deposit",
      cell: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{PAYMENT_METHOD_LABELS[row.method]}</p>
          {row.bankAccount ? (
            <p className="text-slate-500">{row.bankAccount.name}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} deleted={Boolean(row.deletedAt)} />,
    },
    {
      id: "total",
      header: "Total",
      align: "right",
      cell: (row) => (
        <span className="font-semibold tabular-nums text-slate-950">
          {formatMoney(row.total, row.currencyCode)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex justify-end gap-2">
          {row.deletedAt && canRestore ? (
            <Button
              variant="secondary"
              className="h-8 px-2.5 text-xs"
              onClick={() => restore.mutate(row.id)}
              disabled={restore.isPending}
            >
              Restore
            </Button>
          ) : (
            <Link
              className="inline-flex h-8 items-center rounded-md border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              to={`/sales-receipts/${row.id}`}
            >
              Open
            </Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <header className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-brand-800">Sales / Sales Receipts</p>
          <h1 className="text-3xl font-semibold text-slate-950">Sales Receipts</h1>
          <p className="mt-1 text-sm text-slate-600">
            Record immediate customer sales with instant cash/bank deposit and general ledger posting.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => navigate("/sales-receipts/new")}>New Sales Receipt</Button>
        ) : null}
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Receipts on page</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">{rows.length}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Posted revenue (page)</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {formatMoney(postedTotal, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Draft receipts</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">
            {rows.filter((r) => r.status === "DRAFT").length}
          </p>
        </div>
      </div>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-4">
        <Input
          placeholder="Search receipt #, customer, reference…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            resetPage();
          }}
        />
        <select
          className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            resetPage();
          }}
        >
          <option value="">All statuses</option>
          {SALES_RECEIPT_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800"
          value={method}
          onChange={(e) => {
            setMethod(e.target.value);
            resetPage();
          }}
        >
          <option value="">All payment methods</option>
          {PAYMENT_METHODS.map((item) => (
            <option key={item} value={item}>
              {PAYMENT_METHOD_LABELS[item]}
            </option>
          ))}
        </select>
        <div className="flex items-center justify-between gap-2">
          {canSeeDeleted ? (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeDeleted}
                onChange={(e) => {
                  setIncludeDeleted(e.target.checked);
                  resetPage();
                }}
              />
              Show deleted
            </label>
          ) : (
            <span />
          )}
          <Button
            variant="secondary"
            className="h-9 px-3 text-xs"
            onClick={() => {
              setQ("");
              setStatus("");
              setMethod("");
              setIncludeDeleted(false);
              resetPage();
            }}
          >
            Reset
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={receipts.isPending}
        emptyMessage="No sales receipts yet. Create a sales receipt for immediate cash, card, or bank transfer sales."
      />

      {receipts.data?.pageInfo ? (
        <div className="flex items-center justify-between">
          <Button
            variant="secondary"
            disabled={cursors.length <= 1}
            onClick={() => setCursors((prev) => prev.slice(0, -1))}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            disabled={!receipts.data.pageInfo.hasNextPage || !receipts.data.pageInfo.nextCursor}
            onClick={() => {
              const next = receipts.data?.pageInfo.nextCursor;
              if (next) setCursors((prev) => [...prev, next]);
            }}
          >
            Next
          </Button>
        </div>
      ) : null}
    </section>
  );
}
