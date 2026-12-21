import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { queryKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  VENDOR_CREDIT_MEMO_STATUSES,
  listVendorCreditMemos,
  restoreVendorCreditMemo,
  type VendorCreditMemo,
} from "./api.ts";

const PAGE_SIZE = 50;

export default function VendorCreditMemosPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canCreate = useHasPermission("vendor-credit-memos:create");
  const canDelete = useHasPermission("vendor-credit-memos:delete");
  const canRestore = useHasPermission("vendor-credit-memos:restore");
  const canSeeDeleted = canDelete || canRestore;

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const debouncedQ = useDebouncedValue(q, 300);
  const cursor = cursors.at(-1);

  const params = {
    q: debouncedQ || undefined,
    status: status || undefined,
    includeDeleted: includeDeleted ? "true" : undefined,
    cursor,
    limit: PAGE_SIZE,
  };

  const memos = useQuery({
    queryKey: queryKeys.list("vendor-credit-memos", params),
    queryFn: () => listVendorCreditMemos(params),
  });

  const restore = useMutation({
    mutationFn: restoreVendorCreditMemo,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["vendor-credit-memos"] });
    },
  });

  const rows = memos.data?.items ?? [];
  const currency = rows[0]?.currencyCode ?? "PKR";
  const openCredit = rows
    .filter((row) => row.status === "POSTED")
    .reduce((sum, row) => sum + Math.max(0, Number(row.total) - Number(row.appliedAmount)), 0);
  const error = memos.isError ? getApiErrorMessage(memos.error) : null;

  function resetPage() {
    setCursors([undefined]);
  }

  const columns: DataTableColumn<VendorCreditMemo>[] = [
    {
      id: "memo",
      header: "Vendor Credit Memo",
      cell: (row) => {
        const vendorName = row.vendor?.displayName ?? row.vendor?.name ?? "—";
        return (
          <div className="min-w-[180px]">
            <p className="font-mono text-xs text-slate-500">{row.creditMemoNumber}</p>
            {row.deletedAt ? (
              <p className="mt-0.5 font-semibold text-slate-500">{vendorName}</p>
            ) : (
              <Link
                className="mt-0.5 block font-semibold text-slate-950 transition hover:text-brand-800"
                to={`/purchasing/credit-memos/${row.id}`}
              >
                {vendorName}
              </Link>
            )}
            {row.reason ? <p className="mt-0.5 truncate text-xs text-slate-500">{row.reason}</p> : null}
          </div>
        );
      },
    },
    {
      id: "bill",
      header: "Linked Bill",
      cell: (row) =>
        row.vendorBill ? (
          <Link className="font-mono text-xs text-brand-800 hover:underline" to={`/purchasing/bills/${row.vendorBill.id}`}>
            {row.vendorBill.billNumber}
          </Link>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      id: "date",
      header: "Credit Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.creditDate)}</span>,
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} deleted={Boolean(row.deletedAt)} />,
    },
    {
      id: "remaining",
      header: "Remaining",
      align: "right",
      cell: (row) => {
        const remaining = Math.max(0, Number(row.total) - Number(row.appliedAmount));
        return (
          <span className="font-medium tabular-nums text-slate-700">
            {formatMoney(remaining.toFixed(4), row.currencyCode)}
          </span>
        );
      },
    },
    {
      id: "total",
      header: "Total Credit",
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
              to={`/purchasing/credit-memos/${row.id}`}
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
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-brand-800">
            Supply / Vendor Credit Memos
          </p>
          <h1 className="text-3xl font-semibold text-slate-950">Vendor Credit Memos</h1>
          <p className="mt-1 text-sm text-slate-600">
            Record supplier credits, purchase returns, and apply open credits to vendor bills.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => navigate("/purchasing/credit-memos/new")}>New Vendor Credit Memo</Button>
        ) : null}
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Vendor credits on page</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">{rows.length}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Available vendor credit</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-700">
            {formatMoney(openCredit, currency)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Applied credits</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
            {rows.filter((r) => r.status === "APPLIED").length}
          </p>
        </div>
      </div>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
        <Input
          placeholder="Search VCM #, vendor, reason…"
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
          {VENDOR_CREDIT_MEMO_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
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
        isLoading={memos.isPending}
        emptyMessage="No vendor credit memos yet. Create one to track supplier refunds, returns, or bill reductions."
      />

      {memos.data?.pageInfo ? (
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
            disabled={!memos.data.pageInfo.hasNextPage || !memos.data.pageInfo.nextCursor}
            onClick={() => {
              const next = memos.data?.pageInfo.nextCursor;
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
