import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { accountingKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { getJournal, postJournal } from "./api.ts";
import {
  ACCOUNT_TYPE_LABELS,
  SOURCE_TYPE_LABELS,
  type AccountTypeValue,
  type BankTransactionDirectionValue,
} from "./types.ts";

export const ACCOUNTING_NAV = [
  { to: "/accounting", label: "Dashboard", end: true },
  { to: "/accounting/bank-activity", label: "Bank Activity" },
  { to: "/accounting/accounts", label: "Chart of Accounts" },
  { to: "/accounting/transactions", label: "Accounting Transactions" },
  { to: "/accounting/deposits", label: "Bank Deposits" },
  { to: "/accounting/transfers", label: "Bank Transfers" },
  { to: "/accounting/receipts", label: "Accounting Receipts" },
] as const;

export function useAccountingPermissions() {
  const canRead = useHasPermission("accounting:read");
  const canCreate = useHasPermission("accounting:create");
  const canUpdate = useHasPermission("accounting:update");
  const canPost = useHasPermission(["accounting:post", "accounting:manage"]);
  const canDelete = useHasPermission(["accounting:delete", "accounting:manage"]);
  const canRestore = useHasPermission(["accounting:restore", "accounting:manage"]);
  const canManage = useHasPermission("accounting:manage");
  const canSeeDeleted = canDelete || canRestore || canManage;

  return {
    canRead,
    canCreate,
    canUpdate,
    canPost,
    canDelete,
    canRestore,
    canManage,
    canSeeDeleted,
  };
}

export function useCursorPagination(initialPageSize = 25) {
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const cursor = cursors.at(-1);

  return {
    pageSize,
    cursor,
    hasPreviousPage: cursors.length > 1,
    setPageSize: (next: number) => {
      setPageSize(next);
      setCursors([undefined]);
    },
    reset: () => setCursors([undefined]),
    goNext: (nextCursor: string | null | undefined) => {
      if (nextCursor) {
        setCursors((current) => [...current, nextCursor]);
      }
    },
    goPrevious: () => {
      setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current));
    },
  };
}

export function invalidateAccounting(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: accountingKeys.all() });
}

export function AccountTypeBadge({ type }: { type: AccountTypeValue }) {
  const tone: Record<AccountTypeValue, string> = {
    ASSET: "bg-sky-50 text-sky-800 ring-sky-200",
    LIABILITY: "bg-amber-50 text-amber-800 ring-amber-200",
    EQUITY: "bg-indigo-50 text-indigo-800 ring-indigo-200",
    REVENUE: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    EXPENSE: "bg-rose-50 text-rose-800 ring-rose-200",
  };
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${tone[type]}`}>
      {ACCOUNT_TYPE_LABELS[type]}
    </span>
  );
}

export function DirectionBadge({ direction }: { direction: BankTransactionDirectionValue }) {
  const isCredit = direction === "CREDIT";
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        isCredit ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-rose-200"
      }`}
    >
      <span>{isCredit ? "↓" : "↑"}</span>
      {isCredit ? "Credit (In)" : "Debit (Out)"}
    </span>
  );
}

export function AccountingShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-[1440px] flex-col gap-5">
      {/* Enterprise Finance Header */}
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span className="h-2 w-2 rounded-full bg-brand-600" />
              <span>Finance &amp; Accounting</span>
              <span>/</span>
              <span className="text-slate-800">{title}</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">{title}</h1>
            <p className="mt-0.5 text-xs text-slate-600">{description}</p>
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>

        {/* Sub-module Enterprise Navigation Bar */}
        <nav
          aria-label="Accounting sections"
          className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 pt-3"
        >
          {ACCOUNTING_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? item.end : false}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            to="/expenses"
            className="ml-auto whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Expenses →
          </Link>
        </nav>
      </header>

      {children}
    </section>
  );
}

export function ModalShell({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidthClass = "max-w-xl",
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative z-10 flex max-h-[92vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-950">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function JournalViewerModal({
  journalId,
  onClose,
}: {
  journalId: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { canPost } = useAccountingPermissions();
  const [postError, setPostError] = useState<string | null>(null);

  const journal = useQuery({
    queryKey: accountingKeys.journals.detail(journalId ?? "none"),
    queryFn: () => getJournal(journalId!),
    enabled: Boolean(journalId),
  });

  const postMutation = useMutation({
    mutationFn: () => postJournal(journalId!),
    onSuccess: () => {
      setPostError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setPostError(getApiErrorMessage(err)),
  });

  const entry = journal.data;

  return (
    <ModalShell
      open={Boolean(journalId)}
      onClose={onClose}
      title={entry ? `Journal Entry ${entry.entryNumber}` : "Journal Entry Details"}
      subtitle={entry ? `${SOURCE_TYPE_LABELS[entry.sourceType] ?? entry.sourceType} · ${formatDate(entry.entryDate)}` : "Loading double-entry ledger lines…"}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          {entry && entry.status === "DRAFT" && canPost ? (
            <Button
              onClick={() => postMutation.mutate()}
              disabled={postMutation.isPending}
              className="bg-emerald-700 hover:bg-emerald-800"
            >
              {postMutation.isPending ? "Posting…" : "Post to General Ledger"}
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {journal.isLoading ? (
        <div className="py-10 text-center text-xs text-slate-500">Loading journal lines…</div>
      ) : journal.isError ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {getApiErrorMessage(journal.error)}
        </div>
      ) : entry ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-slate-500">Status</p>
              <div className="mt-1">
                <StatusPill status={entry.status} />
              </div>
            </div>
            <div>
              <p className="text-slate-500">Entry Date</p>
              <p className="mt-1 font-semibold text-slate-900">{formatDate(entry.entryDate)}</p>
            </div>
            <div>
              <p className="text-slate-500">Source Module</p>
              <p className="mt-1 font-semibold text-slate-900">
                {SOURCE_TYPE_LABELS[entry.sourceType] ?? entry.sourceType}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Posted At</p>
              <p className="mt-1 font-semibold text-slate-900">
                {entry.postedAt ? formatDate(entry.postedAt) : "Not posted"}
              </p>
            </div>
          </div>

          {entry.description ? (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Memo / Description: </span>
              {entry.description}
            </div>
          ) : null}

          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Code</th>
                  <th className="px-3.5 py-2.5 font-semibold">Account Name</th>
                  <th className="px-3.5 py-2.5 font-semibold">Line Memo</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Debit</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entry.lines.map((line) => (
                  <tr key={line.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-800">
                      {line.accountCode}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-slate-900">
                      {line.accountName ?? "GL Account"}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-500">{line.memo || "—"}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {Number(line.debit) > 0 ? formatMoney(line.debit, entry.currencyCode) : "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {Number(line.credit) > 0 ? formatMoney(line.credit, entry.currencyCode) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-950">
                <tr>
                  <td colSpan={3} className="px-3.5 py-2.5 text-right text-slate-600">
                    Balanced Ledger Totals ({entry.currencyCode}):
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                    {formatMoney(entry.debitTotal, entry.currencyCode)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                    {formatMoney(entry.creditTotal, entry.currencyCode)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {postError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {postError}
            </p>
          ) : null}
        </div>
      ) : null}
    </ModalShell>
  );
}

export interface PostingPreviewLine {
  label: string;
  accountCode: string;
  accountName: string;
  debit: string;
  credit: string;
}

export function PostWithPreviewModal({
  open,
  title,
  subtitle,
  currencyCode,
  defaultDescription,
  lines,
  isPending,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  subtitle: string;
  currencyCode: string;
  defaultDescription: string;
  lines: PostingPreviewLine[];
  isPending: boolean;
  error: string | null;
  onConfirm: (description: string) => void;
  onClose: () => void;
}) {
  const [description, setDescription] = useState(defaultDescription);

  useEffect(() => {
    if (open) setDescription(defaultDescription);
  }, [open, defaultDescription]);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => onConfirm(description.trim() || defaultDescription)}
            disabled={isPending}
            className="bg-emerald-700 hover:bg-emerald-800"
          >
            {isPending ? "Posting…" : "Confirm & Post to GL"}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div>
          <label className="mb-1 block font-semibold text-slate-700" htmlFor="post-doc-desc">
            Journal Posting Description
          </label>
          <Input
            id="post-doc-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={defaultDescription}
          />
        </div>

        <div>
          <p className="mb-1.5 font-semibold text-slate-700">Automatic General Ledger Impact</p>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Account</th>
                  <th className="px-3 py-2 text-right font-semibold">Debit</th>
                  <th className="px-3 py-2 text-right font-semibold">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2">
                      <span className="font-mono font-semibold text-slate-800">{line.accountCode}</span>{" "}
                      <span className="text-slate-700">{line.accountName}</span>
                      <p className="text-[11px] text-slate-400">{line.label}</p>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                      {Number(line.debit) > 0 ? formatMoney(line.debit, currencyCode) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                      {Number(line.credit) > 0 ? formatMoney(line.credit, currencyCode) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {error}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}
