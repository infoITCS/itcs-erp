import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createQuote,
  getQuote,
  getQuoteFormOptions,
  updateQuote,
  type QuoteCreateWrite,
} from "./api.ts";
import {
  LinesEditor,
  computeDocumentTotals,
  emptyLine,
  formatMoney,
  type DocumentLineInput,
} from "../sales/shared.tsx";

export default function QuoteFormPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const requestedCustomerId = searchParams.get("customerId") ?? "";
  const existing = useQuery({ queryKey: ["quotes", id], queryFn: () => getQuote(id as string), enabled: isEdit });
  const formOptions = useQuery({ queryKey: ["quotes", "form-options"], queryFn: getQuoteFormOptions });

  const [customerId, setCustomerId] = useState(requestedCustomerId);
  const [ownerUserId, setOwnerUserId] = useState("");
  const [issueDate, setIssueDate] = useState(today());
  const [validUntil, setValidUntil] = useState("");
  const [customerReference, setCustomerReference] = useState("");
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [paymentTermId, setPaymentTermId] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [taxInclusivity, setTaxInclusivity] = useState("INCLUSIVE_OF_ALL_TAXES");
  const [whtRateSection, setWhtRateSection] = useState("4_PCT_SEC_153_1_B");
  const [forexSettlement, setForexSettlement] = useState("FOREX_PK_NBP_TT_SELLING");
  const [paymentTermsType, setPaymentTermsType] = useState("ADVANCE_100_WITH_PO");
  const [paymentTermsDays, setPaymentTermsDays] = useState("30");
  const [assignedUserIds, setAssignedUserIds] = useState<string[]>([]);
  const [lines, setLines] = useState<DocumentLineInput[]>([emptyLine()]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ customerId?: string; lines?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isEdit || !requestedCustomerId) {
      return;
    }
    const customer = formOptions.data?.customers.find((item) => item.id === requestedCustomerId);
    if (customer) {
      setCustomerId(customer.id);
      setCurrencyCode((current) => (current === "PKR" ? customer.currencyCode : current));
      if (customer.paymentTermId) {
        setPaymentTermId((current) => current || customer.paymentTermId || "");
      }
    } else if (!customerId) {
      setCustomerId(requestedCustomerId);
    }
  }, [customerId, formOptions.data, isEdit, requestedCustomerId]);

  useEffect(() => {
    if (!existing.data) {
      return;
    }
    const quote = existing.data;
    setCustomerId(quote.customerId);
    setOwnerUserId(quote.ownerUserId);
    setIssueDate(quote.issueDate.slice(0, 10));
    setValidUntil(quote.validUntil ? quote.validUntil.slice(0, 10) : "");
    setCustomerReference(quote.customerReference ?? "");
    setCurrencyCode(quote.currencyCode);
    setPaymentTermId(quote.paymentTermId ?? "");
    setNotes(quote.notes ?? "");
    setTerms(quote.terms ?? "");
    if (quote.termsConditions) {
      setTaxInclusivity(quote.termsConditions.taxInclusivity || "INCLUSIVE_OF_ALL_TAXES");
      setWhtRateSection(quote.termsConditions.whtRateSection || "4_PCT_SEC_153_1_B");
      setForexSettlement(quote.termsConditions.forexSettlement || "FOREX_PK_NBP_TT_SELLING");
      setPaymentTermsType(quote.termsConditions.paymentTermsType || "ADVANCE_100_WITH_PO");
      setPaymentTermsDays(quote.termsConditions.paymentTermsDays != null ? String(quote.termsConditions.paymentTermsDays) : "30");
    }
    setAssignedUserIds(quote.assignedUserIds ?? []);
    setLines(
      (quote.lines ?? []).map((line) => ({
        productId: line.productId ?? undefined,
        productCode: line.productCode ?? undefined,
        productName: line.productName,
        description: line.description ?? undefined,
        unitOfMeasure: line.unitOfMeasure ?? undefined,
        quantity: Number(line.quantity).toFixed(4),
        unitPrice: Number(line.unitPrice).toFixed(4),
        discountPercent: Number(line.discountPercent).toFixed(4),
        taxCodeId: line.taxCodeId ?? undefined,
        taxRate: Number(line.taxRate).toFixed(4),
      })),
    );
  }, [existing.data]);

  const selectedCustomer = formOptions.data?.customers.find((item) => item.id === customerId);
  const customerOnHold = Boolean(selectedCustomer?.creditHold);
  const pricesIncludeTax = Boolean(selectedCustomer?.pricesIncludeTax);
  const totals = computeDocumentTotals(lines, pricesIncludeTax);

  function selectCustomer(value: string) {
    setCustomerId(value);
    setFieldErrors((current) => ({ ...current, customerId: undefined }));
    const customer = formOptions.data?.customers.find((item) => item.id === value);
    if (customer) {
      setCurrencyCode(customer.currencyCode);
      setPaymentTermId(customer.paymentTermId ?? "");
    }
  }

  async function submit() {
    setError(null);
    setFieldErrors({});
    if (!customerId) {
      setFieldErrors({ customerId: "Choose a customer." });
      return;
    }
    if (lines.length === 0) {
      setFieldErrors({ lines: "Add at least one line." });
      return;
    }
    const invalid = lines.findIndex((line) => !line.productId && !line.productName);
    if (invalid >= 0) {
      setFieldErrors({ lines: `Line ${invalid + 1}: choose a product.` });
      return;
    }
    const body: QuoteCreateWrite = {
      customerId,
      ownerUserId: ownerUserId || undefined,
      issueDate: issueDate || undefined,
      validUntil: validUntil || undefined,
      customerReference: customerReference || undefined,
      currencyCode: currencyCode || undefined,
      paymentTermId: paymentTermId || undefined,
      notes: notes || undefined,
      terms: terms || undefined,
      termsConditions: {
        taxInclusivity,
        whtRateSection,
        forexSettlement,
        paymentTermsType,
        paymentTermsDays: paymentTermsType === "NET_DAYS" ? Number(paymentTermsDays || 30) : null,
      },
      assignedUserIds,
      lines: lines.map((line) => ({
        productId: line.productId,
        productCode: line.productCode,
        productName: line.productName,
        description: line.description,
        unitOfMeasure: line.unitOfMeasure,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountPercent: line.discountPercent || "0",
        taxCodeId: line.taxCodeId,
        taxRate: line.taxRate || "0",
      })),
    };
    setBusy(true);
    try {
      if (id) {
        await updateQuote(id, body);
        navigate(`/quotes/${id}`);
        return;
      }
      const created = await createQuote(body);
      navigate(`/quotes/${created.id}`);
    } catch (submitError) {
      setError(getApiErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <div className="border-b border-slate-200 pb-4">
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-800">
          <span className="h-2 w-2 rounded-full bg-brand-600" />
          Sales / Quotations
        </p>
        <h1 className="text-3xl font-semibold text-slate-950">{isEdit ? "Edit quote" : "New quote"}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Totals are calculated on the server. The quote number is assigned automatically.
        </p>
      </div>

      {existing.isError ? <p className="text-sm text-red-700">{getApiErrorMessage(existing.error)}</p> : null}
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {customerOnHold ? (
        <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span className="font-semibold">Credit hold:</span>{" "}
          {selectedCustomer?.displayName} is on credit hold. You can save this quote, but converting it to a sales order is blocked until the account is reviewed.{" "}
          <Link className="font-medium underline" to={`/customers/${customerId}`}>View customer</Link>
        </p>
      ) : null}

      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
        <fieldset className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <legend className="mb-1 text-sm font-semibold text-slate-900">Quote details</legend>
          <FormField label="Customer" htmlFor="customerId" error={fieldErrors.customerId} required>
            <select
              id="customerId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={customerId}
              disabled={isEdit}
              onChange={(event) => selectCustomer(event.target.value)}
            >
              <option value="">Choose a customer</option>
              {(formOptions.data?.customers ?? []).map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.customerNumber} · {customer.displayName}{customer.creditHold ? " (credit hold)" : ""}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Owner" htmlFor="ownerUserId">
            <select
              id="ownerUserId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={ownerUserId}
              onChange={(event) => setOwnerUserId(event.target.value)}
            >
              <option value="">Me (default)</option>
              {(formOptions.data?.owners ?? []).map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.firstName} {owner.lastName}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Currency" htmlFor="currencyCode">
            <select
              id="currencyCode"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={currencyCode}
              onChange={(event) => setCurrencyCode(event.target.value)}
            >
              {(formOptions.data?.currencies ?? []).map((currency) => (
                <option key={currency.code} value={currency.code}>
                  {currency.code}
                  {currency.name ? ` · ${currency.name}` : ""}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Issue date" htmlFor="issueDate">
            <Input id="issueDate" type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
          </FormField>
          <FormField label="Valid until" htmlFor="validUntil">
            <Input id="validUntil" type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
          </FormField>
          <FormField label="Payment term" htmlFor="paymentTermId">
            <select
              id="paymentTermId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={paymentTermId}
              onChange={(event) => setPaymentTermId(event.target.value)}
            >
              <option value="">None</option>
              {(formOptions.data?.paymentTerms ?? []).map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name} ({term.dueDays} days)
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Customer reference" htmlFor="customerReference">
            <Input
              id="customerReference"
              value={customerReference}
              onChange={(event) => setCustomerReference(event.target.value)}
            />
          </FormField>
        </fieldset>

        <div className="border-t border-slate-100 pt-4">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">
            Lines
            {pricesIncludeTax ? <span className="ml-2 text-xs font-medium text-amber-700">Tax-inclusive prices — VAT is extracted, not added</span> : null}
          </h2>
          <LinesEditor
            lines={lines}
            onChange={(updated) => {
              setLines(updated);
              setFieldErrors((current) => ({ ...current, lines: undefined }));
            }}
            products={formOptions.data?.products ?? []}
            taxCodes={formOptions.data?.taxCodes ?? []}
            currency={currencyCode}
            disabled={busy}
            invalidLines={lines.flatMap((line, index) => (!line.productId && !line.productName ? [index] : []))}
            pricesIncludeTax={pricesIncludeTax}
          />
          {fieldErrors.lines ? (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {fieldErrors.lines}
            </p>
          ) : null}
          <dl className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-y-1 text-sm">
            <dt className="text-slate-500">Subtotal</dt>
            <dd className="text-right tabular-nums text-slate-800">{formatMoney(totals.subtotal, currencyCode)}</dd>
            <dt className="text-slate-500">Discount</dt>
            <dd className="text-right tabular-nums text-slate-800">{formatMoney(totals.discountTotal, currencyCode)}</dd>
            <dt className="text-slate-500">Tax</dt>
            <dd className="text-right tabular-nums text-slate-800">{formatMoney(totals.taxTotal, currencyCode)}</dd>
            <dt className="border-t border-slate-200 pt-1 font-semibold text-slate-900">Total</dt>
            <dd className="border-t border-slate-200 pt-1 text-right font-semibold tabular-nums text-slate-950">
              {formatMoney(totals.total, currencyCode)}
            </dd>
          </dl>
        </div>

        <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <FormField label="Notes" htmlFor="notes">
            <textarea
              id="notes"
              className="min-h-20 rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </FormField>
          <FormField label="Terms" htmlFor="terms">
            <textarea
              id="terms"
              className="min-h-20 rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={terms}
              onChange={(event) => setTerms(event.target.value)}
            />
          </FormField>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Mandatory Terms &amp; Conditions <span className="text-red-600">*</span>
          </h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Clause</th>
                  <th className="px-3 py-2">Selection / Agreed Term</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-700">1. Price &amp; Tax Inclusivity</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label="Price and Tax Inclusivity"
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      value={taxInclusivity}
                      onChange={(e) => setTaxInclusivity(e.target.value)}
                      required
                    >
                      <option value="INCLUSIVE_OF_ALL_TAXES">Price is inclusive of all taxes / Cash Payment</option>
                      <option value="EXCLUSIVE_OF_TAXES">Price is exclusive of applicable taxes</option>
                      <option value="CUSTOM">Flexible / Custom (see Terms)</option>
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-700">2. Income Withholding Tax (ITO)</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label="Income Withholding Tax"
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      value={whtRateSection}
                      onChange={(e) => setWhtRateSection(e.target.value)}
                      required
                    >
                      <option value="4_PCT_SEC_153_1_B">4% u/s 153(1)(b) Income Tax Ordinance (IT-enabled services)</option>
                      <option value="5_5_PCT_SEC_153_1_A">5.5% u/s 153(1)(a) Income Tax Ordinance (Supplies)</option>
                      <option value="EXEMPT">Tax Exempt (Certificate Attached)</option>
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-700">3. PKR / Forex Settlement Rate</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label="Forex Settlement Rate"
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                      value={forexSettlement}
                      onChange={(e) => setForexSettlement(e.target.value)}
                      required
                    >
                      <option value="FOREX_PK_NBP_TT_SELLING">PKR at Forex.pk / NBP open-market TT selling rate at settlement</option>
                      <option value="FIXED_PKR">Fixed PKR (No FX adjustment)</option>
                      <option value="CUSTOM">Flexible / Custom (see Terms)</option>
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-700">4. Payment Terms</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Payment Terms Type"
                        className="h-9 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm"
                        value={paymentTermsType}
                        onChange={(e) => setPaymentTermsType(e.target.value)}
                        required
                      >
                        <option value="ADVANCE_100_WITH_PO">100% advance payment along with Purchase Order</option>
                        <option value="NET_DAYS">Agreed Net Payment Days (15 / 30 / 45 / 60 / 90)</option>
                        <option value="CUSTOM">Flexible / Custom (see Terms)</option>
                      </select>
                      {paymentTermsType === "NET_DAYS" ? (
                        <select
                          aria-label="Net Payment Days"
                          className="h-9 w-28 rounded-md border border-slate-300 bg-white px-2 text-sm"
                          value={paymentTermsDays}
                          onChange={(e) => setPaymentTermsDays(e.target.value)}
                        >
                          <option value="15">15 Days</option>
                          <option value="30">30 Days</option>
                          <option value="45">45 Days</option>
                          <option value="60">60 Days</option>
                          <option value="90">90 Days</option>
                        </select>
                      ) : null}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Assigned User(s) — Tagged until invoice is settled
            </label>
            <div className="flex flex-wrap gap-2 rounded-md border border-slate-200 p-2">
              {(formOptions.data?.owners ?? []).map((user) => {
                const checked = assignedUserIds.includes(user.id);
                return (
                  <label key={user.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-slate-50 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setAssignedUserIds((prev) =>
                          e.target.checked ? [...prev, user.id] : prev.filter((id) => id !== user.id),
                        )
                      }
                    />
                    {user.firstName} {user.lastName}
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          <Link
            className="inline-flex h-9 items-center rounded-md border border-slate-300 px-3 text-sm text-slate-700"
            to={id ? `/quotes/${id}` : "/quotes"}
          >
            Cancel
          </Link>
          <Button type="button" className="h-9 bg-brand-800 hover:bg-brand-900" disabled={busy} onClick={submit}>
            {busy ? "Saving…" : id ? "Save changes" : "Create quote"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
