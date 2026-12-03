import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { deletePricing, duplicatePricing, listPricing, type PricingCalculation } from "./api.ts";

function formatMoney(value: number): string {
  if (!Number.isFinite(value)) {
    return "-";
  }
  return `PKR ${value.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleString("en-PK", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function totalOf(record: PricingCalculation): number {
  const value = record.summary?.overallTotalInclGstPkr;
  return typeof value === "number" && Number.isFinite(value) ? value : Number.NaN;
}

function lineCount(record: PricingCalculation): number {
  return Array.isArray(record.lines) ? record.lines.length : 0;
}

export default function PricingCalculationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [pendingDelete, setPendingDelete] = useState<PricingCalculation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const query = useInfiniteQuery({
    queryKey: ["pricing", "manage", debouncedSearch],
    queryFn: ({ pageParam }) =>
      listPricing({ q: debouncedSearch || undefined, cursor: pageParam ?? undefined, limit: 25 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.pageInfo.hasNextPage ? lastPage.pageInfo.nextCursor ?? undefined : undefined,
  });

  const records = query.data?.pages.flatMap((page) => page.items) ?? [];
  const loadedValue = records.reduce((sum, record) => {
    const value = totalOf(record);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
  const loadedLines = records.reduce((sum, record) => sum + lineCount(record), 0);

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicatePricing(id),
    onSuccess: (record) => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["pricing"] });
      setToast(`Duplicated as "${record.name}".`);
      window.setTimeout(() => setToast(null), 3000);
    },
    onError: (mutationError) => setError(getApiErrorMessage(mutationError)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePricing(id),
    onSuccess: () => {
      setPendingDelete(null);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["pricing"] });
      setToast("Pricing calculation deleted.");
      window.setTimeout(() => setToast(null), 3000);
    },
    onError: (mutationError) => setError(getApiErrorMessage(mutationError)),
  });

  const busy = duplicateMutation.isPending || deleteMutation.isPending;

  return (
    <section className="mx-auto flex w-full max-w-[1500px] flex-col gap-5">
      <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">Sales CPQ</p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">Pricing Calculations</h1>
          <p className="mt-1 max-w-2xl text-xs text-slate-600">
            Manage saved pricing scenarios. Open a calculation in the pricing engine, duplicate it for a new
            customer, or remove scenarios that are no longer required.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            className="h-10 gap-2 bg-emerald-700 text-xs font-bold hover:bg-emerald-800"
            onClick={() => navigate("/pricing-calculator")}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Calculation
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Loaded Calculations</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{records.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Loaded Pipeline Value</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">{formatMoney(loadedValue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Loaded Line Items</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{loadedLines}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-2">
            <div className="relative w-full max-w-md">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <Input
                className="pl-9"
                placeholder="Search saved calculations by name or notes..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
              {query.isFetching ? "Refreshing..." : `${records.length} shown`}
            </span>
            <Button
              type="button"
              variant="secondary"
              className="h-9 text-xs"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              Refresh
            </Button>
          </div>
        </div>

        {error ? (
          <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-white text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Calculation</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3 text-right">Lines</th>
                <th className="px-4 py-3 text-right">Total (Incl. GST)</th>
                <th className="px-4 py-3">Last Updated</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {query.isLoading ? (
                Array.from({ length: 4 }).map((_, index) => (
                  <tr key={`skeleton-${index}`}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : query.isError ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    Unable to load pricing calculations.
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      {debouncedSearch ? "No calculations match your search." : "No saved pricing calculations yet."}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Open the pricing engine, build a scenario, and use Save Calculation to store it here.
                    </p>
                    <Button
                      type="button"
                      className="mt-4 h-9 bg-emerald-700 text-xs font-bold hover:bg-emerald-800"
                      onClick={() => navigate("/pricing-calculator")}
                    >
                      Open Pricing Engine
                    </Button>
                  </td>
                </tr>
              ) : (
                records.map((record) => (
                  <tr key={record.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/pricing-calculator?load=${record.id}`)}
                        className="text-left text-sm font-semibold text-slate-900 underline-offset-2 hover:text-emerald-800 hover:underline"
                      >
                        {record.name}
                      </button>
                      <p className="mt-0.5 text-[10px] text-slate-400">Updated {formatDate(record.updatedAt)}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {record.customer?.displayName ?? <span className="text-slate-400">No customer</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {record.owner?.name ?? <span className="text-slate-400">Unknown</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">{lineCount(record)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatMoney(totalOf(record))}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(record.updatedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/pricing-calculator?load=${record.id}`)}
                          className="rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => duplicateMutation.mutate(record.id)}
                          className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setError(null);
                            setPendingDelete(record);
                          }}
                          className="rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row">
          <p className="text-[11px] text-slate-500">
            Showing {records.length} loaded record{records.length === 1 ? "" : "s"}
            {query.hasNextPage ? " (more available)" : ""}.
          </p>
          {query.hasNextPage ? (
            <Button
              type="button"
              variant="secondary"
              className="h-8 text-xs"
              onClick={() => query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? "Loading..." : "Load more"}
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete Pricing Calculation"
        description={
          <>
            Delete <strong>{pendingDelete?.name}</strong>? It will be removed from saved calculations.
          </>
        }
        confirmLabel="Delete"
        danger
        busy={deleteMutation.isPending}
        onConfirm={() => {
          if (pendingDelete) {
            deleteMutation.mutate(pendingDelete.id);
          }
        }}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setPendingDelete(null);
          }
        }}
      />

      {toast ? (
        <div className="fixed bottom-4 right-4 z-50 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      ) : null}
    </section>
  );
}
