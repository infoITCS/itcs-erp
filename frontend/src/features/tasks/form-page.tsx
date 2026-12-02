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
  TASK_INITIAL_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  createTask,
  getTask,
  getTaskFormOptions,
  updateTask,
  type TaskCreateWrite,
  type TaskStatus,
  type TaskUpdateWrite,
} from "./api.ts";
import { statusLabel } from "./shared.tsx";

const controlClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";
const textareaClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm leading-6 text-slate-900 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";

const schema = z
  .object({
    title: z.string().trim().min(1, "Enter a task title").max(200),
    description: z.string().trim().max(4000),
    status: z.enum(TASK_STATUSES),
    priority: z.enum(TASK_PRIORITIES),
    assignedUserId: z.string(),
    customerId: z.string(),
    contactId: z.string(),
    projectId: z.string(),
    startDate: z.string(),
    dueDate: z.string(),
  })
  .refine((value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate, {
    message: "Due date cannot be before the start date",
    path: ["dueDate"],
  });

type FormValues = z.infer<typeof schema>;

const empty: FormValues = {
  title: "",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  assignedUserId: "",
  customerId: "",
  contactId: "",
  projectId: "",
  startDate: "",
  dueDate: "",
};

export default function TaskFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: empty, mode: "onTouched" });

  const existing = useQuery({ queryKey: ["tasks", id], queryFn: () => getTask(id as string), enabled: isEdit });
  const formOptions = useQuery({
    queryKey: ["tasks", "form-options"],
    queryFn: getTaskFormOptions,
    staleTime: 5 * 60_000,
  });

  const customerId = form.watch("customerId");
  const projectId = form.watch("projectId");
  const status = form.watch("status");
  const priority = form.watch("priority");
  const descriptionLength = form.watch("description")?.length ?? 0;

  const contacts = useMemo(
    () => (formOptions.data?.contacts ?? []).filter((contact) => !customerId || contact.customerId === customerId),
    [formOptions.data, customerId],
  );

  const statusChoices = useMemo<TaskStatus[]>(
    () => (isEdit && existing.data ? [...TASK_STATUSES] : TASK_INITIAL_STATUSES),
    [isEdit, existing.data],
  );

  useEffect(() => {
    if (!existing.data) {
      return;
    }
    form.reset({
      title: existing.data.title,
      description: existing.data.description ?? "",
      status: existing.data.status,
      priority: existing.data.priority,
      assignedUserId: existing.data.assignedUserId ?? "",
      customerId: existing.data.customerId ?? "",
      contactId: existing.data.contactId ?? "",
      projectId: existing.data.projectId ?? "",
      startDate: existing.data.startDate ? String(existing.data.startDate).slice(0, 10) : "",
      dueDate: existing.data.dueDate ? String(existing.data.dueDate).slice(0, 10) : "",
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
  }, [customerId, contacts, form, formOptions.isSuccess]);

  function onProjectChange(value: string) {
    form.setValue("projectId", value);
    const project = formOptions.data?.projects.find((item) => item.id === value);
    if (!project) {
      return;
    }
    if (project.customerId && !form.getValues("customerId")) {
      form.setValue("customerId", project.customerId);
    }
    if (project.contactId && !form.getValues("contactId")) {
      form.setValue("contactId", project.contactId);
    }
  }

  const submit = form.handleSubmit(async (values) => {
    try {
      if (id) {
        await updateTask(id, toUpdateWrite(values));
        navigate(`/tasks/${id}`);
        return;
      }
      const created = await createTask(toCreateWrite(values));
      navigate(`/tasks/${created.id}`);
    } catch (error) {
      form.setError("root", { message: getApiErrorMessage(error) });
    }
  });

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
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">Delivery / Work items</p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-950">{isEdit ? "Edit task" : "New task"}</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Capture the work, assign an owner, and connect it to the customer and project it belongs to.
              </p>
            </div>
          </div>
          <Link
            to={isEdit ? `/tasks/${id}` : "/tasks"}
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
          <FormSection title="Task details" description="What needs to be done and how it should be prioritised." icon="task">
            <FormField label="Title" htmlFor="title" error={form.formState.errors.title?.message} required>
              <Input id="title" className={controlClass} placeholder="Follow up on renewal quote" {...form.register("title")} />
            </FormField>
            <div className="mt-4">
              <div className="relative">
                <textarea
                  id="description"
                  maxLength={4000}
                  className={`${textareaClass} min-h-28`}
                  placeholder="Context, next steps, and acceptance criteria..."
                  {...form.register("description")}
                />
                <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500">
                  {descriptionLength}/4000
                </span>
              </div>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField label="Status" htmlFor="status" error={form.formState.errors.status?.message} required>
                <select id="status" className={controlClass} {...form.register("status")}>
                  {statusChoices.map((value) => (
                    <option key={value} value={value}>{statusLabel(value)}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Priority" htmlFor="priority" required>
                <select id="priority" className={controlClass} {...form.register("priority")}>
                  {TASK_PRIORITIES.map((value) => (
                    <option key={value} value={value}>{statusLabel(value)}</option>
                  ))}
                </select>
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Ownership and schedule" description="Assign the task and set its working window." icon="flag">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Assignee" htmlFor="assignedUserId">
                <select id="assignedUserId" className={controlClass} disabled={formOptions.isPending} {...form.register("assignedUserId")}>
                  <option value="">{formOptions.isPending ? "Loading users..." : isEdit ? "Keep current assignee" : "Assign to me"}</option>
                  {(formOptions.data?.owners ?? []).map((owner) => (
                    <option key={owner.id} value={owner.id}>{owner.firstName} {owner.lastName} - {owner.email}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Project" htmlFor="projectId">
                <select
                  id="projectId"
                  className={controlClass}
                  disabled={formOptions.isPending}
                  value={projectId}
                  onChange={(event) => onProjectChange(event.target.value)}
                >
                  <option value="">No linked project</option>
                  {(formOptions.data?.projects ?? []).map((project) => (
                    <option key={project.id} value={project.id}>{project.projectNumber} - {project.name}</option>
                  ))}
                </select>
              </FormField>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField label="Start date" htmlFor="startDate">
                <Input id="startDate" type="date" className={controlClass} {...form.register("startDate")} />
              </FormField>
              <FormField label="Due date" htmlFor="dueDate" error={form.formState.errors.dueDate?.message}>
                <Input id="dueDate" type="date" className={controlClass} {...form.register("dueDate")} />
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Customer context" description="Link the task to a customer and contact for full 360 connectivity." icon="users">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Customer" htmlFor="customerId">
                <select id="customerId" className={controlClass} disabled={formOptions.isPending} {...form.register("customerId")}>
                  <option value="">{formOptions.isPending ? "Loading customers..." : "No linked customer"}</option>
                  {(formOptions.data?.customers ?? []).map((customer) => (
                    <option key={customer.id} value={customer.id}>{customer.displayName} ({customer.customerNumber})</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Contact" htmlFor="contactId">
                <select
                  id="contactId"
                  className={`${controlClass} disabled:bg-slate-50`}
                  disabled={!customerId}
                  {...form.register("contactId")}
                >
                  <option value="">{!customerId ? "Choose a customer first" : "No specific contact"}</option>
                  {contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>{contact.displayName}{contact.email ? ` - ${contact.email}` : ""}</option>
                  ))}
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
            <Link to={isEdit ? `/tasks/${id}` : "/tasks"}>
              <Button type="button" variant="secondary">Cancel</Button>
            </Link>
            <Button
              type="submit"
              disabled={form.formState.isSubmitting || (isEdit && existing.isPending) || formOptions.isPending}
              className="bg-brand-800 hover:bg-brand-900"
            >
              {form.formState.isSubmitting ? "Saving..." : isEdit ? "Save changes" : "Create task"}
            </Button>
          </div>
        </div>

        <aside className="h-fit rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50/80 via-white to-sky-50/70 p-5 shadow-inner ring-1 ring-brand-50 lg:sticky lg:top-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700">Task preview</p>
          <p className="mt-4 text-xs font-medium text-slate-500">Title</p>
          <p className="mt-1 text-lg font-bold tracking-tight text-slate-950">{form.watch("title") || "Untitled task"}</p>
          <p className="mt-1 text-xs text-slate-500">{statusLabel(status)} - {statusLabel(priority)} priority</p>
          <div className="mt-5 space-y-2 rounded-xl border border-white bg-white/80 p-4 text-xs leading-5 text-slate-600 shadow-sm">
            <p className="font-bold text-slate-900">Connected record</p>
            <p><span className="font-semibold text-brand-800">Customer</span> - {formOptions.data?.customers.find((item) => item.id === customerId)?.displayName ?? "Not linked"}</p>
            <p><span className="font-semibold text-brand-800">Project</span> - {formOptions.data?.projects.find((item) => item.id === projectId)?.name ?? "Not linked"}</p>
            <p><span className="font-semibold text-slate-800">Due</span> - {form.watch("dueDate") || "No due date"}</p>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-slate-500">
            A task number is assigned automatically. Status changes on this form follow the same lifecycle rules as the task board.
          </p>
        </aside>
      </form>
    </section>
  );
}

function FormSection({ title, description, icon, children }: { title: string; description: string; icon: "task" | "flag" | "users"; children: ReactNode }) {
  const icons: Record<typeof icon, ReactNode> = {
    task: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
    flag: <><path d="M4 22V4M4 5h13l-2 4 2 4H4" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>,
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
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  );
}

function optional(value: string): string | undefined {
  return value ? value : undefined;
}

function toCreateWrite(values: FormValues): TaskCreateWrite {
  return {
    title: values.title,
    description: optional(values.description),
    status: values.status,
    priority: values.priority,
    assignedUserId: optional(values.assignedUserId),
    customerId: optional(values.customerId),
    contactId: optional(values.contactId),
    projectId: optional(values.projectId),
    startDate: optional(values.startDate),
    dueDate: optional(values.dueDate),
  };
}

function toUpdateWrite(values: FormValues): TaskUpdateWrite {
  return {
    title: values.title,
    description: values.description || null,
    status: values.status,
    priority: values.priority,
    ...(values.assignedUserId ? { assignedUserId: values.assignedUserId } : {}),
    customerId: values.customerId || null,
    contactId: values.contactId || null,
    projectId: values.projectId || null,
    startDate: values.startDate || null,
    dueDate: values.dueDate || null,
  };
}
