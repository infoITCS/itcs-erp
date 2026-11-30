import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PrintPreviewModal } from "@/components/documents/PrintPreviewModal.tsx";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  EXPENSE_PERMISSIONS,
  EXPENSE_STATUSES,
  EXPENSE_STATUS_TRANSITIONS,
  changeExpenseStatus,
  deleteExpense,
  expenseBalance,
  expenseDocNumber,
  expenseLineTypeLabel,
  expensePaymentMethodLabel,
  expensePaymentStatusLabel,
  expenseStatusLabel,
  getExpense,
  postExpense,
  reconcileExpense,
  recordExpensePayment,
  removeExpenseAttachment,
  restoreExpense,
  type ExpensePaymentMethod,
  type ExpenseStatus,
} from "./api.ts";
import {
  Detail,
  ErrorState,
  LoadingState,
  MetricCard,
  MetricGrid,
  Panel,
  StatusPill,
  buildPrintableProps,
  formatDate,
  formatMoney,
  formatQuantity,
  statusLabel,
} from "../purchasing/shared.tsx";

export default function ExpenseDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canUpdate = useHasPermission(EXPENSE_PERMISSIONS.update);
  const canDelete = useHasPermission(EXPENSE_PERMISSIONS.delete);
  const canApprove = useHasPermission(EXPENSE_PERMISSIONS.approve);
  const canPost = useHasPermission(EXPENSE_PERMISSIONS.post);
  const canPay = useHasPermission(EXPENSE_PERMISSIONS.pay);

  const [statusOpen, setStatusOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<ExpenseStatus | "">("");
  const [statusReason, setStatusReason] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod | "">("");
  const [paymentReference, setPaymentReference] = useState("");
  const [reconcileReference, setReconcileReference] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const expense = useQuery({ queryKey: ["expenses", id], queryFn: () => getExpense(id), enabled: Boolean(id) });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["expenses"] });
  };

  const changeStatus = useMutation({
    mutationFn: () =>
      targetStatus === "POSTED"
        ? postExpense(id)
        : changeExpenseStatus(id, targetStatus as ExpenseStatus, statusReason || undefined),
    onSuccess: async () => {
      setStatusOpen(false);
      setTargetStatus("");
      setStatusReason("");
      setActionError(null);
      await refresh();
    },
    onError: (error) => {
      setStatusOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const recordPayment = useMutation({
    mutationFn: () =>
      recordExpensePayment(id, {
        amount: paymentAmount,
        paymentDate,
        paymentMethod: paymentMethod || undefined,
        reference: paymentReference || undefined,
      }),
    onSuccess: async () => {
      setPaymentOpen(false);
      setPaymentAmount("");
      setPaymentReference("");
      setActionError(null);
      await refresh();
    },
    onError: (error) => {
      setPaymentOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const reconcile = useMutation({
    mutationFn: () => reconcileExpense(id, { reference: reconcileReference }),
    onSuccess: async () => {
      setReconcileOpen(false);
      setReconcileReference("");
      setActionError(null);
      await refresh();
    },
    onError: (error) => {
      setReconcileOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const removeAttachment = useMutation({
    mutationFn: (attachmentId: string) => removeExpenseAttachment(id, attachmentId),
    onSuccess: refresh,
    onError: (error) => setActionError(getApiErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: () => deleteExpense(id),
    onSuccess: async () => {
      setDeleteOpen(false);
      await navigate("/expenses");
    },
    onError: (error) => {
      setDeleteOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const restore = useMutation({
    mutationFn: () => restoreExpense(id),
    onSuccess: refresh,
    onError: (error) => setActionError(getApiErrorMessage(error)),
  });

  if (expense.isPending) {
    return <LoadingState label="Loading expense…" />;
  }
  if (expense.isError || !expense.data) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorState
          message={expense.isError ? getApiErrorMessage(expense.error) : "Expense not found"}
          onRetry={() => expense.refetch()}
          backTo="/expenses"
          backLabel="Back to expenses"
        />
      </div>
    );
  }

  const row = expense.data;
  const lines = row.lines ?? [];
  const attachments = row.attachments ?? [];
  const balance = expenseBalance(row);
  const allowedStatuses = EXPENSE_STATUS_TRANSITIONS[row.status] ?? [];
  const canChangeStatus = !row.deletedAt && (canApprove || canUpdate) && allowedStatuses.length > 0;
  const canEdit = canUpdate && !row.deletedAt && Number(row.amountPaid) === 0 && ["DRAFT", "SUBMITTED"].includes(row.status);
  const canDeleteNow = canDelete && !row.deletedAt && Number(row.amountPaid) === 0 && ["DRAFT", "SUBMITTED"].includes(row.status);
  const canPostNow = canPost && !row.deletedAt && row.status === "APPROVED";
  const canRecordPayment =
    (canPay || canApprove || canUpdate) &&
    !row.deletedAt &&
    !["VOID", "REJECTED"].includes(row.status) &&
    balance > 0;
  const canReconcile =
    (canPay || canApprove || canUpdate) && !row.deletedAt && ["PAID", "PARTIALLY_PAID"].includes(row.paymentStatus);
  const printProps = buildPrintableProps({
    type: "EXPENSE",
    documentNumber: expenseDocNumber(row),
    date: formatDate(row.expenseDate),
    dueDate: formatDate(row.dueDate),
    paymentTerms: row.paymentTerm ? `${row.paymentTerm.name} (${row.paymentTerm.dueDays} days)` : "Due on receipt",
    partyName: row.merchant || row.vendor?.displayName || row.vendor?.name || "Expense payee",
    partyAddress: undefined,
    taxId: undefined,
    lines: lines.map((line) => ({
      id: line.id,
      name: line.description || "Expense",
      description: expenseLineTypeLabel(line.lineType),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxAmount: line.lineTax,
      lineTotal: line.lineTotal,
    })),
    subtotal: row.subtotal,
    taxAmount: row.taxTotal,
    total: row.total,
    notes: row.notes ?? row.description ?? undefined,
    currencyCode: row.currencyCode,
  });

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="border-b border-slate-200 pb-5">
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-800">
          <Link className="hover:underline" to="/expenses">Finance / Expenses</Link>
          <span className="text-slate-400">/</span>
          <span className="font-mono text-slate-500">{expenseDocNumber(row)}</span>
        </p>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold text-slate-950">{row.merchant || "Expense"}</h1>
              <StatusPill status={row.status} deleted={Boolean(row.deletedAt)} />
              <StatusPill status={row.paymentStatus} />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Incurred {formatDate(row.expenseDate)} · Due {formatDate(row.dueDate)} · {row.currencyCode}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {row.deletedAt ? (
              canDelete ? (
                <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={restore.isPending} onClick={() => restore.mutate()}>
                  {restore.isPending ? "Restoring…" : "Restore expense"}
                </Button>
              ) : null
            ) : (
              <>
                {canEdit ? (
                  <Link to={`/expenses/${id}/edit`}>
                    <Button variant="secondary">Edit</Button>
                  </Link>
                ) : null}
                {canChangeStatus ? (
                  <Button variant="secondary" onClick={() => setStatusOpen(true)}>Change status</Button>
                ) : null}
                {canPostNow ? (
                  <Button
                    className="bg-brand-800 hover:bg-brand-900"
                    disabled={changeStatus.isPending}
                    onClick={() => {
                      setTargetStatus("POSTED");
                      changeStatus.mutate();
                    }}
                  >
                    Post to ledger
                  </Button>
                ) : null}
                {canRecordPayment ? (
                  <Button variant="secondary" onClick={() => setPaymentOpen(true)}>Record payment</Button>
                ) : null}
                {canReconcile ? (
                  <Button variant="secondary" onClick={() => setReconcileOpen(true)}>Reconcile</Button>
                ) : null}
                <Button variant="secondary" onClick={() => setPrintOpen(true)}>Print preview</Button>
                {canDeleteNow ? (
                  <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => setDeleteOpen(true)}>Delete</Button>
                ) : null}
              </>
            )}
          </div>
        </div>
        {row.deletedAt ? (
          <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            This expense was deleted on {formatDate(row.deletedAt)}.
          </p>
        ) : null}
        {row.status === "REJECTED" ? (
          <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            This claim was rejected. {canChangeStatus ? "It can be returned to draft for correction." : ""}
          </p>
        ) : null}
        {row.status === "POSTED" && row.journalEntry ? (
          <p className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            Posted to the ledger as {row.journalEntry.journalNumber ?? expenseDocNumber(row.journalEntry)}.
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {actionError}
          </p>
        ) : null}
      </div>

      <MetricGrid>
        <MetricCard label="Total" value={formatMoney(row.total, row.currencyCode)} hint="Approved claim value" />
        <MetricCard label="Paid" value={formatMoney(row.amountPaid, row.currencyCode)} hint={expensePaymentStatusLabel(row.paymentStatus)} />
        <MetricCard label="Balance" value={formatMoney(balance, row.currencyCode)} hint="Still outstanding" />
        <MetricCard label="Lines" value={String(lines.length)} hint="Claim items" />
      </MetricGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="flex flex-col gap-4">
          <Panel title="Expense lines">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3 text-right">Qty</th>
                    <th className="py-2 pr-3 text-right">Unit price</th>
                    <th className="py-2 pr-3 text-right">Tax</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3">
                        <p className="font-medium text-slate-800">{line.description}</p>
                        <p className="text-xs text-slate-500">
                          {line.receiptNumber ? `Receipt ${line.receiptNumber}` : "No receipt number"}
                          {line.expenseAccount ? ` · ${line.expenseAccount}` : ""}
                        </p>
                      </td>
                      <td className="py-2 pr-3 text-xs text-slate-600">{expenseLineTypeLabel(line.lineType)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatQuantity(line.quantity)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatMoney(line.unitPrice, row.currencyCode)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatMoney(line.lineTax, row.currencyCode)}</td>
                      <td className="py-2 text-right font-medium tabular-nums">{formatMoney(line.lineTotal, row.currencyCode)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Attachments">
            {attachments.length === 0 ? (
              <p className="text-sm text-slate-500">No receipts attached.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {attachments.map((attachment) => (
                  <li key={attachment.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-b-0">
                    <span className="font-medium text-slate-800">{attachment.fileName}</span>
                    <span className="text-xs text-slate-500">
                      {Math.max(Math.ceil(attachment.sizeBytes / 1024), 1)} KB · {attachment.ocrStatus ?? "No OCR"}
                    </span>
                    {canUpdate ? (
                      <button
                        type="button"
                        className="text-xs font-medium text-red-700 hover:underline"
                        disabled={removeAttachment.isPending && removeAttachment.variables === attachment.id}
                        onClick={() => removeAttachment.mutate(attachment.id)}
                      >
                        Remove
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {row.notes || row.description ? (
            <Panel title="Notes">
              <p className="whitespace-pre-wrap text-sm text-slate-700">{row.notes ?? row.description}</p>
            </Panel>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Details">
            <dl className="grid gap-3 text-sm">
              <Detail label="Expense number" value={expenseDocNumber(row)} />
              <Detail label="Employee" value={row.employee ? `${row.employee.firstName} ${row.employee.lastName}` : "—"} />
              <Detail label="Vendor" value={row.vendor?.displayName ?? row.vendor?.name ?? null} />
              <Detail label="Category" value={row.category?.name ?? row.category?.code ?? null} />
              <Detail label="Status" value={expenseStatusLabel(row.status)} />
              <Detail label="Payment status" value={expensePaymentStatusLabel(row.paymentStatus)} />
              <Detail label="Payment method" value={expensePaymentMethodLabel(row.paymentMethod)} />
              <Detail label="Payment reference" value={row.reconciliationReference} />
              <Detail label="Submitted" value={formatDate(row.expenseDate)} />
              <Detail label="Paid" value={formatDate(row.paymentDate ?? row.paidDate)} />
              <Detail label="Reconciled" value={formatDate(row.reconciledAt)} />
              <Detail label="Created" value={formatDate(row.createdAt)} />
            </dl>
          </Panel>
          {row.journalEntry ? (
            <Panel title="Journal entry">
              <p className="font-mono text-sm font-medium text-slate-900">
                {row.journalEntry.journalNumber ?? row.journalEntry.id.slice(0, 8)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{statusLabel(row.journalEntry.status)}</p>
              <p className="mt-2 text-sm tabular-nums text-slate-700">
                Debit {formatMoney(row.journalEntry.totalDebit, row.currencyCode)} · Credit{" "}
                {formatMoney(row.journalEntry.totalCredit, row.currencyCode)}
              </p>
            </Panel>
          ) : null}
        </div>
      </div>

      <Modal
        open={statusOpen}
        title="Change expense status"
        onClose={changeStatus.isPending ? () => undefined : () => setStatusOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={changeStatus.isPending} onClick={() => setStatusOpen(false)}>Cancel</Button>
            <Button disabled={changeStatus.isPending || !targetStatus} onClick={() => changeStatus.mutate()}>
              {changeStatus.isPending ? "Updating…" : "Update status"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-target-status">
            New status
            <select
              id="expense-target-status"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={targetStatus}
              onChange={(event) => setTargetStatus(event.target.value as ExpenseStatus | "")}
            >
              <option value="">Choose a status</option>
              {allowedStatuses.map((status) => (
                <option key={status} value={status}>{EXPENSE_STATUSES.includes(status) ? expenseStatusLabel(status) : statusLabel(status)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-status-reason">
            Reason (optional)
            <Input
              id="expense-status-reason"
              value={statusReason}
              placeholder="Add context for this status change"
              onChange={(event) => setStatusReason(event.target.value)}
            />
          </label>
        </div>
      </Modal>

      <Modal
        open={paymentOpen}
        title="Record expense payment"
        onClose={recordPayment.isPending ? () => undefined : () => setPaymentOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={recordPayment.isPending} onClick={() => setPaymentOpen(false)}>Cancel</Button>
            <Button disabled={recordPayment.isPending || !paymentAmount} onClick={() => recordPayment.mutate()}>
              {recordPayment.isPending ? "Recording…" : "Record payment"}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-payment-amount">
            Amount
            <Input
              id="expense-payment-amount"
              inputMode="decimal"
              value={paymentAmount}
              placeholder={balance.toFixed(4)}
              onChange={(event) => setPaymentAmount(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-payment-date">
            Payment date
            <Input id="expense-payment-date" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-payment-method">
            Method
            <select
              id="expense-payment-method"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as ExpensePaymentMethod | "")}
            >
              <option value="">Use existing method</option>
              {(["BANK_TRANSFER", "CASH", "CHECK", "CHEQUE", "MOBILE_WALLET", "ONLINE", "OTHER"] as ExpensePaymentMethod[]).map((method) => (
                <option key={method} value={method}>{expensePaymentMethodLabel(method)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-payment-reference">
            Reference
            <Input
              id="expense-payment-reference"
              value={paymentReference}
              placeholder="Bank or transaction reference"
              onChange={(event) => setPaymentReference(event.target.value)}
            />
          </label>
        </div>
      </Modal>

      <Modal
        open={reconcileOpen}
        title="Reconcile expense"
        onClose={reconcile.isPending ? () => undefined : () => setReconcileOpen(false)}
        footer={
          <>
            <Button variant="secondary" disabled={reconcile.isPending} onClick={() => setReconcileOpen(false)}>Cancel</Button>
            <Button disabled={reconcile.isPending || !reconcileReference} onClick={() => reconcile.mutate()}>
              {reconcile.isPending ? "Reconciling…" : "Reconcile"}
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="expense-reconcile-reference">
          Reconciliation reference
          <Input
            id="expense-reconcile-reference"
            value={reconcileReference}
            placeholder="Statement or clearing reference"
            onChange={(event) => setReconcileReference(event.target.value)}
          />
        </label>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete expense"
        description={`Delete ${expenseDocNumber(row)}? Only draft or submitted claims without payments can be deleted, and this expense can be restored later.`}
        confirmLabel="Delete expense"
        danger
        busy={remove.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => remove.mutate()}
      />
      <PrintPreviewModal isOpen={printOpen} onClose={() => setPrintOpen(false)} docProps={printProps} />
    </section>
  );
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
