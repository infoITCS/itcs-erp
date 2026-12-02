import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { FormField } from "@/components/forms/FormField.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  RENEWAL_BILLING_CYCLES,
  RENEWAL_INITIAL_STATUSES,
  RENEWAL_STATUSES,
  RENEWAL_TYPES,
  createRenewal,
  getRenewal,
  getRenewalFormOptions,
  updateRenewal,
  type RenewalBillingCycle,
  type RenewalCreateWrite,
  type RenewalStatus,
  type RenewalType,
  type RenewalUpdateWrite,
} from "./api.ts";
import { formatMoney, statusLabel } from "./shared.tsx";

const controlClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";
const textareaClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm leading-6 text-slate-900 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";

const money = z.string().trim().regex(/^\d{1,15}(\.\d{1,4})?$/, "Enter a non-negative amount with up to 4 decimals");
const notice = z
  .string()
  .trim()
  .regex(/^\d{1,3}$/, "Enter a whole number of days")
  .refine((value) => Number(value) <= 365, "Use 365 days or less");

const schema = z
  .object({
    title: z.string().trim().min(1, "Enter a renewal title").max(200),
    description: z.string().trim().max(4000),
    type: z.enum(RENEWAL_TYPES),
    status: z.enum(RENEWAL_STATUSES),
    customerId: z.string().min(1, "Choose a customer"),
    contactId: z.string(),
    projectId: z.string(),
    productId: z.string(),
    invoiceId: z.string(),
    ownerUserId: z.string(),
    currencyCode: z.string().trim().regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code"),
    quantity: money.refine((value) => Number(value) > 0, "Quantity must be greater than zero"),
    unitPrice: money,
    billingCycle: z.enum(RENEWAL_BILLING_CYCLES),
    startDate: z.string().min(1, "Choose a start date"),
    expiryDate: z.string().min(1, "Choose an expiry date"),
    noticeDays: notice,
    autoRenew: z.boolean(),
  })
  .refine((value) => value.startDate <= value.expiryDate, {
    message: "Expiry date cannot be before the start date",
    path: ["expiryDate"],
  });

type FormValues = z.infer<typeof schema>;

const today = new Date().toISOString().slice(0, 10);
const nextYear = new Date();
nextYear.setUTCFullYear(nextYear.getUTCFullYear() + 1);

const empty: FormValues = {
  title: "",
  description: "",
  type: "SUBSCRIPTION",
  status: "DRAFT",
  customerId: "",
  contactId: "",
  projectId: "",
  productId: "",
  invoiceId: "",
  ownerUserId: "",
  currencyCode: "PKR",
  quantity: "1",
  unitPrice: "0",
  billingCycle: "ANNUAL",
  startDate: today,
  expiryDate: nextYear.toISOString().slice(0, 10),
  noticeDays: "30",
  autoRenew: false,
};

export default function RenewalFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: empty, mode: "onTouched" });

  const existing = useQuery({ queryKey: ["renewals", id], queryFn: () => getRenewal(id as string), enabled: isEdit });
  const formOptions = useQuery({
    queryKey: ["renewals", "form-options"],
    queryFn: getRenewalFormOptions,
    staleTime: 5 * 60_000,
  });

  const customerId = form.watch("customerId");
  const projectId = form.watch("projectId");
  const status = form.watch("status");
  const type = form.watch("type");
  const currencyCode = form.watch("currencyCode");
  const quantity = form.watch("quantity");
  const unitPrice = form.watch("unitPrice");
  const billingCycle = form.watch("billingCycle");
  const descriptionLength = form.watch("description")?.length ?? 0;

  const contacts = useMemo(
    () => (formOptions.data?.contacts ?? []).filter((contact) => !customerId || contact.customerId === customerId),
    [formOptions.data, customerId],
  );
  const invoices = useMemo(
    () => (formOptions.data?.invoices ?? []).filter((invoice) => !customerId || invoice.customerId === customerId),
    [formOptions.data, customerId],
  );
  const statusChoices = useMemo<RenewalStatus[]>(
    () => (isEdit && existing.data ? [...RENEWAL_STATUSES] : RENEWAL_INITIAL_STATUSES),
    [isEdit, existing.data],
  );

  useEffect(() => {
    if (!existing.data) {
      return;
    }
    form.reset({
      title: existing.data.title,
      description: existing.data.description ?? "",
      type: existing.data.type,
      status: existing.data.status,
      customerId: existing.data.customerId,
      contactId: existing.data.contactId ?? "",
      projectId: existing.data.projectId ?? "",
      productId: existing.data.productId ?? "",
      invoiceId: existing.data.invoiceId ?? "",
      ownerUserId: existing.data.ownerUserId ?? "",
      currencyCode: existing.data.currencyCode,
      quantity: existing.data.quantity,
      unitPrice: existing.data.unitPrice,
      billingCycle: existing.data.billingCycle,
      startDate: String(existing.data.startDate).slice(0, 10),
      expiryDate: String(existing.data.expiryDate).slice(0, 10),
      noticeDays: String(existing.data.noticeDays),
      autoRenew: existing.data.autoRenew,
    });
  }, [existing.data, form]);

  useEffect(() => {
    if (!formOptions.isSuccess) {
      return;
    }
    const currentContactId = form.getValues("contactId");
    if (customerId && currentContactId && !contacts.some((contact) => contact.id === currentContactId)) {
      form.setValue("contactId", "");
    }
    const currentInvoiceId = form.getValues("invoiceId");
    if (customerId && currentInvoiceId && !invoices.some((invoice) => invoice.id === currentInvoiceId)) {
      form.setValue("invoiceId", "");
    }
  }, [customerId, contacts, invoices, form, formOptions.isSuccess]);

  function onCustomerChange(value: string) {
    form.setValue("customerId", value);
    const customer = formOptions.data?.customers.find((item) => item.id === value);
    if (customer) {
      form.setValue("currencyCode", customer.currencyCode);
    }
  }

  function onProjectChange(value: string) {
    form.setValue("projectId", value);
    const project = formOptions.data?.projects.find((item) => item.id === value);
    if (project?.customerId && !form.getValues("customerId")) {
      form.setValue("customerId", project.customerId);
    }
  }

  const submit = form.handleSubmit(async (values) => {
    try {
      if (id) {
        await updateRenewal(id, toUpdateWrite(values));
        navigate(`/renewals/${id}`);
        return;
      }
      const created = await createRenewal(toCreateWrite(values));
      navigate(`/renewals/${created.id}`);
    } catch (error) {
      form.setError("root", { message: getApiErrorMessage(error) });
    }
  });

  const total = (Number(quantity) || 0) * (Number(unitPrice) || 0);
  const selectedCustomer = formOptions.data?.customers.find((item) => item.id === customerId);
  const selectedProject = formOptions.data?.projects.find((item) => item.id === projectId);

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-700 via-brand-500 to-sky-400" />
        <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 sm:flex">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">Delivery / Recurring revenue</p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-950">{isEdit ? "Edit renewal" : "New renewal"}</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Capture the agreement, its commercial value, and the expiry that drives renewal reminders.
              </p>
            </div>
          </div>
          <Link
            to={isEdit ? `/renewals/${id}` : "/renewals"}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
          >
            Cancel
          </Link>
        </div>
      </header>

      {existing.isError ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {getApiErrorMessage(existing.error)}
        </p>
      ) : null}
      {formOptions.isError ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Options could not be loaded. {getApiErrorMessage(formOptions.error)}
        </p>
      ) : null}

      <form className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]" noValidate onSubmit={submit}>
        <div className="grid gap-5">
          <FormSection title="Agreement" description="Name the renewal and classify the commercial arrangement." icon="renewal">
            <FormField label="Title" htmlFor="title" error={form.formState.errors.title?.message} required>
              <Input id="title" className={controlClass} placeholder="Annual maintenance - ERP platform" {...form.register("title")} />
            </FormField>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <FormField label="Type" htmlFor="type" required>
                <select id="type" className={controlClass} {...form.register("type")}>
                  {RENEWAL_TYPES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
                </select>
              </FormField>
              <FormField label="Status" htmlFor="status" required>
                <select id="status" className={controlClass} {...form.register("status")}>
                  {statusChoices.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
                </select>
              </FormField>
              <FormField label="Billing cycle" htmlFor="billingCycle" required>
                <select id="billingCycle" className={controlClass} {...form.register("billingCycle")}>
                  {RENEWAL_BILLING_CYCLES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
                </select>
              </FormField>
            </div>
            <div className="mt-4">
              <div className="relative">
                <textarea
                  id="description"
                  maxLength={4000}
                  className={`${textareaClass} min-h-24`}
                  placeholder="Scope, covered services, and renewal terms..."
                  {...form.register("description")}
                />
                <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500">
                  {descriptionLength}/4000
                </span>
              </div>
            </div>
          </FormSection>

          <FormSection title="Commercials" description="Quantity, unit price, and the value carried by this renewal." icon="wallet">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Quantity" htmlFor="quantity" error={form.formState.errors.quantity?.message} required>
                <Input id="quantity" inputMode="decimal" className={controlClass} {...form.register("quantity")} />
              </FormField>
              <FormField label="Unit price" htmlFor="unitPrice" error={form.formState.errors.unitPrice?.message} required>
                <Input id="unitPrice" inputMode="decimal" className={controlClass} {...form.register("unitPrice")} />
              </FormField>
              <FormField label="Currency" htmlFor="currencyCode" error={form.formState.errors.currencyCode?.message} required>
                <select id="currencyCode" className={controlClass} disabled={formOptions.isPending} {...form.register("currencyCode")}>
                  <option value="">{formOptions.isPending ? "Loading..." : "Select currency"}</option>
                  {(formOptions.data?.currencies ?? []).map((item) => <option key={item.code} value={item.code}>{item.code} - {item.name}</option>)}
                </select>
              </FormField>
            </div>
            <div className="mt-4 rounded-xl border border-brand-100 bg-brand-50/60 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-brand-700">Contract value</p>
              <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-slate-950">{formatMoney(String(total), currencyCode || "PKR")}</p>
              <p className="mt-0.5 text-xs text-slate-500">{statusLabel(billingCycle)} billing - quantity x unit price</p>
            </div>
          </FormSection>

          <FormSection title="Lifecycle" description="Start and expiry dates, notice window, and renewal automation." icon="calendar">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Start date" htmlFor="startDate" error={form.formState.errors.startDate?.message} required>
                <Input id="startDate" type="date" className={controlClass} {...form.register("startDate")} />
              </FormField>
              <FormField label="Expiry date" htmlFor="expiryDate" error={form.formState.errors.expiryDate?.message} required>
                <Input id="expiryDate" type="date" className={controlClass} {...form.register("expiryDate")} />
              </FormField>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField label="Notice days" htmlFor="noticeDays" error={form.formState.errors.noticeDays?.message}>
                <Input id="noticeDays" inputMode="numeric" className={controlClass} {...form.register("noticeDays")} />
              </FormField>
              <label className="flex items-end pb-1">
                <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500" {...form.register("autoRenew")} />
                <span className="ml-2 text-sm font-medium text-slate-700">Auto-renew at expiry</span>
              </label>
            </div>
          </FormSection>

          <FormSection title="Connectivity" description="Link the agreement to its customer, project, product, and invoice." icon="link">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Customer" htmlFor="customerId" error={form.formState.errors.customerId?.message} required>
                <select
                  id="customerId"
                  className={controlClass}
                  disabled={formOptions.isPending}
                  value={customerId}
                  onChange={(event) => onCustomerChange(event.target.value)}
                >
                  <option value="">{formOptions.isPending ? "Loading customers..." : "Choose a customer"}</option>
                  {(formOptions.data?.customers ?? []).map((item) => <option key={item.id} value={item.id}>{item.displayName} ({item.customerNumber})</option>)}
                </select>
              </FormField>
              <FormField label="Contact" htmlFor="contactId">
                <select id="contactId" className={`${controlClass} disabled:bg-slate-50`} disabled={!customerId} {...form.register("contactId")}>
                  <option value="">{!customerId ? "Choose a customer first" : "No specific contact"}</option>
                  {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.displayName}{contact.email ? ` - ${contact.email}` : ""}</option>)}
                </select>
              </FormField>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField label="Project" htmlFor="projectId">
                <select id="projectId" className={controlClass} disabled={formOptions.isPending} value={projectId} onChange={(event) => onProjectChange(event.target.value)}>
                  <option value="">No linked project</option>
                  {(formOptions.data?.projects ?? []).map((project) => <option key={project.id} value={project.id}>{project.projectNumber} - {project.name}</option>)}
                </select>
              </FormField>
              <FormField label="Product" htmlFor="productId">
                <select id="productId" className={controlClass} disabled={formOptions.isPending} {...form.register("productId")}>
                  <option value="">No linked product</option>
                  {(formOptions.data?.products ?? []).map((product) => <option key={product.id} value={product.id}>{product.code} - {product.name}</option>)}
                </select>
              </FormField>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField label="Invoice" htmlFor="invoiceId">
                <select id="invoiceId" className={`${controlClass} disabled:bg-slate-50`} disabled={!customerId} {...form.register("invoiceId")}>
                  <option value="">{!customerId ? "Choose a customer first" : "No linked invoice"}</option>
                  {invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} - {statusLabel(invoice.status)}</option>)}
                </select>
              </FormField>
              <FormField label="Owner" htmlFor="ownerUserId">
                <select id="ownerUserId" className={controlClass} disabled={formOptions.isPending} {...form.register("ownerUserId")}>
                  <option value="">{formOptions.isPending ? "Loading users..." : isEdit ? "Keep current owner" : "Assign to me"}</option>
                  {(formOptions.data?.owners ?? []).map((owner) => <option key={owner.id} value={owner.id}>{owner.firstName} {owner.lastName} - {owner.email}</option>)}
                </select>
              </FormField>
            </div>
          </FormSection>

          {form.formState.errors.root ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {form.formState.errors.root.message}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
            <Link to={isEdit ? `/renewals/${id}` : "/renewals"}>
              <Button type="button" variant="secondary">Cancel</Button>
            </Link>
            <Button type="submit" disabled={form.formState.isSubmitting || (isEdit && existing.isPending) || formOptions.isPending} className="bg-brand-800 hover:bg-brand-900">
              {form.formState.isSubmitting ? "Saving..." : isEdit ? "Save changes" : "Create renewal"}
            </Button>
          </div>
        </div>

        <aside className="h-fit rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50/80 via-white to-sky-50/70 p-5 shadow-inner ring-1 ring-brand-50 lg:sticky lg:top-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700">Renewal preview</p>
          <p className="mt-4 text-xs font-medium text-slate-500">Agreement</p>
          <p className="mt-1 text-lg font-bold tracking-tight text-slate-950">{form.watch("title") || "Untitled renewal"}</p>
          <p className="mt-1 text-xs text-slate-500">{statusLabel(type)} - {statusLabel(status)}</p>
          <div className="mt-5 space-y-2 rounded-xl border border-white bg-white/80 p-4 text-xs leading-5 text-slate-600 shadow-sm">
            <p className="font-bold text-slate-900">Commercial snapshot</p>
            <p><span className="font-semibold text-brand-800">Value</span> - {formatMoney(String(total), currencyCode || "PKR")}</p>
            <p><span className="font-semibold text-brand-800">Cycle</span> - {statusLabel(billingCycle)}</p>
            <p><span className="font-semibold text-slate-800">Expiry</span> - {form.watch("expiryDate") || "-"}</p>
            <p><span className="font-semibold text-slate-800">Customer</span> - {selectedCustomer?.displayName ?? "Not linked"}</p>
            <p><span className="font-semibold text-slate-800">Project</span> - {selectedProject?.name ?? "Not linked"}</p>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-slate-500">
            A renewal number is assigned automatically. Marking the renewal as renewed records the renewal date for reporting.
          </p>
        </aside>
      </form>
    </section>
  );
}

function FormSection({ title, description, icon, children }: { title: string; description: string; icon: "renewal" | "wallet" | "calendar" | "link"; children: ReactNode }) {
  const icons: Record<typeof icon, ReactNode> = {
    renewal: <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>,
    wallet: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18" /></>,
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1" /></>,
  };
  return (
    <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-brand-600 via-sky-400 to-emerald-400" />
      <div className="mb-5 flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[icon]}</svg>
        </span>
        <div>
          <h2 className="text-base font-bold tracking-tight text-slate-950">{title}</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Icon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-3-6.7" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function optional(value: string): string | undefined {
  return value ? value : undefined;
}

function toCreateWrite(values: FormValues): RenewalCreateWrite {
  return {
    title: values.title,
    description: optional(values.description),
    type: values.type as RenewalType,
    status: values.status as RenewalStatus,
    customerId: values.customerId,
    contactId: optional(values.contactId),
    projectId: optional(values.projectId),
    productId: optional(values.productId),
    invoiceId: optional(values.invoiceId),
    ownerUserId: optional(values.ownerUserId),
    currencyCode: values.currencyCode.trim().toUpperCase(),
    quantity: values.quantity,
    unitPrice: values.unitPrice,
    billingCycle: values.billingCycle as RenewalBillingCycle,
    startDate: values.startDate,
    expiryDate: values.expiryDate,
    noticeDays: Number(values.noticeDays),
    autoRenew: values.autoRenew,
  };
}

function toUpdateWrite(values: FormValues): RenewalUpdateWrite {
  return {
    title: values.title,
    description: values.description || null,
    type: values.type as RenewalType,
    status: values.status as RenewalStatus,
    customerId: values.customerId,
    contactId: values.contactId || null,
    projectId: values.projectId || null,
    productId: values.productId || null,
    invoiceId: values.invoiceId || null,
    ...(values.ownerUserId ? { ownerUserId: values.ownerUserId } : {}),
    currencyCode: values.currencyCode.trim().toUpperCase(),
    quantity: values.quantity,
    unitPrice: values.unitPrice,
    billingCycle: values.billingCycle as RenewalBillingCycle,
    startDate: values.startDate,
    expiryDate: values.expiryDate,
    noticeDays: Number(values.noticeDays),
    autoRenew: values.autoRenew,
  };
}
