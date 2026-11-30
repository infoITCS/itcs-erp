import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  EXPENSE_PAYMENT_STATUSES,
  EXPENSE_PERMISSIONS,
  EXPENSE_STATUSES,
  expenseBalance,
  expenseDocNumber,
  expensePaymentStatusLabel,
  getExpenseFormOptions,
  listExpenses,
  restoreExpense,
  type Expense,
} from "./api.ts";
import {
  ErrorState,
  MetricCard,
  MetricGrid,
  PageHeader,
  RowLink,
  StatusPill,
  formatDate,
  formatMoney,
  statusLabel,
  useFilterParams,
} from "../purchasing/shared.tsx";

const FILTER_KEYS = ["q", "status", "paymentStatus", "employeeId", "vendorId", "includeDeleted"] as const;

export default function ExpensesPage() {
  const queryClient = useQueryClient();
  const { filters, setFilter, clearFilters } = useFilterParams(FILTER_KEYS);
  const canCreate = useHasPermission(EXPENSE_PERMISSIONS.create);
  const canUpdate = useHasPermission(EXPENSE_PERMISSIONS.update);
  const canRestore = useHasPermission(EXPENSE_PERMISSIONS.delete);
  const [pageSize, setPageSize] = useState(50);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);

  const q = filters.q ?? "";
  const status = filters.status ?? "";
  const paymentStatus = filters.paymentStatus ?? "";
  const employeeId = filters.employeeId ?? "";
  const vendorId = filters.vendorId ?? "";
  const includeDeleted = canRestore && filters.includeDeleted === "true";
  const debouncedQ = useDebouncedValue(q, 300);
  const cursor = cursors.at(-1);

  const params = {
    q: debouncedQ || undefined,
    status: status || undefined,
    paymentStatus: paymentStatus || undefined,
    employeeId: employeeId || undefined,
    vendorId: vendorId || undefined,
    includeDeleted: includeDeleted || undefined,
    cursor,
    limit: pageSize,
  };

  const expenses = useQuery({ queryKey: ["expenses", "list", params], queryFn: () => listExpenses(params) });
  const formOptions = useQuery({ queryKey: ["expenses", "form-options"], queryFn: getExpenseFormOptions });

  const restore = useMutation({
    mutationFn: restoreExpense,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
  });

  const rows = expenses.data?.items ?? [];
  const activeRows = rows.filter((row) => !row.deletedAt);
  const filtersActive = Boolean(q || status || paymentStatus || employeeId || vendorId || includeDeleted);

  function resetPage() {
    setCursors([undefined]);
  }

  const columns: DataTableColumn<Expense>[] = [
    {
      id: "expense",
      header: "Expense",
      cell: (row) => (
        <div className="min-w-[200px]">
          <p className="font-mono text-xs text-slate-500">{expenseDocNumber(row)}</p>
          {row.deletedAt ? (
            <p className="mt-0.5 font-semibold text-slate-500">{row.merchant || "—"}</p>
          ) : (
            <RowLink to={`/expenses/${row.id}`} muted>
              <span className="font-semibold text-slate-950">{row.merchant || "—"}</span>
            </RowLink>
          )}
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {row.vendor?.displayName ?? row.vendor?.name ?? row.employee?.firstName ?? "Employee claim"}
          </p>
        </div>
      ),
    },
    {
      id: "dates",
      header: "Dates",
      cell: (row) => (
        <div className="whitespace-nowrap text-xs text-slate-600">
          <p>Incurred {formatDate(row.expenseDate)}</p>
          <p className="mt-0.5">Due {formatDate(row.dueDate)}</p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => (
        <div className="flex flex-col gap-1">
          <StatusPill status={row.status} deleted={Boolean(row.deletedAt)} />
          <span className="text-xs text-slate-600">{expensePaymentStatusLabel(row.paymentStatus)}</span>
        </div>
      ),
    },
    {
      id: "total",
      header: "Total",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-medium tabular-nums text-slate-800">
          {formatMoney(row.total, row.currencyCode)}
        </span>
      ),
    },
    {
      id: "balance",
      header: "Balance",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums text-slate-700">
          {formatMoney(expenseBalance(row), row.currencyCode)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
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
              <RowLink to={`/expenses/${row.id}`}>View</RowLink>
              {canUpdate && (row.status === "DRAFT" || row.status === "SUBMITTED") ? (
                <RowLink to={`/expenses/${row.id}/edit`}>Edit</RowLink>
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
        section="Finance"
        title="Expenses"
        description="Capture employee and vendor spend, approve claims, record payments and post approved expenses."
        actions={
          canCreate ? (
            <Link to="/expenses/new">
              <Button className="h-10 bg-brand-800 px-4 hover:bg-brand-900">New expense</Button>
            </Link>
          ) : null
        }
      />

      <MetricGrid>
        <MetricCard label="Drafts" value={String(activeRows.filter((row) => row.status === "DRAFT").length)} hint="Not yet submitted" />
        <MetricCard label="Awaiting approval" value={String(activeRows.filter((row) => row.status === "SUBMITTED").length)} hint="Submitted claims" />
        <MetricCard label="Approved" value={String(activeRows.filter((row) => row.status === "APPROVED").length)} hint="Ready to post or pay" />
        <MetricCard
          label="Page value"
          value={formatMoney(activeRows.reduce((sum, row) => sum + (Number(row.total) || 0), 0), activeRows[0]?.currencyCode ?? "PKR")}
          hint="Total on this page"
        />
      </MetricGrid>

      <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_180px_180px_200px_200px]">
          <Input
            className="h-10"
            type="search"
            aria-label="Search expenses"
            value={q}
            placeholder="Search number, payee or vendor"
            onChange={(event) => {
              setFilter("q", event.target.value);
              resetPage();
            }}
          />
          <select
            aria-label="Filter by status"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={status}
            onChange={(event) => {
              setFilter("status", event.target.value);
              resetPage();
            }}
          >
            <option value="">All statuses</option>
            {EXPENSE_STATUSES.map((value) => (
              <option key={value} value={value}>{statusLabel(value)}</option>
            ))}
          </select>
          <select
            aria-label="Filter by payment status"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={paymentStatus}
            onChange={(event) => {
              setFilter("paymentStatus", event.target.value);
              resetPage();
            }}
          >
            <option value="">All payment statuses</option>
            {EXPENSE_PAYMENT_STATUSES.map((value) => (
              <option key={value} value={value}>{expensePaymentStatusLabel(value)}</option>
            ))}
          </select>
          <select
            aria-label="Filter by employee"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={employeeId}
            onChange={(event) => {
              setFilter("employeeId", event.target.value);
              resetPage();
            }}
          >
            <option value="">All employees</option>
            {(formOptions.data?.employees ?? []).map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.firstName} {employee.lastName}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by vendor"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={vendorId}
            onChange={(event) => {
              setFilter("vendorId", event.target.value);
              resetPage();
            }}
          >
            <option value="">All vendors</option>
            {(formOptions.data?.vendors ?? []).map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.displayName ?? vendor.name ?? vendor.code ?? vendor.vendorNumber ?? "Vendor"}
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
                  setFilter("includeDeleted", event.target.checked ? "true" : "");
                  resetPage();
                }}
              />
              Include deleted expenses
            </label>
          ) : (
            <span />
          )}
          {filtersActive ? (
            <button type="button" className="text-xs font-medium text-brand-800 hover:underline" onClick={() => { clearFilters(); resetPage(); }}>
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {restore.isError ? (
        <ErrorState message={getApiErrorMessage(restore.error)} backTo="/expenses" backLabel="Back to expenses" />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={expenses.isPending}
        error={expenses.isError ? getApiErrorMessage(expenses.error) : null}
        emptyMessage={filtersActive ? "No expenses match these filters." : "No expenses yet. Create the first claim to get started."}
        hasNextPage={expenses.data?.pageInfo.hasNextPage ?? false}
        hasPreviousPage={cursors.length > 1}
        onNext={() => {
          const next = expenses.data?.pageInfo.nextCursor;
          if (next) {
            setCursors((current) => [...current, next]);
          }
        }}
        onPrevious={() => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current))}
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          resetPage();
        }}
        onRetry={() => expenses.refetch()}
        onClearFilters={filtersActive ? () => { clearFilters(); resetPage(); } : undefined}
        backTo="/"
      />

      <p className="text-xs text-slate-500">
        Page {cursors.length} · {rows.length} expense{rows.length === 1 ? "" : "s"} shown
      </p>
    </section>
  );
}
