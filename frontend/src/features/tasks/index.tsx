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
  TASK_PRIORITIES,
  TASK_STATUSES,
  deleteTask,
  getTaskFormOptions,
  listTasks,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from "./api.ts";
import { TaskPriorityBadge, TaskStatusBadge, daysUntil, formatDate, isOverdue, statusLabel } from "./shared.tsx";

const PAGE_SIZE = 50;

interface Filters {
  q: string;
  status: "" | TaskStatus;
  priority: "" | TaskPriority;
  assignedUserId: string;
  projectId: string;
  overdue: boolean;
  includeDeleted: boolean;
  sort: "createdAt" | "title";
  order: "asc" | "desc";
}

const initialFilters: Filters = {
  q: "",
  status: "",
  priority: "",
  assignedUserId: "",
  projectId: "",
  overdue: false,
  includeDeleted: false,
  sort: "createdAt",
  order: "desc",
};

const controlClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";

export default function TasksPage() {
  const queryClient = useQueryClient();
  const canCreate = useHasPermission("tasks:create");
  const canEdit = useHasPermission("tasks:update");
  const canDelete = useHasPermission("tasks:delete");

  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null);
  const debouncedQ = useDebouncedValue(filters.q, 300);
  const cursor = cursors.at(-1);

  const params = {
    q: debouncedQ || undefined,
    status: filters.status || undefined,
    priority: filters.priority || undefined,
    assignedUserId: filters.assignedUserId || undefined,
    projectId: filters.projectId || undefined,
    overdue: filters.overdue ? "true" : undefined,
    includeDeleted: canDelete && filters.includeDeleted ? "true" : undefined,
    cursor,
    limit: PAGE_SIZE,
    sort: filters.sort,
    order: filters.order,
  };

  const tasks = useQuery({ queryKey: queryKeys.list("tasks", params), queryFn: () => listTasks(params) });
  const formOptions = useQuery({
    queryKey: ["tasks", "form-options"],
    queryFn: getTaskFormOptions,
    staleTime: 5 * 60_000,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteTask(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      setPendingDelete(null);
    },
  });

  const rows = tasks.data?.items ?? [];
  const owners = formOptions.data?.owners ?? [];
  const projects = formOptions.data?.projects ?? [];
  const activeCount = rows.filter((row) => !row.deletedAt && ["TODO", "IN_PROGRESS", "BLOCKED"].includes(row.status)).length;
  const overdueCount = rows.filter((row) => isOverdue(row)).length;
  const doneCount = rows.filter((row) => row.status === "DONE").length;
  const error = tasks.isError ? getApiErrorMessage(tasks.error) : null;
  const actionError = remove.isError ? getApiErrorMessage(remove.error) : null;

  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filters.q) activeChips.push({ key: "q", label: `Search: ${filters.q}`, clear: () => setFilter("q", "") });
  if (filters.status) activeChips.push({ key: "status", label: `Status: ${statusLabel(filters.status)}`, clear: () => setFilter("status", "") });
  if (filters.priority) activeChips.push({ key: "priority", label: `Priority: ${statusLabel(filters.priority)}`, clear: () => setFilter("priority", "") });
  if (filters.assignedUserId) {
    const owner = owners.find((item) => item.id === filters.assignedUserId);
    activeChips.push({ key: "owner", label: `Assignee: ${owner ? `${owner.firstName} ${owner.lastName}` : "Selected"}`, clear: () => setFilter("assignedUserId", "") });
  }
  if (filters.projectId) {
    const project = projects.find((item) => item.id === filters.projectId);
    activeChips.push({ key: "project", label: `Project: ${project?.name ?? "Selected"}`, clear: () => setFilter("projectId", "") });
  }
  if (filters.overdue) activeChips.push({ key: "overdue", label: "Overdue only", clear: () => setFilter("overdue", false) });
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
              <Icon name="task" className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-600" /> Delivery / Work items
              </p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-950">Tasks</h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-600">
                Plan, assign, and track delivery work across customers and projects.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live task board
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600">
                  {rows.length} on this page
                </span>
              </div>
            </div>
          </div>
          {canCreate ? (
            <Link to="/tasks/new">
              <Button className="h-11 gap-2 bg-brand-800 px-5 text-sm font-semibold shadow-lg shadow-brand-800/20 hover:bg-brand-900">
                <Icon name="plus" className="h-4 w-4" /> New task
              </Button>
            </Link>
          ) : null}
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Open" value={activeCount} detail="Todo, in progress, blocked" tone="brand" />
        <MetricCard label="Overdue" value={overdueCount} detail="Past due and still open" tone="rose" />
        <MetricCard label="Completed" value={doneCount} detail="Done on this page" tone="emerald" />
        <MetricCard label="Showing" value={rows.length} detail={filters.includeDeleted ? "Archived included" : "Active records"} tone="slate" />
      </div>

      <section aria-label="Task filters" className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search tasks</span>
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
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1.5 text-[10px] font-bold text-white">
                  {activeChips.length}
                </span>
              ) : null}
            </Button>
            <Button
              variant="secondary"
              className="h-11 rounded-xl border-slate-200 px-4 text-sm font-semibold text-slate-600"
              disabled={!hasActiveFilters}
              onClick={clearFilters}
            >
              <Icon name="x" className="h-4 w-4" /> Clear
            </Button>
          </div>
        </div>

        {filtersOpen ? (
          <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3 shadow-inner sm:grid-cols-2 sm:p-4 xl:grid-cols-4">
            <FilterField label="Status">
              <select className={controlClass} value={filters.status} onChange={(event) => setFilter("status", event.target.value as "" | TaskStatus)}>
                <option value="">All statuses</option>
                {TASK_STATUSES.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
              </select>
            </FilterField>
            <FilterField label="Priority">
              <select className={controlClass} value={filters.priority} onChange={(event) => setFilter("priority", event.target.value as "" | TaskPriority)}>
                <option value="">All priorities</option>
                {TASK_PRIORITIES.map((priority) => <option key={priority} value={priority}>{statusLabel(priority)}</option>)}
              </select>
            </FilterField>
            <FilterField label="Assignee">
              <select className={controlClass} value={filters.assignedUserId} onChange={(event) => setFilter("assignedUserId", event.target.value)}>
                <option value="">All assignees</option>
                {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.firstName} {owner.lastName}</option>)}
              </select>
            </FilterField>
            <FilterField label="Project">
              <select className={controlClass} value={filters.projectId} onChange={(event) => setFilter("projectId", event.target.value)}>
                <option value="">All projects</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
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
                <option value="createdAt:asc">Oldest</option>
                <option value="title:asc">Title A-Z</option>
                <option value="title:desc">Title Z-A</option>
              </select>
            </FilterField>
            <FilterField label="Overdue">
              <button
                type="button"
                role="switch"
                aria-checked={filters.overdue}
                onClick={() => setFilter("overdue", !filters.overdue)}
                className={`flex h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 text-sm font-semibold transition ${filters.overdue ? "border-brand-300 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600"}`}
              >
                <span>Overdue only</span>
                <Toggle on={filters.overdue} />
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
              <button
                key={chip.key}
                type="button"
                aria-label={`Remove ${chip.label} filter`}
                onClick={chip.clear}
                className="group inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-100 transition hover:bg-brand-100"
              >
                <span className="truncate">{chip.label}</span>
                <Icon name="x" className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
              </button>
            ))}
            <button type="button" onClick={clearFilters} className="ml-auto text-xs font-semibold text-slate-500 transition hover:text-rose-600">
              Clear all
            </button>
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
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                <th className="px-5 py-3">Task</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-4 py-3">Customer / Project</th>
                <th className="px-4 py-3">Due</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.isPending ? <LoadingRows /> : null}
              {!tasks.isPending && error ? (
                <tr><td colSpan={7} className="px-5 py-8"><ErrorState message={error} /></td></tr>
              ) : null}
              {!tasks.isPending && !error && rows.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-12"><EmptyState filtersActive={hasActiveFilters} onClear={clearFilters} canCreate={canCreate} /></td></tr>
              ) : null}
              {!tasks.isPending && !error
                ? rows.map((row) => (
                    <tr key={row.id} className={`border-b border-slate-100 transition hover:bg-brand-50/30 ${row.deletedAt ? "opacity-60" : ""}`}>
                      <td className="px-5 py-3.5">
                        <Link to={`/tasks/${row.id}`} className="group block min-w-0">
                          <span className="block truncate font-semibold text-slate-900 group-hover:text-brand-800">{row.title}</span>
                          <span className="mt-0.5 block font-mono text-[10px] text-slate-400">{row.taskNumber}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5"><TaskStatusBadge status={row.status} deleted={Boolean(row.deletedAt)} /></td>
                      <td className="px-4 py-3.5"><TaskPriorityBadge priority={row.priority} /></td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {row.assignee ? `${row.assignee.firstName} ${row.assignee.lastName}` : <span className="text-slate-400">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="truncate font-medium text-slate-700">{row.customer?.displayName ?? "-"}</p>
                        <p className="truncate text-xs text-slate-400">{row.project?.name ?? "No project"}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <DueLabel task={row} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          <Link to={`/tasks/${row.id}`} aria-label={`Open ${row.title}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-brand-700">
                            <Icon name="eye" className="h-4 w-4" />
                          </Link>
                          {canEdit && !row.deletedAt ? (
                            <Link to={`/tasks/${row.id}/edit`} aria-label={`Edit ${row.title}`} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-brand-700">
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
          <span className="font-medium">
            {rows.length} task{rows.length === 1 ? "" : "s"} on page {cursors.length}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="h-9 gap-1.5 px-3 text-xs font-semibold" disabled={cursors.length <= 1} onClick={() => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current))}>
              <Icon name="chevronLeft" className="h-3.5 w-3.5" /> Previous
            </Button>
            <Button
              variant="secondary"
              className="h-9 gap-1.5 px-3 text-xs font-semibold"
              disabled={!tasks.data?.pageInfo.hasNextPage}
              onClick={() => {
                const next = tasks.data?.pageInfo.nextCursor;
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
        title="Delete task?"
        description={<p>Soft-delete <span className="font-medium text-slate-900">{pendingDelete?.title}</span>?</p>}
        confirmLabel="Delete task"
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

function DueLabel({ task }: { task: Task }) {
  const overdue = isOverdue(task);
  const remaining = daysUntil(task.dueDate);
  return (
    <div>
      <p className={`font-medium tabular-nums ${overdue ? "text-rose-700" : "text-slate-700"}`}>{formatDate(task.dueDate)}</p>
      <p className={`text-xs ${overdue ? "text-rose-500" : "text-slate-400"}`}>
        {!task.dueDate ? "No due date" : overdue ? "Overdue" : remaining === 0 ? "Due today" : remaining !== null ? `in ${remaining} day${remaining === 1 ? "" : "s"}` : ""}
      </p>
    </div>
  );
}

function MetricCard({ label, value, detail, tone }: { label: string; value: number; detail: string; tone: "brand" | "rose" | "emerald" | "slate" }) {
  const accents = { brand: "bg-brand-500", rose: "bg-rose-500", emerald: "bg-emerald-500", slate: "bg-slate-400" };
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-sm">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${accents[tone]}`} />
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-950">{value}</p>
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
          <td colSpan={7} className="px-5 py-4"><div className="h-6 animate-pulse rounded-md bg-slate-100" /></td>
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
        <Icon name="task" className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-base font-bold text-slate-950">No tasks found</h2>
      <p className="mt-1 text-sm text-slate-600">{filtersActive ? "Try clearing the active filters." : "Create your first task to start tracking delivery work."}</p>
      <div className="mt-5 flex justify-center gap-2">
        {filtersActive ? <Button variant="secondary" onClick={onClear}>Clear filters</Button> : null}
        {canCreate ? <Link to="/tasks/new"><Button className="bg-brand-800 hover:bg-brand-900">New task</Button></Link> : null}
      </div>
    </div>
  );
}

type IconName =
  | "task"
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
    task: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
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
