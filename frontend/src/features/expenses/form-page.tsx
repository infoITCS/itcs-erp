import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  EXPENSE_LINE_TYPES,
  EXPENSE_LINE_TYPE_LABELS,
  EXPENSE_PAYMENT_METHODS,
  EXPENSE_PAYMENT_METHOD_LABELS,
  EXPENSE_PAYMENT_STATUSES,
  EXPENSE_PAYMENT_STATUS_LABELS,
  createExpense,
  getExpense,
  getExpenseFormOptions,
  updateExpense,
  type ExpenseLineType,
  type ExpenseLineWrite,
  type ExpensePaymentMethod,
  type ExpensePaymentStatus,
  type ExpenseUpdate,
  type ExpenseWrite,
} from "./api.ts";
import {
  computeDocumentTotals,
  emptyExpenseLine,
  formatMoney,
  numberValue,
  round,
  type ExpenseLineDraft,
} from "./shared.tsx";
import { PageHeader } from "../purchasing/shared.tsx";

export default function ExpenseFormPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const existing = useQuery({ queryKey: ["expenses", id], queryFn: () => getExpense(id as string), enabled: isEdit });
  const formOptions = useQuery({ queryKey: ["expenses", "form-options"], queryFn: getExpenseFormOptions });

  const [employeeId, setEmployeeId] = useState(searchParams.get("employeeId") ?? "");
  const [merchant, setMerchant] = useState("");
  const [vendorId, setVendorId] = useState(searchParams.get("vendorId") ?? "");
  const [invoiceId, setInvoiceId] = useState(searchParams.get("invoiceId") ?? "");
  const [projectId, setProjectId] = useState(searchParams.get("projectId") ?? "");
  const [categoryId, setCategoryId] = useState(searchParams.get("categoryId") ?? "");
  const [expenseDate, setExpenseDate] = useState(today());
  const [paymentDate, setPaymentDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [paymentTermId, setPaymentTermId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod | "">("");
  const [paymentStatus, setPaymentStatus] = useState<ExpensePaymentStatus>("UNPAID");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ExpenseLineDraft[]>([emptyExpenseLine()]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ merchant?: string; lines?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!existing.data) {
      return;
    }
    const row = existing.data;
    setEmployeeId(row.employeeId ?? "");
    setMerchant(row.merchant ?? "");
    setVendorId(row.vendorId ?? "");
    setInvoiceId(row.invoiceId ?? "");
    setProjectId(row.projectId ?? "");
    setCategoryId(row.categoryId ?? "");
    setExpenseDate(row.expenseDate?.slice(0, 10) ?? today());
    setPaymentDate(row.paymentDate?.slice(0, 10) ?? "");
    setDueDate(row.dueDate?.slice(0, 10) ?? "");
    setCurrencyCode(row.currencyCode);
    setPaymentTermId(row.paymentTermId ?? "");
    setPaymentMethod(row.paymentMethod ?? "");
    setNotes(row.notes ?? row.description ?? "");
    setLines(
      (row.lines ?? []).map((line) => ({
        key: line.id,
        description: line.description,
        categoryId: line.categoryId ?? "",
        lineType: (line.lineType ?? "EXPENSE") as ExpenseLineType,
        quantity: Number(line.quantity).toFixed(4),
        unitPrice: Number(line.unitPrice).toFixed(4),
        discountPercent: Number(line.discountPercent).toFixed(4),
        taxCodeId: line.taxCodeId ?? "",
        taxRate: Number(line.taxRate).toFixed(4),
        expenseAccount: line.expenseAccount ?? "",
        receiptNumber: line.receiptNumber ?? "",
        receiptUrl: line.receiptUrl ?? "",
      })),
    );
  }, [existing.data]);

  useEffect(() => {
    if (isEdit || !formOptions.data) {
      return;
    }
    const requestedVendorId = searchParams.get("vendorId");
    const requestedEmployeeId = searchParams.get("employeeId");
    const requestedCategoryId = searchParams.get("categoryId");
    if (requestedVendorId) {
      const vendor = formOptions.data.vendors.find((item) => item.id === requestedVendorId);
      setVendorId(requestedVendorId);
      if (vendor) {
        setCurrencyCode((current) => (current === "PKR" ? vendor.currencyCode ?? current : current));
        setPaymentTermId((current) => current || vendor.paymentTermId || "");
      }
    }
    if (requestedEmployeeId) {
      setEmployeeId(requestedEmployeeId);
    }
    if (requestedCategoryId) {
      setCategoryId(requestedCategoryId);
    }
  }, [formOptions.data, isEdit, searchParams]);

  const totals = computeDocumentTotals(
    lines.map((line) => ({
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discountPercent: line.discountPercent,
      taxRate: line.taxRate,
    })),
  );

  function selectVendor(value: string) {
    setVendorId(value);
    const vendor = formOptions.data?.vendors.find((item) => item.id === value);
    if (vendor) {
      setCurrencyCode(vendor.currencyCode || "PKR");
      setPaymentTermId(vendor.paymentTermId ?? "");
    }
  }

  function updateLine(key: string, patch: Partial<ExpenseLineDraft>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    setFieldErrors((current) => ({ ...current, lines: undefined }));
  }

  function selectTaxCode(key: string, taxCodeId: string) {
    const taxCode = formOptions.data?.taxCodes.find((item) => item.id === taxCodeId);
    updateLine(key, {
      taxCodeId: taxCodeId || undefined,
      taxRate: taxCode ? round(Number(taxCode.rate)) : "0",
    });
  }

  function addLine() {
    setLines((current) => [...current, emptyExpenseLine()]);
  }

  function removeLine(key: string) {
    setLines((current) => (current.length === 1 ? current : current.filter((line) => line.key !== key)));
  }

  async function submit() {
    setError(null);
    setFieldErrors({});
    if (!merchant.trim()) {
      setFieldErrors({ merchant: "Enter the merchant or payee." });
      return;
    }
    if (lines.length === 0) {
      setFieldErrors({ lines: "Add at least one expense line." });
      return;
    }
    const missingDescription = lines.findIndex((line) => !line.description.trim());
    if (missingDescription >= 0) {
      setFieldErrors({ lines: `Line ${missingDescription + 1}: enter a description.` });
      return;
    }
    if (numberValue(totals.total) <= 0) {
      setFieldErrors({ lines: "The expense total must be greater than zero." });
      return;
    }
    const requestLines: ExpenseLineWrite[] = lines.map((line, index) => ({
      categoryId: line.categoryId || undefined,
      lineType: line.lineType,
      description: line.description.trim(),
      quantity: line.quantity || "1",
      unitPrice: line.unitPrice || "0",
      discountPercent: line.discountPercent || "0",
      taxCodeId: line.taxCodeId || undefined,
      taxRate: line.taxRate || "0",
      expenseAccount: line.expenseAccount || undefined,
      receiptNumber: line.receiptNumber || undefined,
      receiptUrl: line.receiptUrl || undefined,
      position: index,
    }));
    setBusy(true);
    try {
      if (id) {
        const body: ExpenseUpdate = {
          employeeId: employeeId || undefined,
          vendorId: vendorId || null,
          invoiceId: invoiceId || null,
          projectId: projectId || null,
          categoryId: categoryId || null,
          expenseDate,
          paymentDate: paymentDate || null,
          dueDate: dueDate || null,
          merchant: merchant.trim(),
          notes: notes || null,
          currencyCode,
          paymentTermId: paymentTermId || null,
          paymentMethod: paymentMethod || null,
          lines: requestLines,
        };
        await updateExpense(id, body);
        navigate(`/expenses/${id}`);
        return;
      }
      const body: ExpenseWrite = {
        employeeId: employeeId || undefined,
        vendorId: vendorId || undefined,
        invoiceId: invoiceId || undefined,
        projectId: projectId || undefined,
        categoryId: categoryId || undefined,
        expenseDate,
        paymentDate: paymentDate || undefined,
        dueDate: dueDate || undefined,
        merchant: merchant.trim(),
        currencyCode,
        paymentTermId: paymentTermId || undefined,
        paymentMethod: paymentMethod || undefined,
        paymentStatus,
        notes: notes || undefined,
        lines: requestLines,
      };
      const created = await createExpense(body);
      navigate(`/expenses/${created.id}`);
    } catch (submitError) {
      setError(getApiErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <PageHeader
        section="Finance / Expenses"
        title={isEdit ? "Edit expense" : "New expense"}
        description="Record the claim, attach line-level detail and let the system calculate tax and totals."
      />

      {existing.isError ? <p className="text-sm text-red-700">{getApiErrorMessage(existing.error)}</p> : null}
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <fieldset className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <legend className="mb-1 text-sm font-semibold text-slate-900">Expense details</legend>
          <FormField label="Merchant / payee" htmlFor="merchant" required error={fieldErrors.merchant}>
            <Input
              id="merchant"
              value={merchant}
              placeholder="Where was the spend incurred?"
              onChange={(event) => {
                setMerchant(event.target.value);
                setFieldErrors((current) => ({ ...current, merchant: undefined }));
              }}
            />
          </FormField>
          <FormField label="Employee" htmlFor="employeeId">
            <select
              id="employeeId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
            >
              <option value="">Me (default)</option>
              {(formOptions.data?.employees ?? []).map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.firstName} {employee.lastName}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Linked Invoice ID (optional)" htmlFor="invoiceId">
            <Input
              id="invoiceId"
              placeholder="Invoice UUID (optional)"
              value={invoiceId}
              onChange={(event) => setInvoiceId(event.target.value)}
            />
          </FormField>
          <FormField label="Linked Project ID (optional)" htmlFor="projectId">
            <Input
              id="projectId"
              placeholder="Project UUID (optional)"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            />
          </FormField>
          <FormField label="Vendor" htmlFor="vendorId">
            <select
              id="vendorId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={vendorId}
              onChange={(event) => selectVendor(event.target.value)}
            >
              <option value="">No vendor</option>
              {(formOptions.data?.vendors ?? []).map((vendor) => (
                <option key={vendor.id} value={vendor.id}>
                  {vendor.displayName ?? vendor.name ?? vendor.code ?? vendor.vendorNumber ?? "Vendor"}
                </option>
              ))}
              {vendorId && !(formOptions.data?.vendors ?? []).some((vendor) => vendor.id === vendorId) ? (
                <option value={vendorId}>{existing.data?.vendor?.displayName ?? existing.data?.vendor?.name ?? vendorId.slice(0, 8)}</option>
              ) : null}
            </select>
          </FormField>
          <FormField label="Category" htmlFor="categoryId">
            <select
              id="categoryId"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">No category</option>
              {(formOptions.data?.categories ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.code ? `${category.code} · ` : ""}{category.name ?? "Category"}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Expense date" htmlFor="expenseDate">
            <Input id="expenseDate" type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} />
          </FormField>
          <FormField label="Due date" htmlFor="dueDate">
            <Input id="dueDate" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </FormField>
          <FormField label="Payment date" htmlFor="paymentDate">
            <Input id="paymentDate" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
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
          <FormField label="Payment method" htmlFor="paymentMethod">
            <select
              id="paymentMethod"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as ExpensePaymentMethod | "")}
            >
              <option value="">Not set</option>
              {EXPENSE_PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>{EXPENSE_PAYMENT_METHOD_LABELS[method]}</option>
              ))}
            </select>
          </FormField>
          {isEdit ? null : (
            <FormField label="Initial payment status" htmlFor="paymentStatus">
              <select
                id="paymentStatus"
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={paymentStatus}
                onChange={(event) => setPaymentStatus(event.target.value as ExpensePaymentStatus)}
              >
                {EXPENSE_PAYMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>{EXPENSE_PAYMENT_STATUS_LABELS[status]}</option>
                ))}
              </select>
            </FormField>
          )}
          <FormField label="Notes" htmlFor="notes">
            <textarea
              id="notes"
              className="min-h-20 rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </FormField>
        </fieldset>

        <div className="border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Expense lines</h2>
            <Button variant="secondary" className="h-8" type="button" onClick={addLine}>Add line</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-2">Description</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2">Category</th>
                  <th className="py-2 pr-2 text-right">Qty</th>
                  <th className="py-2 pr-2 text-right">Unit price</th>
                  <th className="py-2 pr-2">Tax</th>
                  <th className="py-2 pr-2">Account</th>
                  <th className="py-2 pr-2">Receipt</th>
                  <th className="py-2 pr-2 text-right">Total</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const lineTotals = computeDocumentTotals([
                    {
                      quantity: line.quantity,
                      unitPrice: line.unitPrice,
                      discountPercent: line.discountPercent,
                      taxRate: line.taxRate,
                    },
                  ]);
                  return (
                    <tr key={line.key} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-2">
                        <Input
                          className="h-9 min-w-[220px]"
                          aria-label={`Line ${index + 1} description`}
                          value={line.description}
                          placeholder="Expense detail"
                          onChange={(event) => updateLine(line.key, { description: event.target.value })}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          aria-label={`Line ${index + 1} type`}
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                          value={line.lineType}
                          onChange={(event) => updateLine(line.key, { lineType: event.target.value as ExpenseLineType })}
                        >
                          {EXPENSE_LINE_TYPES.map((type) => (
                            <option key={type} value={type}>{EXPENSE_LINE_TYPE_LABELS[type]}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          aria-label={`Line ${index + 1} category`}
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                          value={line.categoryId ?? ""}
                          onChange={(event) => updateLine(line.key, { categoryId: event.target.value || undefined })}
                        >
                          <option value="">None</option>
                          {(formOptions.data?.categories ?? []).map((category) => (
                            <option key={category.id} value={category.id}>{category.name ?? category.code ?? "Category"}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-2">
                        <Input
                          className="h-9 w-20 text-right"
                          aria-label={`Line ${index + 1} quantity`}
                          inputMode="decimal"
                          value={line.quantity}
                          onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <Input
                          className="h-9 w-28 text-right"
                          aria-label={`Line ${index + 1} unit price`}
                          inputMode="decimal"
                          value={line.unitPrice}
                          onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <select
                          aria-label={`Line ${index + 1} tax code`}
                          className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
                          value={line.taxCodeId ?? ""}
                          onChange={(event) => selectTaxCode(line.key, event.target.value)}
                        >
                          <option value="">No tax</option>
                          {(formOptions.data?.taxCodes ?? []).map((taxCode) => (
                            <option key={taxCode.id} value={taxCode.id}>{taxCode.code} ({taxCode.rate}%)</option>
                          ))}
                        </select>
                        <Input
                          className="mt-1 h-8 w-20 text-right"
                          aria-label={`Line ${index + 1} tax rate`}
                          inputMode="decimal"
                          value={line.taxRate}
                          onChange={(event) => updateLine(line.key, { taxRate: event.target.value })}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <Input
                          className="h-9 w-28"
                          aria-label={`Line ${index + 1} expense account`}
                          value={line.expenseAccount ?? ""}
                          placeholder="Optional"
                          onChange={(event) => updateLine(line.key, { expenseAccount: event.target.value || undefined })}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <Input
                          className="h-9 w-28"
                          aria-label={`Line ${index + 1} receipt number`}
                          value={line.receiptNumber ?? ""}
                          placeholder="Receipt no."
                          onChange={(event) => updateLine(line.key, { receiptNumber: event.target.value || undefined })}
                        />
                        <Input
                          className="mt-1 h-8 w-28"
                          aria-label={`Line ${index + 1} receipt URL`}
                          value={line.receiptUrl ?? ""}
                          placeholder="Receipt URL"
                          onChange={(event) => updateLine(line.key, { receiptUrl: event.target.value || undefined })}
                        />
                      </td>
                      <td className="py-2 pr-2 text-right font-medium tabular-nums">
                        {formatMoney(lineTotals.total, currencyCode)}
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          className="rounded px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
                          disabled={lines.length === 1}
                          onClick={() => removeLine(line.key)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={8} className="pt-3 text-right text-slate-500">Subtotal</td>
                  <td className="pt-3 text-right tabular-nums">{formatMoney(totals.subtotal, currencyCode)}</td>
                  <td />
                </tr>
                <tr>
                  <td colSpan={8} className="text-right text-slate-500">Tax</td>
                  <td className="text-right tabular-nums">{formatMoney(totals.taxTotal, currencyCode)}</td>
                  <td />
                </tr>
                <tr>
                  <td colSpan={8} className="border-t border-slate-200 pt-2 text-right font-semibold text-slate-900">Total</td>
                  <td className="border-t border-slate-200 pt-2 text-right font-semibold tabular-nums text-slate-950">
                    {formatMoney(totals.total, currencyCode)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {fieldErrors.lines ? (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {fieldErrors.lines}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          <Link
            className="inline-flex h-9 items-center rounded-md border border-slate-300 px-3 text-sm text-slate-700"
            to={id ? `/expenses/${id}` : "/expenses"}
          >
            Cancel
          </Link>
          <Button type="button" className="h-9 bg-brand-800 hover:bg-brand-900" disabled={busy} onClick={submit}>
            {busy ? "Saving…" : id ? "Save changes" : "Create expense"}
          </Button>
        </div>
      </div>
    </section>
  );
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
