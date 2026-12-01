import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { accountingKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createDeposit,
  deleteDeposit,
  getAccountingFormOptions,
  listDeposits,
  postDeposit,
  restoreDeposit,
} from "./api.ts";
import {
  AccountingShell,
  JournalViewerModal,
  ModalShell,
  PostWithPreviewModal,
  invalidateAccounting,
  useAccountingPermissions,
  useCursorPagination,
} from "./shared.tsx";
import { DOCUMENT_STATUSES, type DepositView, type DocumentStatusValue } from "./types.ts";

export default function BankDepositsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canCreate, canPost, canDelete, canRestore, canSeeDeleted } = useAccountingPermissions();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [bankAccountId, setBankAccountId] = useState(searchParams.get("bankAccountId") ?? "");
  const [status, setStatus] = useState<DocumentStatusValue | "">("");
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [postingTarget, setPostingTarget] = useState<DepositView | null>(null);
  const [viewingJournalId, setViewingJournalId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create form fields
  const [formBankId, setFormBankId] = useState("");
  const [formAccountId, setFormAccountId] = useState("");
  const [depositDate, setDepositDate] = useState(new Date().toISOString().slice(0, 10));
  const [payerName, setPayerName] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const paging = useCursorPagination(25);

  const formOptions = useQuery({
    queryKey: accountingKeys.formOptions(),
    queryFn: getAccountingFormOptions,
  });

  const listParams = {
    q: debouncedQ || undefined,
    bankAccountId: bankAccountId || undefined,
    status: status || undefined,
    includeDeleted: includeDeleted ? true : undefined,
    cursor: paging.cursor,
    limit: paging.pageSize,
  };

  const deposits = useQuery({
    queryKey: accountingKeys.deposits.list(listParams),
    queryFn: () => listDeposits(listParams),
  });

  useEffect(() => {
    paging.reset();
  }, [debouncedQ, bankAccountId, status, includeDeleted]);

  useEffect(() => {
    if (searchParams.get("new") === "1" && canCreate && formOptions.data) {
      openCreate(searchParams.get("bankAccountId") ?? undefined);
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, formOptions.data, canCreate]);

  const createMutation = useMutation({
    mutationFn: () => {
      const bank = formOptions.data?.bankAccounts.find((b) => b.id === formBankId);
      return createDeposit({
        bankAccountId: formBankId,
        accountId: formAccountId,
        depositDate,
        payerName: payerName.trim() || undefined,
        amount: Number(amount).toFixed(4),
        currencyCode: bank?.currencyCode,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      setFormError(null);
      setCreateOpen(false);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setFormError(getApiErrorMessage(err)),
  });

  const postMutation = useMutation({
    mutationFn: ({ id, description }: { id: string; description: string }) =>
      postDeposit(id, { description }),
    onSuccess: () => {
      setPostError(null);
      setPostingTarget(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setPostError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDeposit(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => restoreDeposit(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  function openCreate(preselectedBankId?: string) {
    const banks = formOptions.data?.bankAccounts ?? [];
    const accounts = formOptions.data?.accounts ?? [];
    const defaultCredit =
      accounts.find((a) => a.accountType === "REVENUE") ??
      accounts.find((a) => !a.isBank) ??
      accounts[0];
    setFormBankId(preselectedBankId || banks[0]?.id || "");
    setFormAccountId(defaultCredit?.id ?? "");
    setDepositDate(new Date().toISOString().slice(0, 10));
    setPayerName("");
    setAmount("");
    setReference("");
    setNotes("");
    setFormError(null);
    setCreateOpen(true);
  }

  const rows = deposits.data?.items ?? [];
  const banks = formOptions.data?.bankAccounts ?? [];
  const glAccounts = formOptions.data?.accounts ?? [];

  const columns: DataTableColumn<DepositView>[] = [
    {
      id: "depositNumber",
      header: "Deposit #",
      cell: (row) => <span className="font-mono text-xs font-bold text-slate-900">{row.depositNumber}</span>,
    },
    {
      id: "depositDate",
      header: "Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.depositDate)}</span>,
    },
    {
      id: "bankAccountName",
      header: "Deposit To Bank",
      cell: (row) => <span className="font-semibold text-slate-900">{row.bankAccountName}</span>,
    },
    {
      id: "account",
      header: "Credit Account (GL)",
      cell: (row) => (
        <span className="text-xs text-slate-700">
          <span className="font-mono font-semibold text-slate-600">{row.accountCode}</span> · {row.accountName}
        </span>
      ),
    },
    {
      id: "payerName",
      header: "Payer & Reference",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.payerName || "—"}</p>
          {row.reference ? <p className="text-[11px] text-slate-500">Ref: {row.reference}</p> : null}
        </div>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-mono font-bold tabular-nums text-emerald-700">
          {formatMoney(row.amount, row.currencyCode)}
        </span>
      ),
    },
    {
      id: "journal",
      header: "Journal",
      cell: (row) =>
        row.journalEntryId ? (
          <button
            type="button"
            onClick={() => setViewingJournalId(row.journalEntryId)}
            className="font-mono text-xs font-semibold text-brand-800 hover:underline"
          >
            {row.journalNumber ?? "View"}
          </button>
        ) : (
          <span className="text-xs text-slate-400">Draft</span>
        ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} deleted={Boolean(row.deletedAt)} />,
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.deletedAt ? (
            canRestore ? (
              <Button variant="secondary" className="h-7 px-2 text-xs" onClick={() => restoreMutation.mutate(row.id)}>
                Restore
              </Button>
            ) : null
          ) : (
            <>
              {row.status === "DRAFT" && canPost ? (
                <Button
                  className="h-7 bg-emerald-700 px-2.5 text-xs hover:bg-emerald-800"
                  onClick={() => {
                    setPostError(null);
                    setPostingTarget(row);
                  }}
                >
                  Post
                </Button>
              ) : null}
              {row.status === "DRAFT" && canDelete ? (
                <Button
                  variant="secondary"
                  className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50"
                  onClick={() => deleteMutation.mutate(row.id)}
                >
                  Delete
                </Button>
              ) : null}
            </>
          )}
        </div>
      ),
    },
  ];

  const postingBank = postingTarget ? banks.find((b) => b.id === postingTarget.bankAccountId) : undefined;

  return (
    <AccountingShell
      title="Bank Deposits"
      description="Record customer, owner, or miscellaneous bank deposits and post balanced journal + bank feed entries."
      actions={
        canCreate ? (
          <Button onClick={() => openCreate()} className="h-9 bg-slate-900 text-xs hover:bg-slate-800">
            + Record Bank Deposit
          </Button>
        ) : null
      }
    >
      {actionError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {actionError}
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="w-full sm:w-64">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search deposit #, payer, reference…"
              aria-label="Search bank deposits"
            />
          </div>
          <select
            aria-label="Filter by bank"
            value={bankAccountId}
            onChange={(e) => setBankAccountId(e.target.value)}
            className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Bank Accounts</option>
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as DocumentStatusValue | "")}
            className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Statuses</option>
            {DOCUMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === "DRAFT" ? "Draft" : "Posted"}
              </option>
            ))}
          </select>
        </div>

        {canSeeDeleted ? (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeDeleted}
              onChange={(e) => setIncludeDeleted(e.target.checked)}
              className="rounded border-slate-300"
            />
            Show deleted
          </label>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={deposits.isLoading}
        error={deposits.isError ? getApiErrorMessage(deposits.error) : null}
        emptyMessage="No bank deposits recorded yet."
        hasNextPage={Boolean(deposits.data?.pageInfo.hasNextPage)}
        hasPreviousPage={paging.hasPreviousPage}
        onNext={() => paging.goNext(deposits.data?.pageInfo.nextCursor)}
        onPrevious={paging.goPrevious}
        pageSize={paging.pageSize}
        onPageSizeChange={paging.setPageSize}
        onRetry={() => void deposits.refetch()}
        backTo="/accounting"
      />

      {/* Create Deposit Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record Bank Deposit"
        subtitle="Creates a draft bank deposit ready for GL review and posting."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => createMutation.mutate()}
              disabled={
                createMutation.isPending ||
                !formBankId ||
                !formAccountId ||
                !(Number(amount) > 0)
              }
            >
              {createMutation.isPending ? "Saving…" : "Create Draft Deposit"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-bank">
                Deposit To Bank Account <span className="text-red-500">*</span>
              </label>
              <select
                id="dep-bank"
                value={formBankId}
                onChange={(e) => setFormBankId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                <option value="">— Select Bank —</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.currencyCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-gl">
                Source / Credit GL Account <span className="text-red-500">*</span>
              </label>
              <select
                id="dep-gl"
                value={formAccountId}
                onChange={(e) => setFormAccountId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                <option value="">— Select GL Account —</option>
                {glAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} · {acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-date">
                Deposit Date
              </label>
              <Input id="dep-date" type="date" value={depositDate} onChange={(e) => setDepositDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-amt">
                Amount <span className="text-red-500">*</span>
              </label>
              <Input
                id="dep-amt"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-ref">
                Reference / Slip #
              </label>
              <Input
                id="dep-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. SLIP-8921"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-payer">
              Payer / Depositor Name
            </label>
            <Input
              id="dep-payer"
              value={payerName}
              onChange={(e) => setPayerName(e.target.value)}
              placeholder="Customer or depositor name"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="dep-notes">
              Notes
            </label>
            <textarea
              id="dep-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
              placeholder="Optional remarks"
            />
          </div>

          {formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </p>
          ) : null}
        </div>
      </ModalShell>

      <PostWithPreviewModal
        open={Boolean(postingTarget)}
        onClose={() => setPostingTarget(null)}
        title={postingTarget ? `Post Bank Deposit ${postingTarget.depositNumber}` : "Post Deposit"}
        subtitle="Posting locks this deposit, creates a balanced GL journal entry, and records a bank credit."
        currencyCode={postingTarget?.currencyCode ?? "PKR"}
        defaultDescription={postingTarget ? `Bank deposit ${postingTarget.depositNumber}` : ""}
        lines={
          postingTarget
            ? [
                {
                  label: `Deposit into ${postingTarget.bankAccountName}`,
                  accountCode: postingBank?.glAccountCode ?? "BANK",
                  accountName: postingTarget.bankAccountName,
                  debit: postingTarget.amount,
                  credit: "0",
                },
                {
                  label: `Credit source account (${postingTarget.payerName ?? "Depositor"})`,
                  accountCode: postingTarget.accountCode,
                  accountName: postingTarget.accountName,
                  debit: "0",
                  credit: postingTarget.amount,
                },
              ]
            : []
        }
        isPending={postMutation.isPending}
        error={postError}
        onConfirm={(description) => postingTarget && postMutation.mutate({ id: postingTarget.id, description })}
      />

      <JournalViewerModal journalId={viewingJournalId} onClose={() => setViewingJournalId(null)} />
    </AccountingShell>
  );
}
