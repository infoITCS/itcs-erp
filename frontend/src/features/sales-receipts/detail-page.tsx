import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { PAYMENT_METHOD_LABELS } from "../payments/api.ts";
import { Detail, Panel, StatusPill, TotalsSummary, formatDate, formatMoney } from "../sales/shared.tsx";
import {
  deleteSalesReceipt,
  getSalesReceipt,
  postSalesReceipt,
  voidSalesReceipt,
} from "./api.ts";

export default function SalesReceiptDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canUpdate = useHasPermission("sales-receipts:update");
  const canPost = useHasPermission("sales-receipts:post");
  const canDelete = useHasPermission("sales-receipts:delete");
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const receipt = useQuery({
    queryKey: ["sales-receipts", "detail", id],
    queryFn: () => getSalesReceipt(id!),
    enabled: Boolean(id),
  });

  const post = useMutation({
    mutationFn: () => postSalesReceipt(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-receipts"] });
    },
  });

  const voidRec = useMutation({
    mutationFn: () => voidSalesReceipt(id!),
    onSuccess: async () => {
      setConfirmVoid(false);
      await queryClient.invalidateQueries({ queryKey: ["sales-receipts"] });
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteSalesReceipt(id!),
    onSuccess: async () => {
      setConfirmDelete(false);
      await queryClient.invalidateQueries({ queryKey: ["sales-receipts"] });
      navigate("/sales-receipts");
    },
  });

  if (receipt.isPending) {
    return <p className="text-sm text-slate-500">Loading sales receipt…</p>;
  }
  if (receipt.isError || !receipt.data) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {receipt.isError ? getApiErrorMessage(receipt.error) : "Sales receipt not found."}
      </div>
    );
  }

  const rec = receipt.data;
  const actionError =
    (post.isError && getApiErrorMessage(post.error)) ||
    (voidRec.isError && getApiErrorMessage(voidRec.error)) ||
    (remove.isError && getApiErrorMessage(remove.error)) ||
    null;

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs text-slate-500">{rec.receiptNumber}</p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-slate-950">{rec.customer?.displayName ?? "Customer"}</h1>
            <StatusPill status={rec.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3 text-sm text-slate-700 hover:bg-slate-50"
            to="/sales-receipts"
          >
            Back
          </Link>
          {rec.status === "DRAFT" && canUpdate ? (
            <Button variant="secondary" onClick={() => navigate(`/sales-receipts/${rec.id}/edit`)}>
              Edit
            </Button>
          ) : null}
          {rec.status === "DRAFT" && canPost ? (
            <Button onClick={() => post.mutate()} disabled={post.isPending}>
              {post.isPending ? "Posting…" : "Post Receipt"}
            </Button>
          ) : null}
          {rec.status === "POSTED" && canUpdate ? (
            <Button variant="secondary" onClick={() => setConfirmVoid(true)}>
              Void
            </Button>
          ) : null}
          {rec.status === "DRAFT" && canDelete ? (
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
          <Detail label="Receipt date" value={formatDate(rec.receiptDate)} />
          <Detail label="Payment method" value={PAYMENT_METHOD_LABELS[rec.method]} />
          <Detail
            label="Bank account"
            value={rec.bankAccount ? `${rec.bankAccount.name} (${rec.bankAccount.bankName})` : "Cash / Undeposited"}
          />
          <Detail label="Reference" value={rec.reference} />
          <Detail label="Currency" value={rec.currencyCode} />
          <Detail label="Ledger journal" value={rec.journalEntry?.entryNumber ?? "Not posted"} />
          <Detail label="Posted at" value={rec.postedAt ? formatDate(rec.postedAt) : "—"} />
          <Detail label="Notes" value={rec.notes} />
        </dl>
      </Panel>

      <Panel title="Line items">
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
              {(rec.lines ?? []).map((line) => (
                <tr key={line.id} className="border-b border-slate-100">
                  <td className="py-2.5 pr-3">
                    <p className="font-medium text-slate-900">{line.productName}</p>
                    {line.description ? <p className="text-xs text-slate-500">{line.description}</p> : null}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{line.quantity}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(line.unitPrice, rec.currencyCode)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatMoney(line.lineTax, rec.currencyCode)}</td>
                  <td className="py-2.5 pl-3 text-right font-semibold tabular-nums">
                    {formatMoney(line.lineTotal, rec.currencyCode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TotalsSummary
          totals={{
            subtotal: rec.subtotal,
            discountTotal: rec.discountTotal,
            taxTotal: rec.taxTotal,
            total: rec.total,
          }}
          currency={rec.currencyCode}
        />
      </Panel>

      <ConfirmDialog
        open={confirmVoid}
        title="Void sales receipt?"
        description="This creates a reversing journal entry and bank transaction in the general ledger."
        confirmLabel="Void Receipt"
        onConfirm={() => voidRec.mutate()}
        onCancel={() => setConfirmVoid(false)}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete draft sales receipt?"
        description="This soft-deletes the draft receipt."
        confirmLabel="Delete"
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </section>
  );
}
