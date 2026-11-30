import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PrintPreviewModal } from "@/components/documents/PrintPreviewModal.tsx";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  VENDOR_QUOTE_PERMISSIONS,
  VENDOR_QUOTE_STATUS_TRANSITIONS,
  changeVendorQuoteStatus,
  convertVendorQuote,
  deleteVendorQuote,
  duplicateVendorQuote,
  getVendorQuote,
  restoreVendorQuote,
  type VendorQuoteManualStatus,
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
  docNumber,
  formatDate,
  formatMoney,
  formatQuantity,
  statusLabel,
} from "../purchasing/shared.tsx";

export default function VendorQuoteDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canUpdate = useHasPermission(VENDOR_QUOTE_PERMISSIONS.update);
  const canApprove = useHasPermission(VENDOR_QUOTE_PERMISSIONS.approve);
  const canCreate = useHasPermission(VENDOR_QUOTE_PERMISSIONS.create);
  const canDelete = useHasPermission(VENDOR_QUOTE_PERMISSIONS.delete);
  const canRestore = useHasPermission(VENDOR_QUOTE_PERMISSIONS.delete);

  const [statusOpen, setStatusOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<VendorQuoteManualStatus | "">("");
  const [actionError, setActionError] = useState<string | null>(null);

  const quote = useQuery({ queryKey: ["vendor-quotes", id], queryFn: () => getVendorQuote(id), enabled: Boolean(id) });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["vendor-quotes"] }),
      queryClient.invalidateQueries({ queryKey: ["purchasing"] }),
    ]);
  };

  const changeStatus = useMutation({
    mutationFn: () => changeVendorQuoteStatus(id, targetStatus as VendorQuoteManualStatus),
    onSuccess: async () => {
      setStatusOpen(false);
      setTargetStatus("");
      setActionError(null);
      await refresh();
    },
    onError: (error) => {
      setStatusOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const duplicate = useMutation({
    mutationFn: () => duplicateVendorQuote(id),
    onSuccess: async (created) => {
      setActionError(null);
      await refresh();
      navigate(`/vendor-quotes/${created.id}`);
    },
    onError: (error) => setActionError(getApiErrorMessage(error)),
  });

  const convert = useMutation({
    mutationFn: () => convertVendorQuote(id),
    onSuccess: async (result) => {
      setConvertOpen(false);
      setActionError(null);
      await refresh();
      navigate(`/purchasing/orders/${result.id}`);
    },
    onError: (error) => {
      setConvertOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteVendorQuote(id),
    onSuccess: async () => {
      setDeleteOpen(false);
      await navigate("/vendor-quotes");
    },
    onError: (error) => {
      setDeleteOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  const restore = useMutation({
    mutationFn: () => restoreVendorQuote(id),
    onSuccess: refresh,
    onError: (error) => setActionError(getApiErrorMessage(error)),
  });

  if (quote.isPending) {
    return <LoadingState label="Loading vendor quote…" />;
  }
  if (quote.isError || !quote.data) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorState
          message={quote.isError ? getApiErrorMessage(quote.error) : "Vendor quote not found"}
          onRetry={() => quote.refetch()}
          backTo="/vendor-quotes"
          backLabel="Back to vendor quotes"
        />
      </div>
    );
  }

  const row = quote.data;
  const lines = row.lines ?? [];
  const allowedStatuses = (VENDOR_QUOTE_STATUS_TRANSITIONS[row.status] ?? []).filter((status) =>
    ["SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"].includes(status),
  ) as VendorQuoteManualStatus[];
  const canEdit = canUpdate && row.status === "DRAFT" && !row.deletedAt;
  const canConvertNow = canApprove && !row.deletedAt && row.status === "ACCEPTED" && !row.convertedPurchaseOrderId;
  const printProps = buildPrintableProps({
    type: "VENDOR QUOTE",
    documentNumber: docNumber(row),
    date: formatDate(row.quoteDate),
    dueDate: formatDate(row.validUntil),
    paymentTerms: row.paymentTerm ? `${row.paymentTerm.name} (${row.paymentTerm.dueDays} days)` : "Due on receipt",
    partyName: row.vendor?.displayName ?? row.vendor?.name ?? "Vendor",
    partyAddress: row.vendor?.vendorNumber ?? undefined,
    taxId: undefined,
    lines: lines.map((line) => ({
      id: line.id,
      name: line.productName ?? line.description ?? "Item",
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxAmount: line.lineTax,
      lineTotal: line.lineTotal,
    })),
    subtotal: row.subtotal,
    taxAmount: row.taxTotal,
    total: row.total,
    notes: row.notes ?? row.terms ?? undefined,
    currencyCode: row.currencyCode,
  });

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="border-b border-slate-200 pb-5">
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-800">
          <Link className="hover:underline" to="/vendor-quotes">Supply chain / Vendor quotes</Link>
          <span className="text-slate-400">/</span>
          <span className="font-mono text-slate-500">{docNumber(row)}</span>
        </p>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold text-slate-950">{row.vendor?.displayName ?? row.vendor?.name ?? "Vendor quote"}</h1>
              <StatusPill status={row.status} deleted={Boolean(row.deletedAt)} />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Quoted {formatDate(row.quoteDate)} · Valid {formatDate(row.validUntil)} · {row.currencyCode}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {row.deletedAt ? (
              canRestore ? (
                <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={restore.isPending} onClick={() => restore.mutate()}>
                  {restore.isPending ? "Restoring…" : "Restore quote"}
                </Button>
              ) : null
            ) : (
              <>
                {canEdit ? (
                  <Link to={`/vendor-quotes/${id}/edit`}>
                    <Button variant="secondary">Edit</Button>
                  </Link>
                ) : null}
                {canApprove && allowedStatuses.length > 0 ? (
                  <Button variant="secondary" onClick={() => setStatusOpen(true)}>Change status</Button>
                ) : null}
                {canCreate && !row.deletedAt ? (
                  <Button variant="secondary" disabled={duplicate.isPending} onClick={() => duplicate.mutate()}>
                    {duplicate.isPending ? "Duplicating…" : "Duplicate"}
                  </Button>
                ) : null}
                {canConvertNow ? (
                  <Button className="bg-brand-800 hover:bg-brand-900" onClick={() => setConvertOpen(true)}>
                    Convert to purchase order
                  </Button>
                ) : null}
                <Button variant="secondary" onClick={() => setPrintOpen(true)}>Print preview</Button>
                {canDelete && row.status === "DRAFT" ? (
                  <Button variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => setDeleteOpen(true)}>Delete</Button>
                ) : null}
              </>
            )}
          </div>
        </div>
        {row.deletedAt ? (
          <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            This vendor quote was deleted on {formatDate(row.deletedAt)}.
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {actionError}
          </p>
        ) : null}
      </div>

      <MetricGrid>
        <MetricCard label="Total" value={formatMoney(row.total, row.currencyCode)} hint="Quoted value" />
        <MetricCard label="Subtotal" value={formatMoney(row.subtotal ?? "0", row.currencyCode)} hint="Before tax" />
        <MetricCard label="Tax" value={formatMoney(row.taxTotal ?? "0", row.currencyCode)} hint="Assessed tax" />
        <MetricCard label="Lines" value={String(lines.length)} hint="Items quoted" />
      </MetricGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="flex flex-col gap-4">
          <Panel title="Quote lines">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 pr-3 text-right">Qty</th>
                    <th className="py-2 pr-3 text-right">Unit price</th>
                    <th className="py-2 pr-3 text-right">Tax</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => (
                    <tr key={line.id ?? index} className="border-b border-slate-100">
                      <td className="py-2 pr-3">
                        <p className="font-medium text-slate-800">{line.productName}</p>
                        {line.description ? <p className="text-xs text-slate-500">{line.description}</p> : null}
                        <p className="font-mono text-[11px] text-slate-400">{line.productCode ?? "—"}</p>
                      </td>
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

          {row.notes || row.terms ? (
            <Panel title="Notes & terms">
              {row.notes ? <p className="whitespace-pre-wrap text-sm text-slate-700">{row.notes}</p> : null}
              {row.terms ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{row.terms}</p> : null}
            </Panel>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Details">
            <dl className="grid gap-3 text-sm">
              <Detail label="Quote number" value={docNumber(row)} />
              <Detail label="Vendor" value={row.vendor?.displayName ?? row.vendor?.name ?? null} />
              <Detail label="Status" value={statusLabel(row.status)} />
              <Detail label="Owner" value={row.owner ? `${row.owner.firstName} ${row.owner.lastName}` : null} />
              <Detail label="Currency" value={row.currencyCode} />
              <Detail label="Payment term" value={row.paymentTerm ? `${row.paymentTerm.name} (${row.paymentTerm.dueDays} days)` : null} />
              <Detail label="Vendor reference" value={row.vendorReference} />
              <Detail label="Sent" value={formatDate(row.sentAt)} />
              <Detail label="Accepted" value={formatDate(row.acceptedAt)} />
              <Detail label="Rejected" value={formatDate(row.rejectedAt)} />
              <Detail label="Created" value={formatDate(row.createdAt)} />
            </dl>
          </Panel>
          {row.convertedPurchaseOrder ? (
            <Panel title="Converted purchase order">
              <Link
                className="text-sm font-medium text-brand-800 hover:underline"
                to={`/purchasing/orders/${row.convertedPurchaseOrder.id}`}
              >
                {docNumber(row.convertedPurchaseOrder)}
              </Link>
              <p className="mt-1 text-xs text-slate-500">{statusLabel(row.convertedPurchaseOrder.status)}</p>
            </Panel>
          ) : null}
          {row.sourceQuote ? (
            <Panel title="Source quote">
              <Link className="text-sm font-medium text-brand-800 hover:underline" to={`/vendor-quotes/${row.sourceQuote.id}`}>
                {docNumber(row.sourceQuote)}
              </Link>
            </Panel>
          ) : null}
        </div>
      </div>

      <Modal
        open={statusOpen}
        title="Change vendor quote status"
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
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700" htmlFor="vendor-quote-status">
          New status
          <select
            id="vendor-quote-status"
            className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={targetStatus}
            onChange={(event) => setTargetStatus(event.target.value as VendorQuoteManualStatus | "")}
          >
            <option value="">Choose a status</option>
            {allowedStatuses.map((status) => (
              <option key={status} value={status}>{statusLabel(status)}</option>
            ))}
          </select>
        </label>
      </Modal>

      <ConfirmDialog
        open={convertOpen}
        title="Convert vendor quote to purchase order"
        description={`Create a purchase order from ${docNumber(row)}? The quote will be marked converted.`}
        confirmLabel="Convert"
        busy={convert.isPending}
        onCancel={() => setConvertOpen(false)}
        onConfirm={() => convert.mutate()}
      />
      <ConfirmDialog
        open={deleteOpen}
        title="Delete vendor quote"
        description={`Delete ${docNumber(row)}? Only drafts can be deleted, and this quote can be restored later.`}
        confirmLabel="Delete quote"
        danger
        busy={remove.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => remove.mutate()}
      />
      <PrintPreviewModal isOpen={printOpen} onClose={() => setPrintOpen(false)} docProps={printProps} />
    </section>
  );
}
