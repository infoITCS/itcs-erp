import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { Detail, Panel, StatusPill, TotalsSummary, formatDate, formatMoney } from "../sales/shared.tsx";
import {
  applyCreditMemo,
  deleteCreditMemo,
  getCreditMemo,
  getCreditMemoFormOptions,
  postCreditMemo,
  voidCreditMemo,
} from "./api.ts";

export default function CreditMemoDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canUpdate = useHasPermission("credit-memos:update");
  const canPost = useHasPermission("credit-memos:post");
  const canDelete = useHasPermission("credit-memos:delete");

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyInvoiceId, setApplyInvoiceId] = useState("");
  const [applyAmount, setApplyAmount] = useState("");
  const [applyNotes, setApplyNotes] = useState("");
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const memoQuery = useQuery({
    queryKey: ["credit-memos", "detail", id],
    queryFn: () => getCreditMemo(id!),
    enabled: Boolean(id),
  });

  const optionsQuery = useQuery({
    queryKey: ["credit-memos", "form-options"],
    queryFn: getCreditMemoFormOptions,
    enabled: applyOpen,
  });

  const post = useMutation({
    mutationFn: () => postCreditMemo(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["credit-memos"] });
    },
  });

  const apply = useMutation({
    mutationFn: () =>
      applyCreditMemo(id!, {
        invoiceId: applyInvoiceId,
        amount: applyAmount,
        notes: applyNotes.trim() || undefined,
      }),
    onSuccess: async () => {
      setApplyOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["credit-memos"] });
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
    },
  });

  const voidMemo = useMutation({
    mutationFn: () => voidCreditMemo(id!),
    onSuccess: async () => {
      setConfirmVoid(false);
      await queryClient.invalidateQueries({ queryKey: ["credit-memos"] });
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteCreditMemo(id!),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["credit-memos"] });
      navigate("/credit-memos");
    },
  });

  if (memoQuery.isPending) {
    return <p className="text-sm text-slate-500">Loading credit memo…</p>;
  }
  if (memoQuery.isError || !memoQuery.data) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {memoQuery.isError ? getApiErrorMessage(memoQuery.error) : "Credit memo not found."}
      </div>
    );
  }

  const memo = memoQuery.data;
  const remainingCredit = Math.max(0, Number(memo.total) - Number(memo.appliedAmount));
  const openInvoices = (optionsQuery.data?.invoices ?? []).filter(
    (inv) => inv.customerId === memo.customerId && Number(inv.balance) > 0,
  );
  const actionError =
    (post.isError && getApiErrorMessage(post.error)) ||
    (voidMemo.isError && getApiErrorMessage(voidMemo.error)) ||
    (remove.isError && getApiErrorMessage(remove.error)) ||
    null;

  function openApplyModal() {
    setApplyInvoiceId(memo.invoiceId ?? "");
    setApplyAmount(remainingCredit.toFixed(2));
    setApplyNotes("");
    setApplyOpen(true);
  }

  function handleApplySubmit(event: FormEvent) {
    event.preventDefault();
    apply.mutate();
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs text-slate-500">{memo.creditMemoNumber}</p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-slate-950">{memo.customer?.displayName ?? "Customer"}</h1>
            <StatusPill status={memo.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50"
            to="/credit-memos"
          >
            Back
          </Link>
          {memo.status === "DRAFT" && canUpdate ? (
            <Button variant="secondary" onClick={() => navigate(`/credit-memos/${memo.id}/edit`)}>
              Edit
            </Button>
          ) : null}
          {memo.status === "DRAFT" && canPost ? (
            <Button onClick={() => post.mutate()} disabled={post.isPending}>
              {post.isPending ? "Posting…" : "Post Credit Memo"}
            </Button>
          ) : null}
          {memo.status === "POSTED" && remainingCredit > 0 && canUpdate ? (
            <Button onClick={openApplyModal}>Apply to Invoice</Button>
          ) : null}
          {memo.status === "POSTED" && Number(memo.appliedAmount) === 0 && canUpdate ? (
            <Button variant="secondary" onClick={() => setConfirmVoid(true)}>
              Void
            </Button>
          ) : null}
          {memo.status === "DRAFT" && canDelete ? (
            <Button
              variant="secondary"
              className="border-red-300 text-red-700 hover:bg-red-50"
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
          ) : null}
        </div>
      </header>

      {actionError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</div>
      ) : null}

      <Panel title="Summary">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Credit date" value={formatDate(memo.creditDate)} />
          <Detail label="Reason" value={memo.reason} />
          <Detail label="Linked invoice" value={memo.invoice?.invoiceNumber ?? "Unallocated"} />
          <Detail label="Remaining credit" value={formatMoney(remainingCredit.toFixed(4), memo.currencyCode)} />
          <Detail label="Applied amount" value={formatMoney(memo.appliedAmount, memo.currencyCode)} />
          <Detail label="Restock inventory" value={memo.restockInventory ? "Yes" : "No"} />
          <Detail label="Ledger journal" value={memo.journalEntry?.entryNumber ?? "Not posted"} />
          <Detail label="Notes" value={memo.notes} />
        </dl>
      </Panel>

      <Panel title="Credit line items">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Unit Price</th>
                <th className="py-2 px-3 text-right">Tax</th>
                <th className="py-2 pl-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {(memo.lines ?? []).map((line) => (
                <tr key={line.id} className="border-b border-slate-100">
                  <td className="py-2.5 pr-3">
                    <p className="font-medium text-slate-900">{line.productName}</p>
                    {line.description ? <p className="text-xs text-slate-500">{line.description}</p> : null}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{line.quantity}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatMoney(line.unitPrice, memo.currencyCode)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatMoney(line.lineTax, memo.currencyCode)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">
                    {formatMoney(line.lineTotal, memo.currencyCode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TotalsSummary
          totals={{
            subtotal: memo.subtotal,
            discountTotal: memo.discountTotal,
            taxTotal: memo.taxTotal,
            total: memo.total,
          }}
          currency={memo.currencyCode}
        />
      </Panel>

      {(memo.applications ?? []).length > 0 ? (
        <Panel title="Applied to invoices">
          <ul className="divide-y divide-slate-100 text-sm">
            {memo.applications!.map((app) => (
              <li key={app.id} className="flex items-center justify-between py-2.5">
                <div>
                  <Link className="font-mono font-semibold text-brand-800 hover:underline" to={`/invoices/${app.invoice.id}`}>
                    {app.invoice.invoiceNumber}
                  </Link>
                  <p className="text-xs text-slate-500">
                    Applied {formatDate(app.appliedDate)} {app.notes ? `· ${app.notes}` : ""}
                  </p>
                </div>
                <span className="font-semibold tabular-nums text-emerald-700">
                  {formatMoney(app.amount, memo.currencyCode)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Modal open={applyOpen} title="Apply credit to invoice" onClose={() => setApplyOpen(false)}>
        <form className="flex flex-col gap-4" onSubmit={handleApplySubmit}>
          {apply.isError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {getApiErrorMessage(apply.error)}
            </div>
          ) : null}
          <FormField htmlFor="apply-invoice" label="Open customer invoice" required>
            <select
              id="apply-invoice"
              required
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={applyInvoiceId}
              onChange={(e) => setApplyInvoiceId(e.target.value)}
            >
              <option value="">Select invoice…</option>
              {openInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} · Due {formatMoney(inv.balance, inv.currencyCode)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField htmlFor="apply-amount" label={`Amount (max ${formatMoney(remainingCredit.toFixed(2), memo.currencyCode)})`} required>
            <Input
              id="apply-amount"
              required
              inputMode="decimal"
              value={applyAmount}
              onChange={(e) => setApplyAmount(e.target.value)}
            />
          </FormField>
          <FormField htmlFor="apply-notes" label="Notes">
            <Input id="apply-notes" value={applyNotes} onChange={(e) => setApplyNotes(e.target.value)} placeholder="Optional memo" />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setApplyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={apply.isPending || !applyInvoiceId}>
              {apply.isPending ? "Applying…" : "Apply Credit"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmVoid}
        title="Void credit memo?"
        description="This creates a reversing journal entry in the general ledger."
        confirmLabel="Void Credit Memo"
        onConfirm={() => voidMemo.mutate()}
        onCancel={() => setConfirmVoid(false)}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete draft credit memo?"
        description="This soft-deletes the draft credit memo."
        confirmLabel="Delete"
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </section>
  );
}
