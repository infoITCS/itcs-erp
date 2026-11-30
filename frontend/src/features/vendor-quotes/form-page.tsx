import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createVendorQuote,
  getVendorQuote,
  getVendorQuoteFormOptions,
  updateVendorQuote,
  type VendorQuoteWrite,
} from "./api.ts";
import {
  LinesEditor,
  computeDocumentTotals,
  emptyLine,
  formatMoney,
  type DocumentLineInput,
} from "../sales/shared.tsx";

export default function VendorQuoteFormPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const requestedVendorId = searchParams.get("vendorId") ?? "";

  const existing = useQuery({ queryKey: ["vendor-quotes", id], queryFn: () => getVendorQuote(id as string), enabled: isEdit });
  const formOptions = useQuery({ queryKey: ["vendor-quotes", "form-options"], queryFn: getVendorQuoteFormOptions });

  const [vendorId, setVendorId] = useState(requestedVendorId);
  const [ownerUserId, setOwnerUserId] = useState("");
  const [quoteDate, setQuoteDate] = useState(today());
  const [validUntil, setValidUntil] = useState("");
  const [vendorReference, setVendorReference] = useState("");
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [paymentTermId, setPaymentTermId] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [lines, setLines] = useState<DocumentLineInput[]>([emptyLine()]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ vendorId?: string; lines?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isEdit || !requestedVendorId) {
      return;
    }
    const vendor = formOptions.data?.vendors.find((item) => item.id === requestedVendorId);
    if (vendor) {
      setVendorId(vendor.id);
      setCurrencyCode((current) => (current === "PKR" ? vendor.currencyCode : current));
      if (vendor.paymentTermId) {
        setPaymentTermId((current) => current || vendor.paymentTermId || "");
      }
    } else if (!vendorId) {
      setVendorId(requestedVendorId);
    }
  }, [formOptions.data, isEdit, requestedVendorId, vendorId]);

  useEffect(() => {
    if (!existing.data) {
      return;
    }
    const quote = existing.data;
    setVendorId(quote.vendorId);
    setOwnerUserId(quote.ownerUserId ?? "");
    setQuoteDate(quote.quoteDate.slice(0, 10));
    setValidUntil(quote.validUntil ? quote.validUntil.slice(0, 10) : "");
    setVendorReference(quote.vendorReference ?? "");
    setCurrencyCode(quote.currencyCode);
    setPaymentTermId(quote.paymentTermId ?? "");
    setNotes(quote.notes ?? "");
    setTerms(quote.terms ?? "");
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

  const totals = computeDocumentTotals(lines);

  function selectVendor(value: string) {
    setVendorId(value);
    setFieldErrors((current) => ({ ...current, vendorId: undefined }));
    const vendor = formOptions.data?.vendors.find((item) => item.id === value);
    if (vendor) {
      setCurrencyCode(vendor.currencyCode || "PKR");
      setPaymentTermId(vendor.paymentTermId ?? "");
    }
  }

  async function submit() {
    setError(null);
    setFieldErrors({});
    if (!vendorId) {
      setFieldErrors({ vendorId: "Choose a vendor." });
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
    const body: VendorQuoteWrite = {
      vendorId,
      ownerUserId: ownerUserId || undefined,
      quoteDate: quoteDate || undefined,
      validUntil: validUntil || undefined,
      vendorReference: vendorReference || undefined,
      currencyCode,
      paymentTermId: paymentTermId || undefined,
      notes: notes || undefined,
      terms: terms || undefined,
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
        await updateVendorQuote(id, body);
        navigate(`/vendor-quotes/${id}`);
        return;
      }
      const created = await createVendorQuote(body);
      navigate(`/vendor-quotes/${created.id}`);
    } catch (submitError) {
      setError(getApiErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <div className="border-b border-slate-200 pb-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-800">Supply chain / Vendor quotes</p>
        <h1 className="text-3xl font-semibold text-slate-950">{isEdit ? "Edit vendor quote" : "New vendor quote"}</h1>
        <p className="mt-1 text-sm text-slate-600">Totals are calculated on the server. The quote number is assigned automatically.</p>
      </div>

      {existing.isError ? <p className="text-sm text-red-700">{getApiErrorMessage(existing.error)}</p> : null}
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <fieldset className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <legend className="mb-1 text-sm font-semibold text-slate-900">Quote details</legend>
          <FormField label="Vendor" htmlFor="vendorId" error={fieldErrors.vendorId} required>
            <select
              id="vendorId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={vendorId}
              disabled={isEdit}
              onChange={(event) => selectVendor(event.target.value)}
            >
              <option value="">Choose a vendor</option>
              {(formOptions.data?.vendors ?? []).map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.code ?? ""} {vendor.displayName ?? vendor.name ?? "Vendor"}
                </option>
              ))}
              {vendorId && !(formOptions.data?.vendors ?? []).some((vendor) => vendor.id === vendorId) ? (
                <option value={vendorId}>{existing.data?.vendor?.displayName ?? existing.data?.vendor?.name ?? vendorId.slice(0, 8)}</option>
              ) : null}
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
          <FormField label="Quote date" htmlFor="quoteDate">
            <Input id="quoteDate" type="date" value={quoteDate} onChange={(event) => setQuoteDate(event.target.value)} />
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
          <FormField label="Vendor reference" htmlFor="vendorReference">
            <Input
              id="vendorReference"
              value={vendorReference}
              placeholder="Supplier quotation reference"
              onChange={(event) => setVendorReference(event.target.value)}
            />
          </FormField>
        </fieldset>

        <div className="border-t border-slate-100 pt-4">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Lines</h2>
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

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          <Link
            className="inline-flex h-9 items-center rounded-md border border-slate-300 px-3 text-sm text-slate-700"
            to={id ? `/vendor-quotes/${id}` : "/vendor-quotes"}
          >
            Cancel
          </Link>
          <Button type="button" className="h-9 bg-brand-800 hover:bg-brand-900" disabled={busy} onClick={submit}>
            {busy ? "Saving…" : id ? "Save changes" : "Create vendor quote"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
