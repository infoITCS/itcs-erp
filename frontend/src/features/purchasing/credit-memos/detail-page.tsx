import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { Detail, Panel, StatusPill, TotalsSummary, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  applyVendorCreditMemo,
  deleteVendorCreditMemo,
  getVendorCreditMemo,
  getVendorCreditMemoFormOptions,
  postVendorCreditMemo,
  voidVendorCreditMemo,
} from "./api.ts";

export default function VendorCreditMemoDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canUpdate = useHasPermission("vendor-credit-memos:update");
  const canPost = useHasPermission("vendor-credit-memos:post");
  const canDelete = useHasPermission("vendor-credit-memos:delete");

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyBillId, setApplyBillId] = useState("");
  const [applyAmount, setApplyAmount] = useState("");
  const [applyNotes, setApplyNotes] = useState("");
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const memoQuery = useQuery({
    queryKey: ["vendor-credit-memos", "detail", id],
    queryFn: () => getVendorCreditMemo(id!),
    enabled: Boolean(id),
  });

  const optionsQuery = useQuery({
    queryKey: ["vendor-credit-memos", "form-options"],
    queryFn: getVendorCreditMemoFormOptions,
    enabled: applyOpen,
  });

  const post = useMutation({
    mutationFn: () => postVendorCreditMemo(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["vendor-credit-memos"] });
    },
  });

  const apply = useMutation({
    mutationFn: () =>
      applyVendorCreditMemo(id!, {
        vendorBillId: applyBillId,
        amount: applyAmount,
        notes: applyNotes.trim() || undefined,
      }),
    onSuccess: async () => {
      setApplyOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["vendor-credit-memos"] });
      await queryClient.invalidateQueries({ queryKey: ["purchasing"] });
    },
  });

  const voidMemo = useMutation({
    mutationFn: () => voidVendorCreditMemo(id!),
    onSuccess: async () => {
      setConfirmVoid(false);
      await queryClient.invalidateQueries({ queryKey: ["vendor-credit-memos"] });
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteVendorCreditMemo(id!),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["vendor-credit-memos"] });
      navigate("/purchasing/credit-memos");
    },
  });

  if (memoQuery.isPending) {
    return <p className="text-sm text-slate-500">Loading vendor credit memo…</p>;
  }
  if (memoQuery.isError || !memoQuery.data) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {memoQuery.isError ? getApiErrorMessage(memoQuery.error) : "Vendor credit memo not found."}
      </div>
    );
  }

  const memo = memoQuery.data;
  const vendorName = memo.vendor?.displayName ?? memo.vendor?.name ?? "Vendor";
  const remainingCredit = Math.max(0, Number(memo.total) - Number(memo.appliedAmount));
  const openBills = (optionsQuery.data?.bills ?? []).filter(
    (bill) => bill.vendorId === memo.vendorId && Number(bill.balance) > 0,
  );
  const actionError =
    (post.isError && getApiErrorMessage(post.error)) ||
    (voidMemo.isError && getApiErrorMessage(voidMemo.error)) ||
    (remove.isError && getApiErrorMessage(remove.error)) ||
    null;

  function openApplyModal() {
    setApplyBillId(memo.vendorBillId ?? "");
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
            <h1 className="text-2xl font-semibold text-slate-950">{vendorName}</h1>
            <StatusPill status={memo.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50"
            to="/purchasing/credit-memos"
          >
            Back
          </Link>
          {memo.status === "DRAFT" && canUpdate ? (
            <Button variant="secondary" onClick={() => navigate(`/purchasing/credit-memos/${memo.id}/edit`)}>
              Edit
            </Button>
          ) : null}
          {memo.status === "DRAFT" && canPost ? (
            <Button onClick={() => post.mutate()} disabled={post.isPending}>
              {post.isPending ? "Posting…" : "Post Credit Memo"}
            </Button>
          ) : null}
          {memo.status === "POSTED" && remainingCredit > 0 && canUpdate ? (
            <Button onClick={openApplyModal}>Apply to Vendor Bill</Button>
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
          <Detail label="Linked vendor bill" value={memo.vendorBill?.billNumber ?? "Unallocated"} />
          <Detail label="Remaining credit" value={formatMoney(remainingCredit.toFixed(4), memo.currencyCode)} />
          <Detail label="Applied amount" value={formatMoney(memo.appliedAmount, memo.currencyCode)} />
          <Detail label="Return inventory" value={memo.returnInventory ? "Yes" : "No"} />
          <Detail label="Ledger journal" value={memo.journalEntry?.entryNumber ?? "Not posted"} />
          <Detail label="Vendor reference" value={memo.vendorReference} />
        </dl>
      </Panel>

      <Panel title="Credit line items">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Unit Cost</th>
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
        <Panel title="Applied to vendor bills">
          <ul className="divide-y divide-slate-100 text-sm">
            {memo.applications!.map((app) => (
              <li key={app.id} className="flex items-center justify-between py-2.5">
                <div>
                  <Link
                    className="font-mono font-semibold text-brand-800 hover:underline"
                    to={`/purchasing/bills/${app.vendorBill.id}`}
                  >
                    {app.vendorBill.billNumber}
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

      <Modal open={applyOpen} title="Apply credit to vendor bill" onClose={() => setApplyOpen(false)}>
        <form className="flex flex-col gap-4" onSubmit={handleApplySubmit}>
          {apply.isError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {getApiErrorMessage(apply.error)}
            </div>
          ) : null}
          <FormField htmlFor="apply-bill" label="Open vendor bill" required>
            <select
              id="apply-bill"
              required
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={applyBillId}
              onChange={(e) => setApplyBillId(e.target.value)}
            >
              <option value="">Select vendor bill…</option>
              {openBills.map((bill) => (
                <option key={bill.id} value={bill.id}>
                  {bill.billNumber} · Due {formatMoney(bill.balance, bill.currencyCode)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            htmlFor="apply-bill-amount"
            label={`Amount (max ${formatMoney(remainingCredit.toFixed(2), memo.currencyCode)})`}
            required
          >
            <Input
              id="apply-bill-amount"
              required
              inputMode="decimal"
              value={applyAmount}
              onChange={(e) => setApplyAmount(e.target.value)}
            />
          </FormField>
          <FormField htmlFor="apply-bill-notes" label="Notes">
            <Input
              id="apply-bill-notes"
              value={applyNotes}
              onChange={(e) => setApplyNotes(e.target.value)}
              placeholder="Optional memo"
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setApplyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={apply.isPending || !applyBillId}>
              {apply.isPending ? "Applying…" : "Apply Credit"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmVoid}
        title="Void vendor credit memo?"
        description="This creates a reversing journal entry in the general ledger."
        confirmLabel="Void Credit Memo"
        onConfirm={() => voidMemo.mutate()}
        onCancel={() => setConfirmVoid(false)}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete draft vendor credit memo?"
        description="This soft-deletes the draft vendor credit memo."
        confirmLabel="Delete"
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </section>
  );
}
