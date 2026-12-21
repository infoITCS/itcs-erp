import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod } from "../payments/api.ts";
import {
  LinesEditor,
  Panel,
  TotalsSummary,
  computeDocumentTotals,
  emptyLine,
  type DocumentLineInput,
} from "../sales/shared.tsx";
import {
  createSalesReceipt,
  getSalesReceipt,
  getSalesReceiptFormOptions,
  updateSalesReceipt,
} from "./api.ts";

export default function SalesReceiptFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const options = useQuery({
    queryKey: ["sales-receipts", "form-options"],
    queryFn: getSalesReceiptFormOptions,
  });
  const existing = useQuery({
    queryKey: ["sales-receipts", "detail", id],
    queryFn: () => getSalesReceipt(id!),
    enabled: isEdit,
  });

  const [customerId, setCustomerId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [bankAccountId, setBankAccountId] = useState("");
  const [receiptDate, setReceiptDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DocumentLineInput[]>([emptyLine()]);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!isEdit || !existing.data || initialized) return;
    const rec = existing.data;
    setCustomerId(rec.customerId);
    setProjectId(rec.projectId ?? "");
    setBankAccountId(rec.bankAccountId ?? "");
    setReceiptDate(rec.receiptDate.slice(0, 10));
    setMethod(rec.method);
    setCurrencyCode(rec.currencyCode);
    setReference(rec.reference ?? "");
    setNotes(rec.notes ?? "");
    if (rec.lines && rec.lines.length > 0) {
      setLines(
        rec.lines.map((line) => ({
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
  const pricesIncludeTax = selectedCustomer?.pricesIncludeTax ?? false;
  const totals = computeDocumentTotals(lines, pricesIncludeTax);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        customerId,
        projectId: projectId || undefined,
        bankAccountId: bankAccountId || undefined,
        receiptDate,
        method,
        currencyCode,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        lines,
      };
      return isEdit && id ? updateSalesReceipt(id, payload) : createSalesReceipt(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ["sales-receipts"] });
      navigate(`/sales-receipts/${saved.id}`);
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
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">Sales / Sales Receipts</p>
          <h1 className="text-2xl font-semibold text-slate-950">
            {isEdit ? `Edit ${existing.data?.receiptNumber ?? "Sales Receipt"}` : "New Sales Receipt"}
          </h1>
        </div>
        <Link className="text-sm font-medium text-slate-600 hover:text-slate-900" to="/sales-receipts">
          Back to receipts
        </Link>
      </header>

      {save.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {getApiErrorMessage(save.error)}
        </div>
      ) : null}

      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <Panel title="Receipt details">
          <div className="grid gap-4 md:grid-cols-3">
            <FormField htmlFor="sr-customer" label="Customer" required>
              <select
                id="sr-customer"
                required
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={customerId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCustomerId(nextId);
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

            <FormField htmlFor="sr-date" label="Receipt date" required>
              <Input id="sr-date" type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} required />
            </FormField>

            <FormField htmlFor="sr-method" label="Payment method" required>
              <select
                id="sr-method"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHODS.map((item) => (
                  <option key={item} value={item}>
                    {PAYMENT_METHOD_LABELS[item]}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="sr-bank" label="Deposit to bank account">
              <select
                id="sr-bank"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={bankAccountId}
                onChange={(e) => setBankAccountId(e.target.value)}
              >
                <option value="">Default Cash / Undeposited</option>
                {options.data?.bankAccounts.map((bank) => (
                  <option key={bank.id} value={bank.id}>
                    {bank.name} · {bank.bankName} ({bank.currencyCode})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="sr-project" label="Project (optional)">
              <select
                id="sr-project"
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

            <FormField htmlFor="sr-currency" label="Currency">
              <select
                id="sr-currency"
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

            <FormField htmlFor="sr-ref" label="Reference">
              <Input
                id="sr-ref"
                placeholder="POS ref, cheque #, transfer ID…"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </FormField>

            <div className="md:col-span-2">
              <FormField htmlFor="sr-notes" label="Notes">
                <Input
                  id="sr-notes"
                  placeholder="Optional receipt notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </FormField>
            </div>
          </div>
        </Panel>

        <Panel title="Line items">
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
          <Button type="button" variant="secondary" onClick={() => navigate("/sales-receipts")}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending || !customerId}>
            {save.isPending ? "Saving…" : isEdit ? "Update Sales Receipt" : "Create Draft Receipt"}
          </Button>
        </div>
      </form>
    </section>
  );
}
