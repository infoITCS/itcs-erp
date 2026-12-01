import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { accountingKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createTransfer,
  deleteTransfer,
  getAccountingFormOptions,
  listTransfers,
  postTransfer,
  restoreTransfer,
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
import { DOCUMENT_STATUSES, type DocumentStatusValue, type TransferView } from "./types.ts";

export default function BankTransfersPage() {
  const queryClient = useQueryClient();
  const { canCreate, canPost, canDelete, canRestore, canSeeDeleted } = useAccountingPermissions();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [bankAccountId, setBankAccountId] = useState("");
  const [status, setStatus] = useState<DocumentStatusValue | "">("");
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [postingTarget, setPostingTarget] = useState<TransferView | null>(null);
  const [viewingJournalId, setViewingJournalId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create form state
  const [fromBankId, setFromBankId] = useState("");
  const [toBankId, setToBankId] = useState("");
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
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

  const transfers = useQuery({
    queryKey: accountingKeys.transfers.list(listParams),
    queryFn: () => listTransfers(listParams),
  });

  useEffect(() => {
    paging.reset();
  }, [debouncedQ, bankAccountId, status, includeDeleted]);

  const createMutation = useMutation({
    mutationFn: () => {
      const fromBank = formOptions.data?.bankAccounts.find((b) => b.id === fromBankId);
      return createTransfer({
        fromBankAccountId: fromBankId,
        toBankAccountId: toBankId,
        transferDate,
        amount: Number(amount).toFixed(4),
        currencyCode: fromBank?.currencyCode,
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
      postTransfer(id, { description }),
    onSuccess: () => {
      setPostError(null);
      setPostingTarget(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setPostError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteTransfer(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => restoreTransfer(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  function openCreate() {
    const banks = formOptions.data?.bankAccounts ?? [];
    setFromBankId(banks[0]?.id ?? "");
    setToBankId(banks[1]?.id ?? "");
    setTransferDate(new Date().toISOString().slice(0, 10));
    setAmount("");
    setReference("");
    setNotes("");
    setFormError(null);
    setCreateOpen(true);
  }

  const banks = formOptions.data?.bankAccounts ?? [];
  const rows = transfers.data?.items ?? [];

  const columns: DataTableColumn<TransferView>[] = [
    {
      id: "transferNumber",
      header: "Transfer #",
      cell: (row) => <span className="font-mono text-xs font-bold text-slate-900">{row.transferNumber}</span>,
    },
    {
      id: "transferDate",
      header: "Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.transferDate)}</span>,
    },
    {
      id: "route",
      header: "From Bank → To Bank",
      cell: (row) => (
        <div className="min-w-[230px] text-xs">
          <span className="font-semibold text-slate-900">{row.fromBankAccountName}</span>
          <span className="mx-1.5 text-slate-400">→</span>
          <span className="font-semibold text-slate-900">{row.toBankAccountName}</span>
          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
            GL {row.fromAccountCode} → GL {row.toAccountCode}
          </p>
        </div>
      ),
    },
    {
      id: "reference",
      header: "Reference & Notes",
      cell: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{row.reference || "—"}</p>
          {row.notes ? <p className="truncate text-[11px] text-slate-500">{row.notes}</p> : null}
        </div>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-mono font-bold tabular-nums text-slate-950">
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

  const sameBankError = Boolean(fromBankId && toBankId && fromBankId === toBankId);

  return (
    <AccountingShell
      title="Bank Transfers"
      description="Move liquidity cleanly between corporate bank accounts with automatic contra GL journals and dual bank feed entries."
      actions={
        canCreate ? (
          <Button onClick={openCreate} className="h-9 bg-slate-900 text-xs hover:bg-slate-800">
            + New Bank Transfer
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
              placeholder="Search transfer #, reference, notes…"
              aria-label="Search bank transfers"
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
        isLoading={transfers.isLoading}
        error={transfers.isError ? getApiErrorMessage(transfers.error) : null}
        emptyMessage="No inter-bank transfers recorded yet."
        hasNextPage={Boolean(transfers.data?.pageInfo.hasNextPage)}
        hasPreviousPage={paging.hasPreviousPage}
        onNext={() => paging.goNext(transfers.data?.pageInfo.nextCursor)}
        onPrevious={paging.goPrevious}
        pageSize={paging.pageSize}
        onPageSizeChange={paging.setPageSize}
        onRetry={() => void transfers.refetch()}
        backTo="/accounting"
      />

      {/* Create Transfer Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Bank Transfer"
        subtitle="Select two different bank accounts in the same currency."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => createMutation.mutate()}
              disabled={
                createMutation.isPending ||
                !fromBankId ||
                !toBankId ||
                sameBankError ||
                !(Number(amount) > 0)
              }
            >
              {createMutation.isPending ? "Saving…" : "Create Draft Transfer"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          {banks.length < 2 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">
              You need at least two active bank accounts to create an inter-bank transfer. Add another bank account in Bank Activity first.
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="tr-from">
                From Bank Account <span className="text-red-500">*</span>
              </label>
              <select
                id="tr-from"
                value={fromBankId}
                onChange={(e) => setFromBankId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                <option value="">— Select Source Bank —</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.currencyCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="tr-to">
                To Bank Account <span className="text-red-500">*</span>
              </label>
              <select
                id="tr-to"
                value={toBankId}
                onChange={(e) => setToBankId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                <option value="">— Select Destination Bank —</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.currencyCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {sameBankError ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
              Source and destination bank accounts must be different.
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="tr-date">
                Transfer Date
              </label>
              <Input id="tr-date" type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="tr-amt">
                Amount <span className="text-red-500">*</span>
              </label>
              <Input
                id="tr-amt"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="tr-ref">
                Reference / Wire #
              </label>
              <Input
                id="tr-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. IBFT-4012"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="tr-notes">
              Notes
            </label>
            <textarea
              id="tr-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
              placeholder="Optional treasury transfer remarks"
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
        title={postingTarget ? `Post Bank Transfer ${postingTarget.transferNumber}` : "Post Transfer"}
        subtitle="Posting creates a balanced contra journal entry and updates both bank activity feeds."
        currencyCode={postingTarget?.currencyCode ?? "PKR"}
        defaultDescription={postingTarget ? `Bank transfer ${postingTarget.transferNumber}` : ""}
        lines={
          postingTarget
            ? [
                {
                  label: `Receive into ${postingTarget.toBankAccountName}`,
                  accountCode: postingTarget.toAccountCode,
                  accountName: postingTarget.toBankAccountName,
                  debit: postingTarget.amount,
                  credit: "0",
                },
                {
                  label: `Transfer out from ${postingTarget.fromBankAccountName}`,
                  accountCode: postingTarget.fromAccountCode,
                  accountName: postingTarget.fromBankAccountName,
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
