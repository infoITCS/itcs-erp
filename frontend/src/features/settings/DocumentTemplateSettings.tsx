import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { CompanyLogo, PrintableDocument } from "@/components/documents/PrintableDocument.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  DEFAULT_TEMPLATE_SETTINGS,
  DOCUMENT_FONT_OPTIONS,
  type DocumentTemplateSettings,
  useDocumentTemplate,
} from "@/services/document-template.ts";

const MAX_LOGO_BYTES = 600 * 1024;

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] leading-snug text-slate-400">{hint}</span> : null}
    </label>
  );
}

function SectionCard({
  step,
  title,
  description,
  children,
}: {
  step: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:px-5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-mono text-[11px] font-bold text-white">
          {step}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function DocumentTemplateSettingsPanel() {
  const [template, updateTemplate, resetTemplate] = useDocumentTemplate();
  const [formData, setFormData] = useState<DocumentTemplateSettings>(template);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<"QUOTE" | "INVOICE">("QUOTE");

  useEffect(() => {
    if (!dirty) {
      setFormData(template);
    }
  }, [template, dirty]);

  const handleChange = (field: keyof DocumentTemplateSettings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setDirty(true);
    setSaved(false);
    setError(null);
  };

  const handleSave = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || !dirty) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateTemplate(formData);
      setDirty(false);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3000);
    } catch (saveError) {
      setError(getApiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetOpen(false);
    setSaving(true);
    setError(null);
    try {
      await resetTemplate();
      setFormData(DEFAULT_TEMPLATE_SETTINGS);
      setDirty(false);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 3000);
    } catch (resetError) {
      setError(getApiErrorMessage(resetError));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError("Logo must be smaller than 600 KB. Compress the image and try again.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleChange("logoUrl", reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const sampleLines = [
    {
      id: "line-1",
      name: "PS-6940 SQL Server 2025 Standard edition",
      description: "SQL Server 2025 Standard edition Perpetual 1 Server License",
      taxable: true,
      qty: 1,
      unit: "/license",
      unitPrice: 290860,
      amount: 290860,
    },
    {
      id: "line-2",
      name: "PS-7459 Windows Server Standard Core 2025",
      description: "Windows Server 2025 Standard - 16 Core License Pack",
      taxable: true,
      qty: 1,
      unit: "/piece",
      unitPrice: 346555.44,
      amount: 346555.44,
    },
  ];

  const sampleCustomer = {
    name: "Martin Dow Limited",
    billingAddress: {
      street: "Plot No. 37, Sector 19, Korangi Industrial Area",
      city: "Karachi",
      postalCode: "74900",
    },
    shippingAddress: {
      street: "Plot No. 37, Sector 19, Korangi Industrial Area",
      city: "Karachi",
      postalCode: "74900",
    },
    taxpayerId: "0823577-5",
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="h-1 bg-gradient-to-r from-brand-700 via-emerald-500 to-amber-400" />
        <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                Admin only
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                Shared with every role
              </span>
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">
              Document &amp; print template
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              Set the company identity, legal details, banking instructions, and typography used on every
              quotation, invoice, and sales order. Saving here updates the template for all users in this
              organization.
            </p>
          </div>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="secondary"
              className="h-10 text-xs font-semibold"
              disabled={saving}
              onClick={() => setResetOpen(true)}
            >
              Reset to defaults
            </Button>
            <Button
              type="button"
              className="h-10 bg-emerald-700 px-5 text-xs font-bold text-white hover:bg-emerald-800"
              disabled={saving || !dirty}
              onClick={() => void handleSave()}
            >
              {saving ? "Saving..." : saved ? "Saved" : "Save template"}
            </Button>
          </div>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <SectionCard
            step="01"
            title="Brand and typography"
            description="Logo, legal name, tagline, and the font used on printed documents."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company legal name" className="sm:col-span-2">
                <Input
                  value={formData.companyName}
                  onChange={(event) => handleChange("companyName", event.target.value)}
                  placeholder="Registered company name"
                />
              </Field>
              <Field label="Tagline">
                <Input
                  value={formData.tagline}
                  onChange={(event) => handleChange("tagline", event.target.value)}
                  placeholder="Since 2010"
                />
              </Field>
              <Field label="Print font">
                <select
                  value={formData.fontFamily ?? DOCUMENT_FONT_OPTIONS[0].value}
                  onChange={(event) => handleChange("fontFamily", event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15"
                >
                  {DOCUMENT_FONT_OPTIONS.map((option) => (
                    <option key={option.label} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Company logo
                </span>
                <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center">
                  <div className="flex h-16 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white px-2">
                    <CompanyLogo logoUrl={formData.logoUrl} tagline={formData.tagline} className="h-9" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <Input
                      value={formData.logoUrl?.startsWith("data:") ? "" : formData.logoUrl ?? ""}
                      onChange={(event) => handleChange("logoUrl", event.target.value)}
                      placeholder="Paste an image URL, or upload a file"
                      className="text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                        Upload logo
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
                      </label>
                      {formData.logoUrl ? (
                        <button
                          type="button"
                          onClick={() => handleChange("logoUrl", "")}
                          className="rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                        >
                          Remove logo
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">Using the official ITCS wordmark</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            step="02"
            title="Address and contact"
            description="Displayed in the document header and footer."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Address line 1">
                <Input
                  value={formData.addressLine1}
                  onChange={(event) => handleChange("addressLine1", event.target.value)}
                />
              </Field>
              <Field label="Address line 2">
                <Input
                  value={formData.addressLine2}
                  onChange={(event) => handleChange("addressLine2", event.target.value)}
                  placeholder="Landmark or area"
                />
              </Field>
              <Field label="City and postal code">
                <Input
                  value={formData.cityPostal}
                  onChange={(event) => handleChange("cityPostal", event.target.value)}
                />
              </Field>
              <Field label="Email address">
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(event) => handleChange("email", event.target.value)}
                />
              </Field>
              <Field label="Website">
                <Input
                  value={formData.website}
                  onChange={(event) => handleChange("website", event.target.value)}
                />
              </Field>
              <Field label="Phone numbers">
                <Input
                  value={formData.phone}
                  onChange={(event) => handleChange("phone", event.target.value)}
                />
              </Field>
              <Field label="Fax number" className="sm:col-span-2">
                <Input
                  value={formData.fax}
                  onChange={(event) => handleChange("fax", event.target.value)}
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard
            step="03"
            title="Tax compliance identifiers"
            description="Printed in the document footer for legal compliance."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company NTN">
                <Input
                  value={formData.ntn}
                  onChange={(event) => handleChange("ntn", event.target.value)}
                  className="font-mono text-xs font-semibold"
                />
              </Field>
              <Field label="Sales tax number (STRN)">
                <Input
                  value={formData.strn}
                  onChange={(event) => handleChange("strn", event.target.value)}
                  className="font-mono text-xs font-semibold"
                />
              </Field>
              <Field label="Customer tax ID label" className="sm:col-span-2">
                <Input
                  value={formData.taxpayerLabel}
                  onChange={(event) => handleChange("taxpayerLabel", event.target.value)}
                  placeholder="Taxpayer ID"
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard
            step="04"
            title="Banking and wire instructions"
            description="Shown under Payment Information on printed documents."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bank name">
                <Input
                  value={formData.bankName}
                  onChange={(event) => handleChange("bankName", event.target.value)}
                />
              </Field>
              <Field label="Swift code">
                <Input
                  value={formData.swiftCode}
                  onChange={(event) => handleChange("swiftCode", event.target.value)}
                  className="font-mono text-xs font-semibold"
                />
              </Field>
              <Field label="Account number">
                <Input
                  value={formData.accountNumber}
                  onChange={(event) => handleChange("accountNumber", event.target.value)}
                  className="font-mono text-xs font-semibold"
                />
              </Field>
              <Field label="IBAN number">
                <Input
                  value={formData.ibanNumber}
                  onChange={(event) => handleChange("ibanNumber", event.target.value)}
                  className="font-mono text-xs font-semibold"
                />
              </Field>
              <Field label="Account title">
                <Input
                  value={formData.accountTitle}
                  onChange={(event) => handleChange("accountTitle", event.target.value)}
                />
              </Field>
              <Field label="Branch address">
                <Input
                  value={formData.branch}
                  onChange={(event) => handleChange("branch", event.target.value)}
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard
            step="05"
            title="Document text and currency"
            description="Default notes, legal disclaimer, and the currency symbol printed on totals."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Default notes" className="sm:col-span-2">
                <textarea
                  value={formData.defaultNotes}
                  onChange={(event) => handleChange("defaultNotes", event.target.value)}
                  rows={3}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15"
                />
              </Field>
              <Field label="Footer legal disclaimer" className="sm:col-span-2">
                <Input
                  value={formData.footerDisclaimer}
                  onChange={(event) => handleChange("footerDisclaimer", event.target.value)}
                />
              </Field>
              <Field label="Currency symbol" hint="Use PKR, $, or the rupee glyph.">
                <Input
                  value={formData.currencySymbol}
                  onChange={(event) => handleChange("currencySymbol", event.target.value)}
                  className="w-28 font-mono text-sm font-bold"
                />
              </Field>
            </div>
          </SectionCard>

          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              {dirty ? "You have unsaved template changes." : "All template changes are saved."}
            </p>
            <Button
              type="submit"
              className="h-9 bg-emerald-700 text-xs font-bold text-white hover:bg-emerald-800"
              disabled={saving || !dirty}
            >
              {saving ? "Saving..." : "Save template"}
            </Button>
          </div>
        </form>

        <div className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-6 xl:self-start">
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-2 w-2 rounded-full bg-emerald-500" />
              <span className="text-xs font-semibold text-slate-800">Live document preview</span>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(["QUOTE", "INVOICE"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPreviewMode(mode)}
                  className={`rounded-md px-3 py-1 text-[11px] font-semibold transition ${
                    previewMode === mode
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {mode === "QUOTE" ? "Quote" : "Invoice"}
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-300 bg-slate-100 p-2 shadow-inner sm:p-4">
            <div className="mx-auto w-full overflow-hidden rounded-xl bg-white shadow-sm">
              <PrintableDocument
                type={previewMode}
                documentNumber={previewMode === "QUOTE" ? "QOT-112001" : "INV-1002"}
                date="19/11/26"
                validUntilOrDueDate="19/12/26"
                paymentTerms="Due on receipt"
                customer={sampleCustomer}
                lines={sampleLines}
                subtotal={637415.44}
                taxLabel="Sind Sales Tax on Services (PKR 637,415.44 @ 15%)"
                taxRate={0.15}
                taxAmount={95612.32}
                total={733027.76}
                notes={formData.defaultNotes}
                customTemplate={formData}
              />
            </div>
          </div>
          <p className="px-1 text-[11px] leading-relaxed text-slate-500">
            Preview only. Final output follows the same template for every role, including quotes, invoices,
            and sales orders.
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title="Reset document template"
        description="Restore every field to the official ITCS defaults? This also updates printed documents for all roles."
        confirmLabel="Reset template"
        danger
        busy={saving}
        onConfirm={() => void handleReset()}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
