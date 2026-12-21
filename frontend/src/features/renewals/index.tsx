import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { queryKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  RENEWAL_STATUSES,
  RENEWAL_TYPES,
  deleteRenewal,
  getRenewalFormOptions,
  listRenewals,
  runRenewalAlerts,
  type Renewal,
  type RenewalAlertRunResult,
  type RenewalStatus,
  type RenewalType,
} from "./api.ts";
import {
  RenewalStatusBadge,
  RenewalTypeBadge,
  daysUntil,
  expiryLabel,
  formatDate,
  formatMoney,
  isExpiredActive,
  isExpiringSoon,
  statusLabel,
} from "./shared.tsx";

const PAGE_SIZE = 50;

interface Filters {
  q: string;
  status: "" | RenewalStatus;
  type: "" | RenewalType;
  customerId: string;
  ownerUserId: string;
  expiring: boolean;
  includeDeleted: boolean;
  sort: "createdAt" | "title" | "expiryDate";
  order: "asc" | "desc";
}

const initialFilters: Filters = {
  q: "",
  status: "",
  type: "",
  customerId: "",
  ownerUserId: "",
  expiring: false,
  includeDeleted: false,
  sort: "createdAt",
  order: "desc",
};

const controlClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";

export default function RenewalsPage() {
  const queryClient = useQueryClient();
  const canCreate = useHasPermission("renewals:create");
  const canEdit = useHasPermission("renewals:update");
  const canDelete = useHasPermission("renewals:delete");

  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [pendingDelete, setPendingDelete] = useState<Renewal | null>(null);
  const [alertResult, setAlertResult] = useState<RenewalAlertRunResult | null>(null);
  const debouncedQ = useDebouncedValue(filters.q, 300);
  const cursor = cursors.at(-1);

  const params = {
    q: debouncedQ || undefined,
    status: filters.status || undefined,
    type: filters.type || undefined,
    customerId: filters.customerId || undefined,
    ownerUserId: filters.ownerUserId || undefined,
    expiring: filters.expiring ? "true" : undefined,
    includeDeleted: canDelete && filters.includeDeleted ? "true" : undefined,
    cursor,
    limit: PAGE_SIZE,
    sort: filters.sort,
    order: filters.order,
  };

  const renewals = useQuery({ queryKey: queryKeys.list("renewals", params), queryFn: () => listRenewals(params) });
  const runAlerts = useMutation({
    mutationFn: () => runRenewalAlerts(30),
    onSuccess: async (res) => {
      setAlertResult(res);
      await queryClient.invalidateQueries({ queryKey: ["renewals"] });
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
  const formOptions = useQuery({
    queryKey: ["renewals", "form-options"],
    queryFn: getRenewalFormOptions,
    staleTime: 5 * 60_000,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteRenewal(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["renewals"] });
      setPendingDelete(null);
    },
  });

  const rows = renewals.data?.items ?? [];
  const customers = formOptions.data?.customers ?? [];
  const owners = formOptions.data?.owners ?? [];
  const activeCount = rows.filter((row) => row.status === "ACTIVE" && !row.deletedAt).length;
  const expiringCount = rows.filter((row) => isExpiringSoon(row)).length;
  const expiredCount = rows.filter((row) => isExpiredActive(row)).length;
  const renewedCount = rows.filter((row) => row.status === "RENEWED").length;
  const activeValue = rows
    .filter((row) => row.status === "ACTIVE" && !row.deletedAt)
    .reduce((sum, row) => sum + Number(row.totalValue), 0);
  const currency = rows[0]?.currencyCode ?? "PKR";
  const error = renewals.isError ? getApiErrorMessage(renewals.error) : null;
  const actionError = remove.isError ? getApiErrorMessage(remove.error) : null;

  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filters.q) activeChips.push({ key: "q", label: `Search: ${filters.q}`, clear: () => setFilter("q", "") });
  if (filters.status) activeChips.push({ key: "status", label: `Status: ${statusLabel(filters.status)}`, clear: () => setFilter("status", "") });
  if (filters.type) activeChips.push({ key: "type", label: `Type: ${statusLabel(filters.type)}`, clear: () => setFilter("type", "") });
  if (filters.customerId) {
    const customer = customers.find((item) => item.id === filters.customerId);
    activeChips.push({ key: "customer", label: `Customer: ${customer?.displayName ?? "Selected"}`, clear: () => setFilter("customerId", "") });
  }
  if (filters.ownerUserId) {
    const owner = owners.find((item) => item.id === filters.ownerUserId);
    activeChips.push({ key: "owner", label: `Owner: ${owner ? `${owner.firstName} ${owner.lastName}` : "Selected"}`, clear: () => setFilter("ownerUserId", "") });
  }
  if (filters.expiring) activeChips.push({ key: "expiring", label: "Expiring within 30 days", clear: () => setFilter("expiring", false) });
  if (filters.includeDeleted) activeChips.push({ key: "deleted", label: "Deleted included", clear: () => setFilter("includeDeleted", false) });

  const hasActiveFilters = activeChips.length > 0;

  function resetPage() {
    setCursors([undefined]);
  }

  function setFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
    resetPage();
  }

  function clearFilters() {
    setFilters(initialFilters);
    resetPage();
  }

  return (
    <section className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
      <header className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-700 via-brand-500 to-sky-400" />
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 sm:flex">
              <Icon name="renewal" className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-600" /> Delivery / Recurring revenue
              </p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-950">Renewals</h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-600">
                Track subscriptions, licenses, and contracts through expiry, notice, and renewal.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Renewal control
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600">
                  {rows.length} on this page
                </span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <Button
                variant="secondary"
                className="h-11 gap-2 rounded-xl border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900 hover:bg-amber-100"
                disabled={runAlerts.isPending}
                onClick={() => runAlerts.mutate()}
              >
                {runAlerts.isPending ? "Scanning…" : "Run Renewal Alerts & Assign Tasks"}
              </Button>
            ) : null}
            {canCreate ? (
              <Link to="/renewals/new">
                <Button className="h-11 gap-2 bg-brand-800 px-5 text-sm font-semibold shadow-lg shadow-brand-800/20 hover:bg-brand-900">
                  <Icon name="plus" className="h-4 w-4" /> New renewal
                </Button>
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {alertResult ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              Renewal Workflow Executed: {alertResult.checkedCount} due/overdue checked · {alertResult.tasksCreated} tasks auto-assigned · {alertResult.statusUpdated} marked expired
            </p>
            <button
              type="button"
              className="text-xs font-semibold text-emerald-800 hover:underline"
              onClick={() => setAlertResult(null)}
            >
              Dismiss
            </button>
          </div>
          {alertResult.createdTasks.length > 0 ? (
            <ul className="mt-2 space-y-1 text-xs text-emerald-900">
              {alertResult.createdTasks.map((t) => (
                <li key={t.taskNumber}>
                  <span className="font-mono font-semibold">{t.taskNumber}</span> assigned to{" "}
                  <span className="font-semibold">{t.assignedTo}</span> ({t.email}) for{" "}
                  <span className="font-mono">{t.renewalNumber}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Active" value={String(activeCount)} detail="Live agreements" tone="emerald" />
        <MetricCard label="Expiring soon" value={String(expiringCount)} detail="Within 30 days" tone="amber" />
        <MetricCard label="Past expiry" value={String(expiredCount)} detail="Active but expired" tone="rose" />
        <MetricCard label="Renewed" value={String(renewedCount)} detail="On this page" tone="brand" />
        <MetricCard label="Active value" value={formatMoney(String(activeValue), currency)} detail="Sum on this page" tone="slate" />
      </div>

      <section aria-label="Renewal filters" className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search renewals</span>
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
              <Icon name="search" className="h-4 w-4" />
            </span>
            <Input
              className={`${controlClass} pl-10`}
              type="search"
              value={filters.q}
              placeholder="Search title, number, or description"
              onChange={(event) => setFilter("q", event.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              aria-expanded={filtersOpen}
              className={`h-11 flex-1 gap-2 rounded-xl px-4 text-sm font-semibold sm:flex-none ${filtersOpen ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-600"}`}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <Icon name="sliders" className="h-4 w-4" /> Filters
              {activeChips.length ? (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1.5 text-[10px] font-bold text-white">{activeChips.length}</span>
              ) : null}
            </Button>
            <Button variant="secondary" className="h-11 rounded-xl border-slate-200 px-4 text-sm font-semibold text-slate-600" disabled={!hasActiveFilters} onClick={clearFilters}>
              <Icon name="x" className="h-4 w-4" /> Clear
            </Button>
          </div>
        </div>

        {filtersOpen ? (
          <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3 shadow-inner sm:grid-cols-2 sm:p-4 xl:grid-cols-4">
            <FilterField label="Status">
              <select className={controlClass} value={filters.status} onChange={(event) => setFilter("status", event.target.value as "" | RenewalStatus)}>
                <option value="">All statuses</option>
                {RENEWAL_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
              </select>
            </FilterField>
            <FilterField label="Type">
              <select className={controlClass} value={filters.type} onChange={(event) => setFilter("type", event.target.value as "" | RenewalType)}>
                <option value="">All types</option>
                {RENEWAL_TYPES.map((type) => <option key={type} value={type}>{statusLabel(type)}</option>)}
              </select>
            </FilterField>
            <FilterField label="Customer">
              <select className={controlClass} value={filters.customerId} onChange={(event) => setFilter("customerId", event.target.value)}>
                <option value="">All customers</option>
                {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.displayName} ({customer.customerNumber})</option>)}
              </select>
            </FilterField>
            <FilterField label="Owner">
              <select className={controlClass} value={filters.ownerUserId} onChange={(event) => setFilter("ownerUserId", event.target.value)}>
                <option value="">All owners</option>
                {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.firstName} {owner.lastName}</option>)}
              </select>
            </FilterField>
            <FilterField label="Sort by">
              <select
                className={controlClass}
                value={`${filters.sort}:${filters.order}`}
                onChange={(event) => {
                  const [sort, order] = event.target.value.split(":");
                  setFilters((current) => ({ ...current, sort: sort as Filters["sort"], order: order as "asc" | "desc" }));
                  resetPage();
                }}
              >
                <option value="createdAt:desc">Newest</option>
                <option value="expiryDate:asc">Expiry soonest</option>
                <option value="expiryDate:desc">Expiry latest</option>
                <option value="title:asc">Title A-Z</option>
              </select>
            </FilterField>
            <FilterField label="Expiry window">
              <button
                type="button"
                role="switch"
                aria-checked={filters.expiring}
                onClick={() => setFilter("expiring", !filters.expiring)}
                className={`flex h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 text-sm font-semibold transition ${filters.expiring ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600"}`}
              >
                <span>Expiring in 30 days</span>
                <Toggle on={filters.expiring} />
              </button>
            </FilterField>
            <FilterField label="Archived">
              <button
                type="button"
                role="switch"
                aria-checked={filters.includeDeleted}
                disabled={!canDelete}
                onClick={() => setFilter("includeDeleted", !filters.includeDeleted)}
                className={`flex h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${filters.includeDeleted ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600"}`}
              >
                <span>Include deleted</span>
                <Toggle on={filters.includeDeleted} />
              </button>
            </FilterField>
          </div>
        ) : null}

        {activeChips.length ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Active</span>
            {activeChips.map((chip) => (
              <button key={chip.key} type="button" aria-label={`Remove ${chip.label} filter`} onClick={chip.clear} className="group inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-100 transition hover:bg-brand-100">
                <span className="truncate">{chip.label}</span>
                <Icon name="x" className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
              </button>
            ))}
            <button type="button" onClick={clearFilters} className="ml-auto text-xs font-semibold text-slate-500 transition hover:text-rose-600">Clear all</button>
          </div>
        ) : null}
      </section>

      {actionError ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" /> {actionError}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                <th className="px-5 py-3">Renewal</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {renewals.isPending ? <LoadingRows /> : null}
              {!renewals.isPending && error ? (
                <tr><td colSpan={8} className="px-5 py-8"><ErrorState message={error} /></td></tr>
              ) : null}
              {!renewals.isPending && !error && rows.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-12"><EmptyState filtersActive={hasActiveFilters} onClear={clearFilters} canCreate={canCreate} /></td></tr>
              ) : null}
              {!renewals.isPending && !error
                ? rows.map((row) => (
                    <tr key={row.id} className={`border-b border-slate-100 transition hover:bg-brand-50/30 ${row.deletedAt ? "opacity-60" : ""}`}>
                      <td className="px-5 py-3.5">
                        <Link to={`/renewals/${row.id}`} className="group block min-w-0">
                          <span className="block truncate font-semibold text-slate-900 group-hover:text-brand-800">{row.title}</span>
                          <span className="mt-0.5 block font-mono text-[10px] text-slate-400">{row.renewalNumber}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="truncate font-medium text-slate-700">{row.customer?.displayName ?? "-"}</p>
                        <p className="truncate text-xs text-slate-400">{row.project?.name ?? "No project"}</p>
                      </td>
                      <td className="px-4 py-3.5"><RenewalTypeBadge type={row.type} /></td>
                      <td className="px-4 py-3.5"><RenewalStatusBadge status={row.status} deleted={Boolean(row.deletedAt)} /></td>
                      <td className="px-4 py-3.5 text-right">
                        <p className="font-semibold tabular-nums text-slate-800">{formatMoney(row.totalValue, row.currencyCode)}</p>
                        <p className="text-xs text-slate-400">{statusLabel(row.billingCycle)}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <ExpiryLabel renewal={row} />
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {row.owner ? `${row.owner.firstName} ${row.owner.lastName}` : <span className="text-slate-400">Unassigned</span>}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <Link to={`/renewals/${row.id}`} aria-label={`Open ${row.title}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-brand-700">
                            <Icon name="eye" className="h-4 w-4" />
                          </Link>
                          {canEdit && !row.deletedAt ? (
                            <Link to={`/renewals/${row.id}/edit`} aria-label={`Edit ${row.title}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-brand-700">
                              <Icon name="pencil" className="h-4 w-4" />
                            </Link>
                          ) : null}
                          {canDelete && !row.deletedAt ? (
                            <button type="button" aria-label={`Delete ${row.title}`} onClick={() => setPendingDelete(row)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-rose-600">
                              <Icon name="trash" className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                : null}
            </tbody>
          </table>
        </div>
        <footer className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3.5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <span className="font-medium">{rows.length} renewal{rows.length === 1 ? "" : "s"} on page {cursors.length}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="h-9 gap-1.5 px-3 text-xs font-semibold" disabled={cursors.length <= 1} onClick={() => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current))}>
              <Icon name="chevronLeft" className="h-3.5 w-3.5" /> Previous
            </Button>
            <Button
              variant="secondary"
              className="h-9 gap-1.5 px-3 text-xs font-semibold"
              disabled={!renewals.data?.pageInfo.hasNextPage}
              onClick={() => {
                const next = renewals.data?.pageInfo.nextCursor;
                if (next) setCursors((current) => [...current, next]);
              }}
            >
              Next <Icon name="chevronRight" className="h-3.5 w-3.5" />
            </Button>
          </div>
        </footer>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete renewal?"
        description={<p>Soft-delete <span className="font-medium text-slate-900">{pendingDelete?.title}</span>? The renewal will no longer appear on the board.</p>}
        confirmLabel="Delete renewal"
        danger
        busy={remove.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id);
        }}
      />
    </section>
  );
}

function ExpiryLabel({ renewal }: { renewal: Renewal }) {
  const remaining = daysUntil(renewal.expiryDate);
  const tone = isExpiredActive(renewal) ? "text-rose-700" : isExpiringSoon(renewal) ? "text-amber-700" : "text-slate-700";
  return (
    <div>
      <p className={`font-medium tabular-nums ${tone}`}>{formatDate(renewal.expiryDate)}</p>
      <p className={`text-xs ${tone}`}>{expiryLabel(renewal)}</p>
      {remaining !== null && renewal.status === "ACTIVE" ? <p className="text-[10px] text-slate-400">Notice {renewal.noticeDays}d</p> : null}
    </div>
  );
}

function MetricCard({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: "brand" | "rose" | "emerald" | "amber" | "slate" }) {
  const accents = { brand: "bg-brand-500", rose: "bg-rose-500", emerald: "bg-emerald-500", amber: "bg-amber-500", slate: "bg-slate-400" };
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-sm">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${accents[tone]}`} />
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="mt-2 truncate text-xl font-bold tabular-nums tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 text-[11px] text-slate-400">{detail}</p>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-brand-600" : "bg-slate-300"}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
    </span>
  );
}

function LoadingRows() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((index) => (
        <tr key={index} className="border-b border-slate-100">
          <td colSpan={8} className="px-5 py-4"><div className="h-6 animate-pulse rounded-md bg-slate-100" /></td>
        </tr>
      ))}
    </>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" /> {message}
    </div>
  );
}

function EmptyState({ filtersActive, onClear, canCreate }: { filtersActive: boolean; onClear: () => void; canCreate: boolean }) {
  return (
    <div className="text-center">
      <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <Icon name="renewal" className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-base font-bold text-slate-950">No renewals found</h2>
      <p className="mt-1 text-sm text-slate-600">{filtersActive ? "Try clearing the active filters." : "Create your first renewal to start tracking recurring revenue."}</p>
      <div className="mt-5 flex justify-center gap-2">
        {filtersActive ? <Button variant="secondary" onClick={onClear}>Clear filters</Button> : null}
        {canCreate ? <Link to="/renewals/new"><Button className="bg-brand-800 hover:bg-brand-900">New renewal</Button></Link> : null}
      </div>
    </div>
  );
}

type IconName =
  | "renewal"
  | "plus"
  | "search"
  | "sliders"
  | "x"
  | "alert"
  | "eye"
  | "pencil"
  | "trash"
  | "chevronLeft"
  | "chevronRight";

function Icon({ name, className }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    renewal: <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
    sliders: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" /><circle cx="15" cy="12" r="2" /><circle cx="11" cy="18" r="2" /></>,
    x: <><path d="m6 6 12 12M18 6 6 18" /></>,
    alert: <><path d="m10.29 3.86-8.18 14.14A2 2 0 0 0 3.82 21h16.36a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /><path d="M12 9v4M12 17h.01" /></>,
    eye: <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></>,
    pencil: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" /></>,
    chevronLeft: <><path d="m15 18-6-6 6-6" /></>,
    chevronRight: <><path d="m9 18 6-6-6-6" /></>,
  };
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
