import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import {
  LinesEditor,
  Panel,
  TotalsSummary,
  computeDocumentTotals,
  emptyLine,
  type DocumentLineInput,
} from "@/features/sales/shared.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createVendorCreditMemo,
  getVendorCreditMemo,
  getVendorCreditMemoFormOptions,
  updateVendorCreditMemo,
} from "./api.ts";

export default function VendorCreditMemoFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const options = useQuery({
    queryKey: ["vendor-credit-memos", "form-options"],
    queryFn: getVendorCreditMemoFormOptions,
  });
  const existing = useQuery({
    queryKey: ["vendor-credit-memos", "detail", id],
    queryFn: () => getVendorCreditMemo(id!),
    enabled: isEdit,
  });

  const [vendorId, setVendorId] = useState("");
  const [vendorBillId, setVendorBillId] = useState("");
  const [creditDate, setCreditDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [reason, setReason] = useState("");
  const [vendorReference, setVendorReference] = useState("");
  const [returnInventory, setReturnInventory] = useState(false);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DocumentLineInput[]>([emptyLine()]);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (!isEdit || !existing.data || initialized) return;
    const memo = existing.data;
    setVendorId(memo.vendorId);
    setVendorBillId(memo.vendorBillId ?? "");
    setCreditDate(memo.creditDate.slice(0, 10));
    setCurrencyCode(memo.currencyCode);
    setReason(memo.reason ?? "");
    setVendorReference(memo.vendorReference ?? "");
    setReturnInventory(memo.returnInventory);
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

  const vendorBills = (options.data?.bills ?? []).filter((bill) => !vendorId || bill.vendorId === vendorId);
  const totals = computeDocumentTotals(lines, false);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        vendorId,
        vendorBillId: vendorBillId || undefined,
        creditDate,
        currencyCode,
        reason: reason.trim() || undefined,
        vendorReference: vendorReference.trim() || undefined,
        returnInventory,
        notes: notes.trim() || undefined,
        lines,
      };
      return isEdit && id ? updateVendorCreditMemo(id, payload) : createVendorCreditMemo(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ["vendor-credit-memos"] });
      navigate(`/purchasing/credit-memos/${saved.id}`);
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
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
            Supply / Vendor Credit Memos
          </p>
          <h1 className="text-2xl font-semibold text-slate-950">
            {isEdit ? `Edit ${existing.data?.creditMemoNumber ?? "Vendor Credit Memo"}` : "New Vendor Credit Memo"}
          </h1>
        </div>
        <Link className="text-sm font-medium text-slate-600 hover:text-slate-900" to="/purchasing/credit-memos">
          Back to vendor credit memos
        </Link>
      </header>

      {save.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {getApiErrorMessage(save.error)}
        </div>
      ) : null}

      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <Panel title="Vendor credit details">
          <div className="grid gap-4 md:grid-cols-3">
            <FormField htmlFor="vcm-vendor" label="Vendor" required>
              <select
                id="vcm-vendor"
                required
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={vendorId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setVendorId(nextId);
                  setVendorBillId("");
                  const found = options.data?.vendors.find((v) => v.id === nextId);
                  if (found?.currencyCode) setCurrencyCode(found.currencyCode);
                }}
              >
                <option value="">Select vendor…</option>
                {options.data?.vendors.map((vendor) => (
                  <option key={vendor.id} value={vendor.id}>
                    {vendor.vendorNumber} · {vendor.displayName ?? vendor.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="vcm-date" label="Credit date" required>
              <Input id="vcm-date" type="date" value={creditDate} onChange={(e) => setCreditDate(e.target.value)} required />
            </FormField>

            <FormField htmlFor="vcm-bill" label="Linked vendor bill (optional)">
              <select
                id="vcm-bill"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={vendorBillId}
                onChange={(e) => setVendorBillId(e.target.value)}
              >
                <option value="">None (unallocated vendor credit)</option>
                {vendorBills.map((bill) => (
                  <option key={bill.id} value={bill.id}>
                    {bill.billNumber} · Balance {bill.balance} {bill.currencyCode}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField htmlFor="vcm-reason" label="Reason">
              <Input
                id="vcm-reason"
                placeholder="Damaged stock, overcharge, rebate…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>

            <FormField htmlFor="vcm-ref" label="Vendor reference">
              <Input
                id="vcm-ref"
                placeholder="Supplier credit note #…"
                value={vendorReference}
                onChange={(e) => setVendorReference(e.target.value)}
              />
            </FormField>

            <FormField htmlFor="vcm-currency" label="Currency">
              <select
                id="vcm-currency"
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

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={returnInventory}
                  onChange={(e) => setReturnInventory(e.target.checked)}
                />
                Deduct returned inventory from MAIN on post
              </label>
            </div>

            <div className="md:col-span-2">
              <FormField htmlFor="vcm-notes" label="Notes">
                <Input id="vcm-notes" placeholder="Optional internal notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </FormField>
            </div>
          </div>
        </Panel>

        <Panel title="Credit line items">
          <LinesEditor
            lines={lines}
            onChange={setLines}
            products={options.data?.products ?? []}
            taxCodes={options.data?.taxCodes ?? []}
            currency={currencyCode}
          />
          <TotalsSummary totals={totals} currency={currencyCode} />
        </Panel>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={() => navigate("/purchasing/credit-memos")}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending || !vendorId}>
            {save.isPending ? "Saving…" : isEdit ? "Update Vendor Credit Memo" : "Create Draft Vendor Credit"}
          </Button>
        </div>
      </form>
    </section>
  );
}
