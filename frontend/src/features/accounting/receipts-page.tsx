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
  createReceipt,
  deleteReceipt,
  getAccountingFormOptions,
  listReceipts,
  postReceipt,
  restoreReceipt,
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
import {
  DOCUMENT_STATUSES,
  RECEIPT_METHODS,
  RECEIPT_METHOD_LABELS,
  type DocumentStatusValue,
  type ReceiptMethodValue,
  type ReceiptView,
} from "./types.ts";

export default function AccountingReceiptsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canCreate, canPost, canDelete, canRestore, canSeeDeleted } = useAccountingPermissions();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [bankAccountId, setBankAccountId] = useState("");
  const [method, setMethod] = useState<ReceiptMethodValue | "">("");
  const [status, setStatus] = useState<DocumentStatusValue | "">("");
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<ReceiptView | null>(null);
  const [postingTarget, setPostingTarget] = useState<ReceiptView | null>(null);
  const [viewingJournalId, setViewingJournalId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create form fields
  const [payerName, setPayerName] = useState("");
  const [formMethod, setFormMethod] = useState<ReceiptMethodValue>("BANK_TRANSFER");
  const [formBankId, setFormBankId] = useState("");
  const [formAccountId, setFormAccountId] = useState("");
  const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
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
    method: method || undefined,
    status: status || undefined,
    includeDeleted: includeDeleted ? true : undefined,
    cursor: paging.cursor,
    limit: paging.pageSize,
  };

  const receipts = useQuery({
    queryKey: accountingKeys.receipts.list(listParams),
    queryFn: () => listReceipts(listParams),
  });

  useEffect(() => {
    paging.reset();
  }, [debouncedQ, bankAccountId, method, status, includeDeleted]);

  useEffect(() => {
    if (searchParams.get("new") === "1" && canCreate && formOptions.data) {
      openCreate();
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, formOptions.data, canCreate]);

  const createMutation = useMutation({
    mutationFn: () => {
      const bank = formOptions.data?.bankAccounts.find((b) => b.id === formBankId);
      return createReceipt({
        accountId: formAccountId,
        bankAccountId: formBankId || undefined,
        receiptDate,
        payerName: payerName.trim(),
        method: formMethod,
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
      postReceipt(id, { description }),
    onSuccess: () => {
      setPostError(null);
      setPostingTarget(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setPostError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteReceipt(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => restoreReceipt(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  function openCreate() {
    const banks = formOptions.data?.bankAccounts ?? [];
    const accounts = formOptions.data?.accounts ?? [];
    const defaultCredit =
      accounts.find((a) => a.accountType === "REVENUE") ??
      accounts.find((a) => !a.isBank && !a.isCash) ??
      accounts[0];
    setPayerName("");
    setFormMethod("BANK_TRANSFER");
    setFormBankId(banks[0]?.id ?? "");
    setFormAccountId(defaultCredit?.id ?? "");
    setReceiptDate(new Date().toISOString().slice(0, 10));
    setAmount("");
    setReference("");
    setNotes("");
    setFormError(null);
    setCreateOpen(true);
  }

  const banks = formOptions.data?.bankAccounts ?? [];
  const glAccounts = formOptions.data?.accounts ?? [];
  const cashGl = glAccounts.find((a) => a.isCash) ?? glAccounts.find((a) => a.code === "10000");
  const rows = receipts.data?.items ?? [];

  const columns: DataTableColumn<ReceiptView>[] = [
    {
      id: "receiptNumber",
      header: "Receipt #",
      cell: (row) => (
        <button
          type="button"
          onClick={() => setViewingReceipt(row)}
          className="font-mono text-xs font-bold text-brand-800 hover:underline"
        >
          {row.receiptNumber}
        </button>
      ),
    },
    {
      id: "receiptDate",
      header: "Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.receiptDate)}</span>,
    },
    {
      id: "payerName",
      header: "Payer",
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.payerName}</p>
          {row.reference ? <p className="text-[11px] text-slate-500">Ref: {row.reference}</p> : null}
        </div>
      ),
    },
    {
      id: "method",
      header: "Method",
      cell: (row) => (
        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
          {RECEIPT_METHOD_LABELS[row.method]}
        </span>
      ),
    },
    {
      id: "accounts",
      header: "Deposit & Credit Account",
      cell: (row) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">
            {row.bankAccountName ?? `${cashGl?.code ?? "10000"} · Cash on Hand`}
          </p>
          <p className="text-[11px] text-slate-500">
            CR <span className="font-mono">{row.accountCode}</span> · {row.accountName}
          </p>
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
          <Button variant="secondary" className="h-7 px-2 text-xs" onClick={() => setViewingReceipt(row)}>
            View
          </Button>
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

  const needsBank = formMethod === "BANK_TRANSFER";
  const postingBank = postingTarget?.bankAccountId
    ? banks.find((b) => b.id === postingTarget.bankAccountId)
    : undefined;

  return (
    <AccountingShell
      title="Accounting Receipts"
      description="View official accounting receipts, record cash/bank/cheque inflows, and post verified GL vouchers."
      actions={
        canCreate ? (
          <Button onClick={openCreate} className="h-9 bg-slate-900 text-xs hover:bg-slate-800">
            + New Accounting Receipt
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
              placeholder="Search receipt #, payer, reference…"
              aria-label="Search accounting receipts"
            />
          </div>
          <select
            aria-label="Filter by method"
            value={method}
            onChange={(e) => setMethod(e.target.value as ReceiptMethodValue | "")}
            className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Methods</option>
            {RECEIPT_METHODS.map((m) => (
              <option key={m} value={m}>
                {RECEIPT_METHOD_LABELS[m]}
              </option>
            ))}
          </select>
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
        isLoading={receipts.isLoading}
        error={receipts.isError ? getApiErrorMessage(receipts.error) : null}
        emptyMessage="No accounting receipts found."
        hasNextPage={Boolean(receipts.data?.pageInfo.hasNextPage)}
        hasPreviousPage={paging.hasPreviousPage}
        onNext={() => paging.goNext(receipts.data?.pageInfo.nextCursor)}
        onPrevious={paging.goPrevious}
        pageSize={paging.pageSize}
        onPageSizeChange={paging.setPageSize}
        onRetry={() => void receipts.refetch()}
        backTo="/accounting"
      />

      {/* Create Accounting Receipt Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Accounting Receipt"
        subtitle="Record funds received via Cash, Bank Transfer, Cheque, Card, or Online payment."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => createMutation.mutate()}
              disabled={
                createMutation.isPending ||
                payerName.trim().length < 2 ||
                !formAccountId ||
                (needsBank && !formBankId) ||
                !(Number(amount) > 0)
              }
            >
              {createMutation.isPending ? "Saving…" : "Create Draft Receipt"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-payer">
                Payer Name <span className="text-red-500">*</span>
              </label>
              <Input
                id="rec-payer"
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="Customer or payer organization"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-method">
                Payment Method <span className="text-red-500">*</span>
              </label>
              <select
                id="rec-method"
                value={formMethod}
                onChange={(e) => setFormMethod(e.target.value as ReceiptMethodValue)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                {RECEIPT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {RECEIPT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-bank">
                Deposit To Bank Account {needsBank ? <span className="text-red-500">*</span> : "(Optional — Cash default)"}
              </label>
              <select
                id="rec-bank"
                value={formBankId}
                onChange={(e) => setFormBankId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                {!needsBank ? <option value="">— Cash on Hand (GL {cashGl?.code ?? "10000"}) —</option> : <option value="">— Select Bank —</option>}
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.currencyCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-gl">
                Credit GL Account <span className="text-red-500">*</span>
              </label>
              <select
                id="rec-gl"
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
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-date">
                Receipt Date
              </label>
              <Input id="rec-date" type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-amt">
                Amount <span className="text-red-500">*</span>
              </label>
              <Input
                id="rec-amt"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-ref">
                Reference / Cheque #
              </label>
              <Input
                id="rec-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. CHQ-5501"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="rec-notes">
              Notes
            </label>
            <textarea
              id="rec-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
              placeholder="Optional payment receipt memo"
            />
          </div>

          {formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </p>
          ) : null}
        </div>
      </ModalShell>

      {/* View Official Receipt Voucher Modal */}
      <ModalShell
        open={Boolean(viewingReceipt)}
        onClose={() => setViewingReceipt(null)}
        title={viewingReceipt ? `Accounting Receipt ${viewingReceipt.receiptNumber}` : "Receipt"}
        subtitle="Official ITCS accounting receipt voucher"
        maxWidthClass="max-w-2xl"
        footer={
          <>
            {viewingReceipt?.journalEntryId ? (
              <Button
                variant="secondary"
                onClick={() => {
                  const jid = viewingReceipt.journalEntryId;
                  setViewingReceipt(null);
                  setViewingJournalId(jid);
                }}
              >
                View Journal {viewingReceipt.journalNumber}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => window.print()}>
              Print Receipt
            </Button>
            <Button onClick={() => setViewingReceipt(null)}>Close</Button>
          </>
        }
      >
        {viewingReceipt ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-xs">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Official Accounting Receipt
                </p>
                <h3 className="mt-0.5 font-mono text-lg font-black text-slate-950">
                  {viewingReceipt.receiptNumber}
                </h3>
                <p className="text-slate-500">Issued {formatDate(viewingReceipt.receiptDate)}</p>
              </div>
              <div className="text-right">
                <StatusPill status={viewingReceipt.status} deleted={Boolean(viewingReceipt.deletedAt)} />
                <p className="mt-2 text-xl font-black text-emerald-700">
                  {formatMoney(viewingReceipt.amount, viewingReceipt.currencyCode)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-slate-400">Received From</p>
                <p className="mt-0.5 font-bold text-slate-900">{viewingReceipt.payerName}</p>
              </div>
              <div>
                <p className="text-slate-400">Payment Method</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {RECEIPT_METHOD_LABELS[viewingReceipt.method]}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Deposit Account</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {viewingReceipt.bankAccountName ?? `${cashGl?.code ?? "10000"} · Cash on Hand`}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Credited GL Account</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {viewingReceipt.accountCode} · {viewingReceipt.accountName}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Reference</p>
                <p className="mt-0.5 font-mono text-slate-800">{viewingReceipt.reference || "—"}</p>
              </div>
              <div>
                <p className="text-slate-400">Posted At</p>
                <p className="mt-0.5 text-slate-800">
                  {viewingReceipt.postedAt ? formatDate(viewingReceipt.postedAt) : "Not yet posted"}
                </p>
              </div>
            </div>

            {viewingReceipt.notes ? (
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-slate-700">
                <span className="font-semibold text-slate-900">Notes: </span>
                {viewingReceipt.notes}
              </div>
            ) : null}
          </div>
        ) : null}
      </ModalShell>

      <PostWithPreviewModal
        open={Boolean(postingTarget)}
        onClose={() => setPostingTarget(null)}
        title={postingTarget ? `Post Receipt ${postingTarget.receiptNumber}` : "Post Receipt"}
        subtitle="Posting creates a balanced GL journal entry and updates bank activity when linked to a bank account."
        currencyCode={postingTarget?.currencyCode ?? "PKR"}
        defaultDescription={postingTarget ? `Accounting receipt ${postingTarget.receiptNumber}` : ""}
        lines={
          postingTarget
            ? [
                {
                  label: postingBank ? `Deposit into ${postingBank.name}` : "Receive into Cash on Hand",
                  accountCode: postingBank?.glAccountCode ?? cashGl?.code ?? "10000",
                  accountName: postingBank?.name ?? cashGl?.name ?? "Cash on Hand",
                  debit: postingTarget.amount,
                  credit: "0",
                },
                {
                  label: `Credit account (${postingTarget.payerName})`,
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
