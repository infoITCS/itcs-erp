import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  VENDOR_QUOTE_PERMISSIONS,
  VENDOR_QUOTE_STATUSES,
  getVendorQuoteFormOptions,
  listVendorQuotes,
  restoreVendorQuote,
  type VendorQuote,
} from "./api.ts";
import { PageHeader, StatusPill, formatDate, formatMoney } from "../purchasing/shared.tsx";

const PAGE_SIZE = 50;

export default function VendorQuotesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canCreate = useHasPermission(VENDOR_QUOTE_PERMISSIONS.create);
  const canRestore = useHasPermission(VENDOR_QUOTE_PERMISSIONS.delete);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const debouncedQ = useDebouncedValue(q, 300);
  const cursor = cursors.at(-1);

  const params = {
    q: debouncedQ || undefined,
    status: status || undefined,
    vendorId: vendorId || undefined,
    includeDeleted: includeDeleted ? "true" : undefined,
    cursor,
    limit: PAGE_SIZE,
  };

  const quotes = useQuery({ queryKey: ["vendor-quotes", "list", params], queryFn: () => listVendorQuotes(params) });
  const formOptions = useQuery({ queryKey: ["vendor-quotes", "form-options"], queryFn: getVendorQuoteFormOptions });

  const restore = useMutation({
    mutationFn: restoreVendorQuote,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["vendor-quotes"] });
    },
  });

  const rows = quotes.data?.items ?? [];
  const activeRows = rows.filter((row) => !row.deletedAt);
  const filtersActive = Boolean(q || status || vendorId || includeDeleted);

  function resetPage() {
    setCursors([undefined]);
  }

  function clearFilters() {
    setQ("");
    setStatus("");
    setVendorId("");
    setIncludeDeleted(false);
    resetPage();
  }

  const columns: DataTableColumn<VendorQuote>[] = [
    {
      id: "quote",
      header: "Quote",
      cell: (row) => (
        <div className="min-w-[180px]">
          <p className="font-mono text-xs text-slate-500">{row.quoteNumber ?? row.id.slice(0, 8)}</p>
          {row.deletedAt ? (
            <p className="font-semibold text-slate-500">{row.vendor?.displayName ?? row.vendor?.name ?? "—"}</p>
          ) : (
            <Link className="font-semibold text-slate-950 hover:text-brand-800" to={`/vendor-quotes/${row.id}`}>
              {row.vendor?.displayName ?? row.vendor?.name ?? "—"}
            </Link>
          )}
          <p className="truncate text-xs text-slate-500">{row.vendorReference ?? "No reference"}</p>
        </div>
      ),
    },
    {
      id: "dates",
      header: "Dates",
      cell: (row) => (
        <div className="whitespace-nowrap text-xs text-slate-600">
          <p>Issued {formatDate(row.quoteDate)}</p>
          <p className="mt-0.5">Valid {formatDate(row.validUntil)}</p>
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
      cell: (row) => <span className="font-medium tabular-nums text-slate-800">{formatMoney(row.total, row.currencyCode)}</span>,
    },
    {
      id: "owner",
      header: "Owner",
      cell: (row) => (
        <span className="whitespace-nowrap text-slate-700">
          {row.owner ? `${row.owner.firstName} ${row.owner.lastName}` : "—"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex justify-end gap-1 whitespace-nowrap text-xs font-medium">
          {row.deletedAt ? (
            canRestore ? (
              <button
                type="button"
                className="rounded px-2 py-1.5 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                disabled={restore.isPending && restore.variables === row.id}
                onClick={() => restore.mutate(row.id)}
              >
                {restore.isPending && restore.variables === row.id ? "Restoring…" : "Restore"}
              </button>
            ) : null
          ) : (
            <>
              <button
                type="button"
                className="rounded px-2 py-1.5 text-slate-700 hover:bg-slate-100"
                onClick={() => navigate(`/vendor-quotes/${row.id}`)}
              >
                View
              </button>
              {row.status === "DRAFT" ? (
                <button
                  type="button"
                  className="rounded px-2 py-1.5 text-slate-700 hover:bg-slate-100"
                  onClick={() => navigate(`/vendor-quotes/${row.id}/edit`)}
                >
                  Edit
                </button>
              ) : null}
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <PageHeader
        section="Supply chain"
        title="Vendor quotes"
        description="Collect supplier quotations, review them, and convert accepted quotes into purchase orders."
        actions={
          canCreate ? (
            <Link to="/vendor-quotes/new">
              <Button className="h-10 bg-brand-800 px-4 hover:bg-brand-900">New vendor quote</Button>
            </Link>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4">
        {VENDOR_QUOTE_STATUSES.slice(0, 4).map((value) => (
          <button
            key={value}
            type="button"
            className={`bg-white px-4 py-3 text-left ${status === value ? "bg-brand-50" : ""}`}
            onClick={() => {
              setStatus((current) => (current === value ? "" : value));
              resetPage();
            }}
          >
            <p className="text-xs font-medium text-slate-500">{value.replaceAll("_", " ")}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">
              {activeRows.filter((row) => row.status === value).length}
            </p>
          </button>
        ))}
      </div>

      <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_180px_220px]">
          <Input
            className="h-10"
            type="search"
            aria-label="Search vendor quotes"
            value={q}
            placeholder="Search quote number, vendor or reference"
            onChange={(event) => {
              setQ(event.target.value);
              resetPage();
            }}
          />
          <select
            aria-label="Filter by status"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              resetPage();
            }}
          >
            <option value="">All statuses</option>
            {VENDOR_QUOTE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by vendor"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={vendorId}
            onChange={(event) => {
              setVendorId(event.target.value);
              resetPage();
            }}
          >
            <option value="">All vendors</option>
            {(formOptions.data?.vendors ?? []).map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.displayName ?? vendor.name ?? vendor.code ?? vendor.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          {canRestore ? (
            <label className="inline-flex min-h-9 items-center gap-2 px-2 text-sm text-slate-700">
              <input
                className="accent-brand-800"
                type="checkbox"
                checked={includeDeleted}
                onChange={(event) => {
                  setIncludeDeleted(event.target.checked);
                  resetPage();
                }}
              />
              Include deleted quotes
            </label>
          ) : (
            <span />
          )}
          {filtersActive ? (
            <button type="button" className="text-xs font-medium text-brand-800 hover:underline" onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {restore.isError ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {getApiErrorMessage(restore.error)}
        </p>
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={quotes.isPending}
        error={quotes.isError ? getApiErrorMessage(quotes.error) : null}
        emptyMessage={filtersActive ? "No vendor quotes match these filters." : "No vendor quotes yet."}
        hasNextPage={quotes.data?.pageInfo.hasNextPage ?? false}
        hasPreviousPage={cursors.length > 1}
        onNext={() => {
          const next = quotes.data?.pageInfo.nextCursor;
          if (next) {
            setCursors((current) => [...current, next]);
          }
        }}
        onPrevious={() => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current))}
        onRetry={() => quotes.refetch()}
      />
    </section>
  );
}
