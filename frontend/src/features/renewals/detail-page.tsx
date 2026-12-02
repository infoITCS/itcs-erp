import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "@/components/modals/ConfirmDialog.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  RENEWAL_STATUS_TRANSITIONS,
  changeRenewalStatus,
  deleteRenewal,
  getRenewal,
  type RenewalStatus,
} from "./api.ts";
import {
  RenewalStatusBadge,
  RenewalTypeBadge,
  daysUntil,
  expiryLabel,
  formatDate,
  formatDateTime,
  formatMoney,
  isExpiredActive,
  isExpiringSoon,
  statusLabel,
} from "./shared.tsx";

export default function RenewalDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canEdit = useHasPermission("renewals:update");
  const canDelete = useHasPermission("renewals:delete");

  const [statusOpen, setStatusOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<RenewalStatus | "">("");
  const [actionError, setActionError] = useState<string | null>(null);

  const renewal = useQuery({ queryKey: ["renewals", id], queryFn: () => getRenewal(id), enabled: Boolean(id) });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["renewals"] });

  const changeStatus = useMutation({
    mutationFn: () => changeRenewalStatus(id, targetStatus as RenewalStatus),
    onSuccess: async () => {
      setStatusOpen(false);
      setTargetStatus("");
      setActionError(null);
      await refresh();
    },
    onError: (error) => setActionError(getApiErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: () => deleteRenewal(id),
    onSuccess: async () => {
      await refresh();
      navigate("/renewals");
    },
    onError: (error) => {
      setDeleteOpen(false);
      setActionError(getApiErrorMessage(error));
    },
  });

  if (renewal.isPending) {
    return (
      <section className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
        <div className="grid gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((index) => <div key={index} className="h-28 animate-pulse rounded-2xl bg-slate-100" />)}</div>
      </section>
    );
  }

  if (renewal.isError || !renewal.data) {
    return (
      <section className="mx-auto w-full max-w-3xl">
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {renewal.isError ? getApiErrorMessage(renewal.error) : "Renewal not found"}
        </p>
        <Link to="/renewals" className="mt-4 inline-flex text-sm font-semibold text-brand-700 hover:underline">Back to renewals</Link>
      </section>
    );
  }

  const row = renewal.data;
  const allowed = RENEWAL_STATUS_TRANSITIONS[row.status] ?? [];
  const remaining = daysUntil(row.expiryDate);
  const expiring = isExpiringSoon(row);
  const expired = isExpiredActive(row);

  function openStatus(next: RenewalStatus) {
    setTargetStatus(next);
    setStatusOpen(true);
  }

  return (
    <section className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
      <header className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-700 via-brand-500 to-sky-400" />
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 sm:flex">
              <Icon name="renewal" className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex items-center gap-2 font-mono text-xs text-slate-500">
                  <Link className="hover:underline" to="/renewals">Delivery / Renewals</Link>
                  <span className="text-slate-300">/</span>
                  <span>{row.renewalNumber}</span>
                </p>
                <RenewalStatusBadge status={row.status} deleted={Boolean(row.deletedAt)} />
                <RenewalTypeBadge type={row.type} />
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{row.title}</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {row.customer?.displayName ?? "No customer"} - {formatMoney(row.totalValue, row.currencyCode)} - {expiryLabel(row)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {row.deletedAt ? null : (
              <>
                {canEdit ? (
                  <>
                    <Link
                      to={`/renewals/${row.id}/edit`}
                      className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
                    >
                      <Icon name="pencil" className="h-4 w-4" /> Edit renewal
                    </Link>
                    {allowed.length > 0 ? (
                      <Button className="h-11 rounded-xl bg-brand-800 px-4 text-sm font-semibold hover:bg-brand-900" onClick={() => openStatus(allowed[0])}>
                        <Icon name="check" className="h-4 w-4" /> Update status
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {canDelete ? (
                  <Button variant="secondary" className="h-11 rounded-xl text-rose-700" onClick={() => setDeleteOpen(true)}>
                    <Icon name="trash" className="h-4 w-4" /> Delete
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
        {row.deletedAt ? (
          <p className="mx-5 mb-5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:mx-6">
            This renewal was deleted on {formatDate(row.deletedAt)}.
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="mx-5 mb-5 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 sm:mx-6">
            {actionError}
          </p>
        ) : null}
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Contract value" value={formatMoney(row.totalValue, row.currencyCode)} hint={`${statusLabel(row.billingCycle)} billing`} tone="brand" />
        <MetricCard
          label="Expiry"
          value={formatDate(row.expiryDate)}
          hint={!row.expiryDate ? "-" : expired ? "Past expiry" : remaining === 0 ? "Expires today" : remaining !== null ? `${remaining} day${remaining === 1 ? "" : "s"} remaining` : expiryLabel(row)}
          tone={expired ? "rose" : expiring ? "amber" : "emerald"}
        />
        <MetricCard label="Notice window" value={`${row.noticeDays} days`} hint="Reminder lead time" tone="slate" />
        <MetricCard label="Auto-renew" value={row.autoRenew ? "Enabled" : "Off"} hint={row.lastRenewedAt ? `Last renewed ${formatDate(row.lastRenewedAt)}` : "Not renewed yet"} tone="slate" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-5">
          <Panel title="Agreement details" description="Terms, dates, and commercial value.">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail label="Renewal number">{row.renewalNumber}</Detail>
              <Detail label="Type">{statusLabel(row.type)}</Detail>
              <Detail label="Status">{statusLabel(row.status)}</Detail>
              <Detail label="Billing cycle">{statusLabel(row.billingCycle)}</Detail>
              <Detail label="Start date">{formatDate(row.startDate)}</Detail>
              <Detail label="Expiry date">{formatDate(row.expiryDate)}</Detail>
              <Detail label="Notice days">{`${row.noticeDays} days`}</Detail>
              <Detail label="Auto-renew">{row.autoRenew ? "Enabled" : "Off"}</Detail>
              <Detail label="Quantity">{row.quantity}</Detail>
              <Detail label="Unit price">{formatMoney(row.unitPrice, row.currencyCode)}</Detail>
              <Detail label="Last renewed">{formatDateTime(row.lastRenewedAt)}</Detail>
              <Detail label="Last updated">{formatDateTime(row.updatedAt)}</Detail>
            </dl>
            {row.description ? (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">Description</p>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-600">{row.description}</p>
              </div>
            ) : null}
          </Panel>

          <Panel title="Connected records" description="ERP links for this recurring agreement.">
            <div className="grid gap-3 sm:grid-cols-2">
              <LinkTile label="Customer" value={row.customer?.displayName ?? "Not linked"} hint={row.customer?.customerNumber ?? null} href={row.customer ? `/customers/${row.customer.id}` : null} icon="users" />
              <LinkTile label="Project" value={row.project?.name ?? "Not linked"} hint={row.project?.projectNumber ?? null} href={row.project ? `/projects/${row.project.id}` : null} icon="folder" />
              <LinkTile label="Product" value={row.product?.name ?? "Not linked"} hint={row.product?.code ?? null} href={null} icon="box" />
              <LinkTile label="Invoice" value={row.invoice?.invoiceNumber ?? "Not linked"} hint={row.invoice ? formatMoney(row.invoice.total, row.currencyCode) : null} href={row.invoice ? `/invoices/${row.invoice.id}` : null} icon="invoice" />
            </div>
          </Panel>
        </div>

        <aside className="flex flex-col gap-5">
          <Panel title="Lifecycle" description="Move the renewal through its workflow.">
            <div className="flex flex-wrap gap-2">
              <RenewalStatusBadge status={row.status} />
            </div>
            {canEdit && allowed.length > 0 ? (
              <div className="mt-4 grid gap-2">
                {allowed.map((status) => (
                  <Button key={status} variant="secondary" className="justify-start gap-2" onClick={() => openStatus(status)}>
                    <Icon name="arrow" className="h-4 w-4 text-slate-400" /> Move to {statusLabel(status)}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">{allowed.length === 0 ? "This renewal has no further status transitions." : "You do not have permission to change this renewal."}</p>
            )}
          </Panel>

          <div className="rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50/80 via-white to-sky-50/70 p-5 shadow-inner ring-1 ring-brand-50">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700">Ownership</p>
            <p className="mt-3 text-sm font-semibold text-slate-900">{row.owner ? `${row.owner.firstName} ${row.owner.lastName}` : "Unassigned"}</p>
            <p className="mt-0.5 text-xs text-slate-500">{row.owner?.email ?? "Assign an owner from the edit screen."}</p>
            <div className="mt-4 border-t border-brand-100 pt-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700">Renewal risk</p>
              <p className={`mt-2 text-sm font-semibold ${expired ? "text-rose-700" : expiring ? "text-amber-700" : "text-slate-800"}`}>
                {row.status !== "ACTIVE" ? statusLabel(row.status) : expired ? "Expired - renew now" : expiring ? "Expiring soon" : "Healthy"}
              </p>
              <p className="mt-1 text-xs text-slate-500">Notice {row.noticeDays} days before {formatDate(row.expiryDate)}.</p>
            </div>
          </div>
        </aside>
      </div>

      <Modal
        open={statusOpen}
        title="Update renewal status"
        onClose={changeStatus.isPending ? () => undefined : () => setStatusOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusOpen(false)} disabled={changeStatus.isPending}>Cancel</Button>
            <Button className="bg-brand-800 hover:bg-brand-900" onClick={() => changeStatus.mutate()} disabled={changeStatus.isPending || !targetStatus}>
              {changeStatus.isPending ? "Updating..." : "Update status"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-slate-600">Move <span className="font-semibold text-slate-900">{row.title}</span> to a new stage.</p>
          <label className="text-sm font-medium text-slate-700" htmlFor="targetStatus">New status</label>
          <select
            id="targetStatus"
            className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
            value={targetStatus}
            onChange={(event) => setTargetStatus(event.target.value as RenewalStatus | "")}
          >
            <option value="">Choose a status</option>
            {allowed.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
          </select>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete renewal"
        description={`Delete ${row.renewalNumber}? The renewal will be soft-deleted and hidden from the board.`}
        confirmLabel="Delete renewal"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setDeleteOpen(false)}
      />
    </section>
  );
}

function MetricCard({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: "brand" | "rose" | "amber" | "emerald" | "slate" }) {
  const accents = { brand: "bg-brand-500", rose: "bg-rose-500", amber: "bg-amber-500", emerald: "bg-emerald-500", slate: "bg-slate-400" };
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${accents[tone]}`} />
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="mt-2 truncate text-xl font-bold tracking-tight text-slate-950">{value}</p>
      <p className="mt-1 truncate text-[11px] text-slate-400">{hint}</p>
    </div>
  );
}

function Panel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4">
        <h2 className="text-base font-bold tracking-tight text-slate-950">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Detail({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-800">{children || "-"}</dd>
    </div>
  );
}

function LinkTile({ label, value, hint, href, icon }: { label: string; value: string; hint: string | null; href: string | null; icon: "users" | "folder" | "box" | "invoice" }) {
  const body = (
    <>
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{label}</span>
        <span className="mt-0.5 block truncate text-sm font-semibold text-slate-800">{value}</span>
        {hint ? <span className="block truncate text-xs text-slate-400">{hint}</span> : null}
      </span>
    </>
  );
  const className = "flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-brand-200 hover:bg-white";
  return href ? <Link to={href} className={className}>{body}</Link> : <div className={className}>{body}</div>;
}

type IconName = "renewal" | "pencil" | "trash" | "check" | "arrow" | "users" | "folder" | "box" | "invoice";

function Icon({ name, className }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    renewal: <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>,
    pencil: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" /></>,
    check: <><path d="M20 6 9 17l-5-5" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></>,
    folder: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></>,
    box: <><path d="m21 8-9 5-9-5" /><path d="M3 8v8l9 5 9-5V8l-9-5Z" /></>,
    invoice: <><path d="M6 2h9l4 4v16l-3-2-3 2-3-2-3 2V2Z" /><path d="M14 2v5h5" /></>,
  };
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
