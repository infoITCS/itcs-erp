import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  LinesEditor,
  Panel,
  TotalsSummary,
  computeDocumentTotals,
  emptyLine,
  type DocumentLineInput,
} from "../sales/shared.tsx";
import {
  createCreditMemo,
  getCreditMemo,
  getCreditMemoFormOptions,
  updateCreditMemo,
} from "./api.ts";

export default function CreditMemoFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const options = useQuery({
    queryKey: ["credit-memos", "form-options"],
    queryFn: getCreditMemoFormOptions,
  });
  const existing = useQuery({
    queryKey: ["credit-memos", "detail", id],
    queryFn: () => getCreditMemo(id!),
    enabled: isEdit,
  });

  const [customerId, setCustomerId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [creditDate, setCreditDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [restockInventory, setRestockInventory] = useState(false);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DocumentLineInput[]>([emptyLine()]);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!isEdit || !existing.data || initialized) return;
    const memo = existing.data;
    setCustomerId(memo.customerId);
    setInvoiceId(memo.invoiceId ?? "");
    setProjectId(memo.projectId ?? "");
    setCreditDate(memo.creditDate.slice(0, 10));
    setCurrencyCode(memo.currencyCode);
    setReason(memo.reason ?? "");
    setReference(memo.reference ?? "");
    setRestockInventory(memo.restockInventory);
    setNotes(memo.notes ?? "");
    if (memo.lines && memo.lines.length > 0) {
      setLines(
        memo.lines.map((line) => ({
          productId: line.productId ?? undefined,
          productCode: line.productCode ?? undefined,
          productName: line.productName,
          description: line.description ?? undefined,
          unitOfMeasure: line.unitOfMeasure ?? undefined,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountPercent: line.discountPercent,
          taxCodeId: line.taxCodeId ?? undefined,
          taxRate: line.taxRate,
        })),
      );
    }
    setInitialized(true);
  }, [isEdit, existing.data, initialized]);

  const selectedCustomer = options.data?.customers.find((c) => c.id === customerId);
  const customerInvoices = (options.data?.invoices ?? []).filter((inv) => !customerId || inv.customerId === customerId);
  const pricesIncludeTax = selectedCustomer?.pricesIncludeTax ?? false;
  const totals = computeDocumentTotals(lines, pricesIncludeTax);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        customerId,
        invoiceId: invoiceId || undefined,
        projectId: projectId || undefined,
        creditDate,
        currencyCode,
        reason: reason.trim() || undefined,
        reference: reference.trim() || undefined,
        restockInventory,
        notes: notes.trim() || undefined,
        lines,
      };
      return isEdit && id ? updateCreditMemo(id, payload) : createCreditMemo(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ["credit-memos"] });
      navigate(`/credit-memos/${saved.id}`);
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">Sales / Credit Memos</p>
          <h1 className="text-2xl font-semibold text-slate-950">
            {isEdit ? `Edit ${existing.data?.creditMemoNumber ?? "Credit Memo"}` : "New Credit Memo"}
          </h1>
        </div>
        <Link className="text-sm font-medium text-slate-600 hover:text-slate-900" to="/credit-memos">
          Back to credit memos
        </Link>
      </header>

      {save.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {getApiErrorMessage(save.error)}
        </div>
      ) : null}

      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <Panel title="Credit memo details">
          <div className="grid gap-4 md:grid-cols-3">
            <FormField htmlFor="cm-customer" label="Customer" required>
              <select
                id="cm-customer"
                required
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={customerId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCustomerId(nextId);
                  setInvoiceId("");
                  const found = options.data?.customers.find((c) => c.id === nextId);
                  if (found?.currencyCode) setCurrencyCode(found.currencyCode);
                }}
              >
                <option value="">Select customer…</option>
                {options.data?.customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.customerNumber} · {customer.displayName}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="cm-date" label="Credit date" required>
              <Input id="cm-date" type="date" value={creditDate} onChange={(e) => setCreditDate(e.target.value)} required />
            </FormField>

            <FormField htmlFor="cm-invoice" label="Linked invoice (optional)">
              <select
                id="cm-invoice"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
              >
                <option value="">None (unallocated customer credit)</option>
                {customerInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} · Balance {inv.balance} {inv.currencyCode}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="cm-reason" label="Reason">
              <Input
                id="cm-reason"
                placeholder="Returned goods, pricing adjustment…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>

            <FormField htmlFor="cm-project" label="Project (optional)">
              <select
                id="cm-project"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">No project</option>
                {options.data?.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.projectNumber} · {project.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="cm-currency" label="Currency">
              <select
                id="cm-currency"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
              >
                {options.data?.currencies.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} · {cur.name ?? cur.code}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="cm-ref" label="Reference">
              <Input id="cm-ref" placeholder="RMA #, ticket ref…" value={reference} onChange={(e) => setReference(e.target.value)} />
            </FormField>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={restockInventory}
                  onChange={(e) => setRestockInventory(e.target.checked)}
                />
                Restock tracked inventory on post
              </label>
            </div>

            <FormField htmlFor="cm-notes" label="Notes">
              <Input id="cm-notes" placeholder="Optional internal notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
        </Panel>

        <Panel title="Credit line items">
          <LinesEditor
            lines={lines}
            onChange={setLines}
            products={options.data?.products ?? []}
            taxCodes={options.data?.taxCodes ?? []}
            currency={currencyCode}
            pricesIncludeTax={pricesIncludeTax}
          />
          <TotalsSummary totals={totals} currency={currencyCode} />
        </Panel>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={() => navigate("/credit-memos")}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending || !customerId}>
            {save.isPending ? "Saving…" : isEdit ? "Update Credit Memo" : "Create Draft Credit Memo"}
          </Button>
        </div>
      </form>
    </section>
  );
}
