import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { useHasPermission } from "@/hooks/useSession.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { formatDate, formatMoney, statusLabel } from "@/features/renewals/shared.tsx";
import {
  createRenewalInvoice,
  getRenewal,
  updateRenewal,
  RENEWAL_STATUS_TRANSITIONS,
  type Renewal,
  type RenewalInvoiceResult,
  type RenewalStatus,
} from "@/features/renewals/api.ts";
import {
  changeOpportunityStage,
  getOpportunity,
  stageLabel,
  updateOpportunity,
  OPEN_STAGES,
  type Opportunity,
  type OpportunityStage,
} from "@/features/opportunities/api.ts";
import {
  deleteSalesTarget,
  getSalesPipeline,
  getSalesPipelineOptions,
  saveSalesTarget,
  type PipelineItem,
  type PipelineOwner,
  type PipelinePeriodType,
  type PipelineReminder,
  type PipelineSource,
  type PipelineSourceFilter,
  type PipelineTarget,
  type SalesPipelineSummary,
} from "./api.ts";

const controlClass =
  "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50";

const periodLabels: Record<PipelinePeriodType, string> = {
  MONTH: "Month",
  QUARTER: "Quarter",
  YEAR: "Year",
};

const sourceLabels: Record<PipelineSource, string> = {
  RENEWAL: "Renewal",
  OPPORTUNITY: "Opportunity",
};

type Tone = "brand" | "emerald" | "amber" | "rose" | "sky" | "slate";

const toneClasses: Record<Tone, { badge: string; bar: string; text: string; surface: string }> = {
  brand: {
    badge: "bg-brand-50 text-brand-800 ring-brand-200",
    bar: "bg-brand-600",
    text: "text-brand-700",
    surface: "bg-brand-50/70",
  },
  emerald: {
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    bar: "bg-emerald-500",
    text: "text-emerald-700",
    surface: "bg-emerald-50/70",
  },
  amber: {
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    bar: "bg-amber-500",
    text: "text-amber-700",
    surface: "bg-amber-50/70",
  },
  rose: {
    badge: "bg-rose-50 text-rose-800 ring-rose-200",
    bar: "bg-rose-500",
    text: "text-rose-700",
    surface: "bg-rose-50/70",
  },
  sky: {
    badge: "bg-sky-50 text-sky-800 ring-sky-200",
    bar: "bg-sky-500",
    text: "text-sky-700",
    surface: "bg-sky-50/70",
  },
  slate: {
    badge: "bg-slate-100 text-slate-700 ring-slate-200",
    bar: "bg-slate-500",
    text: "text-slate-700",
    surface: "bg-slate-50",
  },
};

function signedMoney(value: string, currency: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return formatMoney(value, currency);
  }
  if (amount > 0) {
    return `+${formatMoney(String(amount), currency)}`;
  }
  return formatMoney(String(amount), currency);
}

function gapLabel(value: string): string {
  return Number(value) > 0 ? "Shortfall" : Number(value) < 0 ? "Surplus" : "On target";
}

function daysLabel(days: number): string {
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return "Due today";
  return `${days}d left`;
}

function itemHref(item: Pick<PipelineItem, "source" | "id">): string {
  return item.source === "RENEWAL" ? `/renewals/${item.id}` : `/opportunities/${item.id}`;
}

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function toDateTimeInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function fromDateTimeInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function uniqueStatuses(current: RenewalStatus): RenewalStatus[] {
  return [current, ...RENEWAL_STATUS_TRANSITIONS[current]];
}

function itemStatusTone(status: string, source: PipelineSource): Tone {
  if (status === "ACTIVE" || status === "NEGOTIATION" || status === "PROPOSAL") return "emerald";
  if (status === "OVERDUE" || status === "LOST") return "rose";
  if (status === "DRAFT" || status === "NEW" || status === "QUALIFICATION") return "amber";
  if (source === "OPPORTUNITY") return "sky";
  return "slate";
}

export default function SalesPipelinePage() {
  const queryClient = useQueryClient();
  const canManage = useHasPermission("sales-pipeline:manage");
  const canEditRenewal = useHasPermission("renewals:update");
  const canConvertRenewal = useHasPermission("renewals:convert");
  const canEditOpportunity = useHasPermission("opportunities:update");
  const canViewInvoices = useHasPermission("invoices:read");
  const [period, setPeriod] = useState<PipelinePeriodType>("MONTH");
  const [anchor, setAnchor] = useState<string | undefined>(undefined);
  const [source, setSource] = useState<PipelineSourceFilter>("ALL");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [search, setSearch] = useState("");
  const [targetOpen, setTargetOpen] = useState(false);
  const [editItem, setEditItem] = useState<PipelineItem | null>(null);
  const [invoiceItem, setInvoiceItem] = useState<PipelineItem | null>(null);
  const debouncedSearch = useDebouncedValue(search, 300);

  const params = {
    period,
    anchor,
    source,
    ownerUserId: ownerUserId || undefined,
    q: debouncedSearch || undefined,
    itemLimit: 200,
  };

  const dashboard = useQuery({
    queryKey: ["sales-pipeline", params],
    queryFn: () => getSalesPipeline(params),
  });
  const options = useQuery({
    queryKey: ["sales-pipeline", "form-options"],
    queryFn: getSalesPipelineOptions,
    staleTime: 5 * 60_000,
  });

  const summary = dashboard.data?.summary;
  const owners = options.data?.owners ?? [];
  const currency = summary?.baseCurrencyCode ?? "PKR";
  const error = dashboard.isError ? getApiErrorMessage(dashboard.error) : null;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["sales-pipeline"] });
  }

  function choosePeriod(next: PipelinePeriodType) {
    setPeriod(next);
    setAnchor(undefined);
  }

  return (
    <section className="mx-auto flex w-full max-w-[1500px] flex-col gap-6">
      <header className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-700 via-brand-500 to-emerald-400" />
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100 sm:flex">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                <path d="M4 19V5" />
                <path d="M4 19h16" />
                <path d="M7 15l3-4 3 2 4-6" />
                <path d="M17 7h3v3" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-brand-700">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-600" /> Sales / Forecast control
              </p>
              <h1 className="text-3xl font-bold tracking-tight text-slate-950">Sales Pipeline</h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-600">
                Compare weighted renewals and open opportunities against salesperson targets,
                then track the invoices and cash collected in the same period.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live forecast
                </span>
                {summary ? (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-600">
                    {summary.totals.itemCount} pipeline items
                  </span>
                ) : null}
                {summary?.totals.conversionMissingCount ? (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                    {summary.totals.conversionMissingCount} missing FX rate
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              className="h-11 gap-2 rounded-xl border-slate-200 px-4 text-sm font-semibold text-slate-600"
              onClick={refresh}
              disabled={dashboard.isFetching}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M21 12a9 9 0 1 1-3-6.7" />
                <path d="M21 3v6h-6" />
              </svg>
              Refresh
            </Button>
            {canManage ? (
              <Button
                className="h-11 gap-2 rounded-xl bg-brand-800 px-5 text-sm font-semibold shadow-lg shadow-brand-800/20 hover:bg-brand-900"
                onClick={() => setTargetOpen(true)}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d="M12 20V4" />
                  <path d="M5 11h14" />
                </svg>
                Set target
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="inline-flex w-full rounded-xl border border-slate-200 bg-slate-50 p-1 sm:w-auto">
            {(Object.keys(periodLabels) as PipelinePeriodType[]).map((value) => (
              <button
                key={value}
                type="button"
                className={`h-9 flex-1 rounded-lg px-4 text-sm font-semibold transition sm:flex-none ${
                  period === value
                    ? "bg-white text-brand-800 shadow-sm ring-1 ring-slate-200"
                    : "text-slate-500 hover:text-slate-800"
                }`}
                onClick={() => choosePeriod(value)}
              >
                {periodLabels[value]}
              </button>
            ))}
          </div>

          <div className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1 shadow-sm">
            <Button
              variant="ghost"
              aria-label="Previous period"
              className="h-8 w-8 shrink-0 rounded-lg px-0 text-slate-500"
              disabled={!summary}
              onClick={() => summary && setAnchor(summary.period.previousAnchor)}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </Button>
            <div className="min-w-[150px] text-center">
              <p className="text-sm font-semibold text-slate-900">{summary?.period.label ?? "Loading"}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {summary ? `${formatDate(summary.period.from)} to ${formatDate(summary.period.to)}` : ""}
              </p>
            </div>
            <Button
              variant="ghost"
              aria-label="Next period"
              className="h-8 w-8 shrink-0 rounded-lg px-0 text-slate-500"
              disabled={!summary}
              onClick={() => summary && setAnchor(summary.period.nextAnchor)}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M9 6l6 6-6 6" />
              </svg>
            </Button>
          </div>

          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search pipeline</span>
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
            </span>
            <Input
              className={`${controlClass} pl-10`}
              type="search"
              value={search}
              placeholder="Search account, product, owner, or reference"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div className="grid gap-2 sm:grid-cols-2 xl:w-[360px]">
            <select
              className={controlClass}
              aria-label="Pipeline source"
              value={source}
              onChange={(event) => setSource(event.target.value as PipelineSourceFilter)}
            >
              <option value="ALL">All sources</option>
              <option value="RENEWAL">Renewals</option>
              <option value="OPPORTUNITY">Opportunities</option>
            </select>
            {canManage ? (
              <select
                className={controlClass}
                aria-label="Salesperson"
                value={ownerUserId}
                onChange={(event) => setOwnerUserId(event.target.value)}
              >
                <option value="">All salespeople</option>
                {owners.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.firstName} {owner.lastName}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex h-11 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-500">
                My pipeline
              </div>
            )}
          </div>
        </div>
      </section>

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      ) : null}

      {dashboard.isLoading || !summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <MetricCard
              label="Weighted pipeline"
              value={formatMoney(summary.totals.weightedValueBase, currency)}
              detail={`${summary.totals.itemCount} open items`}
              tone="brand"
            />
            <MetricCard
              label="Open pipeline"
              value={formatMoney(summary.totals.pipelineValueBase, currency)}
              detail="Unweighted value"
              tone="sky"
            />
            <MetricCard
              label="Period target"
              value={summary.target.configured ? formatMoney(summary.target.targetBase, currency) : "Not set"}
              detail={summary.target.configured ? `${summary.target.coveragePercent.toFixed(1)}% covered` : "Set a salesperson target"}
              tone="slate"
            />
            <MetricCard
              label={gapLabel(summary.target.weightedGapBase)}
              value={signedMoney(summary.target.weightedGapBase, currency)}
              detail="Target vs weighted pipeline"
              tone={Number(summary.target.weightedGapBase) > 0 ? "rose" : "emerald"}
            />
            <MetricCard
              label="Invoiced"
              value={formatMoney(summary.totals.actualInvoicedBase, currency)}
              detail="Issued, non-void invoices"
              tone="emerald"
            />
            <MetricCard
              label="Collected"
              value={formatMoney(summary.totals.actualPaidBase, currency)}
              detail="Cash received in period"
              tone="amber"
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <ForecastChart summary={summary} currency={currency} />
            <TargetPanel
              summary={summary}
              currency={currency}
              canManage={canManage}
              onSetTarget={() => setTargetOpen(true)}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <PipelineTable
              summary={summary}
              currency={currency}
              canEditRenewal={canEditRenewal}
              canEditOpportunity={canEditOpportunity}
              canConvertRenewal={canConvertRenewal}
              canViewInvoices={canViewInvoices}
              onEdit={setEditItem}
              onInvoice={setInvoiceItem}
            />
            <ReminderPanel reminders={summary.reminders} />
          </div>

          <OwnerPanel summary={summary} currency={currency} />
        </>
      )}

      <TargetModal
        open={targetOpen}
        onClose={() => setTargetOpen(false)}
        summary={summary}
        targets={dashboard.data?.targets ?? []}
        owners={owners}
        selectedOwnerUserId={ownerUserId || undefined}
      />

      <EditItemModal
        item={editItem}
        onClose={() => setEditItem(null)}
        canEditRenewal={canEditRenewal}
        canEditOpportunity={canEditOpportunity}
      />

      <ConvertInvoiceModal
        item={invoiceItem}
        onClose={() => setInvoiceItem(null)}
        canViewInvoices={canViewInvoices}
      />
    </section>
  );
}

function MetricCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: Tone;
}) {
  const classes = toneClasses[tone];
  return (
    <article className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <span className={`absolute inset-x-0 top-0 h-1 ${classes.bar}`} />
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-950">{value}</p>
      <p className={`mt-2 text-xs font-medium ${classes.text}`}>{detail}</p>
    </article>
  );
}

function ForecastChart({
  summary,
  currency,
}: {
  summary: SalesPipelineSummary;
  currency: string;
}) {
  const months = summary.byMonth;
  const max = Math.max(
    1,
    ...months.flatMap((month) => [
      Number(month.pipelineBase),
      Number(month.weightedBase),
      Number(month.actualInvoicedBase),
    ]),
  );

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-950">Pipeline vs actual</h2>
          <p className="mt-1 text-sm text-slate-500">
            Weighted forecast, open value, and invoices issued across the selected period.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-400" /> Open
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-brand-600" /> Weighted
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Invoiced
          </span>
        </div>
      </div>

      <div className="mt-6 flex h-64 items-end gap-3 overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/70 px-4 pb-4 pt-5">
        {months.map((month) => {
          const openHeight = Math.max((Number(month.pipelineBase) / max) * 100, Number(month.pipelineBase) ? 4 : 0);
          const weightedHeight = Math.max((Number(month.weightedBase) / max) * 100, Number(month.weightedBase) ? 4 : 0);
          const actualHeight = Math.max(
            (Number(month.actualInvoicedBase) / max) * 100,
            Number(month.actualInvoicedBase) ? 4 : 0,
          );
          return (
            <div key={month.month} className="flex min-w-[56px] flex-1 flex-col items-center gap-2">
              <div className="flex h-48 w-full items-end justify-center gap-1">
                <div
                  className="w-full max-w-3 rounded-t bg-slate-300 transition-all"
                  style={{ height: `${openHeight}%` }}
                  title={`Open ${formatMoney(month.pipelineBase, currency)}`}
                />
                <div
                  className="w-full max-w-3 rounded-t bg-brand-600 transition-all"
                  style={{ height: `${weightedHeight}%` }}
                  title={`Weighted ${formatMoney(month.weightedBase, currency)}`}
                />
                <div
                  className="w-full max-w-3 rounded-t bg-emerald-500 transition-all"
                  style={{ height: `${actualHeight}%` }}
                  title={`Invoiced ${formatMoney(month.actualInvoicedBase, currency)}`}
                />
              </div>
              <p className="text-[11px] font-semibold text-slate-500">{month.label}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TargetPanel({
  summary,
  currency,
  canManage,
  onSetTarget,
}: {
  summary: SalesPipelineSummary;
  currency: string;
  canManage: boolean;
  onSetTarget: () => void;
}) {
  const target = Number(summary.target.targetBase);
  const coverage = Math.min(100, Math.max(0, summary.target.coveragePercent));
  const actualCoverage = target > 0 ? Math.min(100, (Number(summary.totals.actualInvoicedBase) / target) * 100) : 0;
  const gap = Number(summary.target.weightedGapBase);

  return (
    <section className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-950">Target coverage</h2>
          <p className="mt-1 text-sm text-slate-500">{summary.period.label}</p>
        </div>
        {canManage ? (
          <Button
            variant="secondary"
            className="h-9 rounded-lg border-slate-200 px-3 text-xs font-semibold text-slate-600"
            onClick={onSetTarget}
          >
            Edit
          </Button>
        ) : null}
      </div>

      {summary.target.configured ? (
        <>
          <div className="mt-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Coverage</p>
              <p className="mt-1 text-4xl font-bold tracking-tight text-slate-950">
                {summary.target.coveragePercent.toFixed(1)}%
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-bold ring-1 ring-inset ${
                gap > 0 ? toneClasses.rose.badge : toneClasses.emerald.badge
              }`}
            >
              {gapLabel(summary.target.weightedGapBase)}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-500">Weighted pipeline</span>
                <span className="tabular-nums text-slate-800">{formatMoney(summary.totals.weightedValueBase, currency)}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${coverage}%` }} />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-500">Invoiced against target</span>
                <span className="tabular-nums text-slate-800">{formatMoney(summary.totals.actualInvoicedBase, currency)}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${actualCoverage}%` }} />
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Target</p>
              <p className="mt-1 text-sm font-bold text-slate-900">{formatMoney(summary.target.targetBase, currency)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {gap > 0 ? "Still needed" : "Above target"}
              </p>
              <p className={`mt-1 text-sm font-bold ${gap > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                {formatMoney(String(Math.abs(gap)), currency)}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-slate-100 p-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Renewal book</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {formatMoney(summary.totals.renewalWeightedBase, currency)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Open deals</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {formatMoney(summary.totals.opportunityWeightedBase, currency)}
              </p>
            </div>
          </div>
        </>
      ) : (
        <div className="mt-5 flex flex-1 flex-col justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
          <p className="text-sm font-semibold text-slate-800">No target for this period</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {canManage
              ? "Set a target for each salesperson to see coverage, shortfall, and the gap to actual invoicing."
              : "Ask a sales manager to assign a target for this period."}
          </p>
          {canManage ? (
            <Button className="mx-auto mt-4 h-9 rounded-lg px-4 text-xs font-semibold" onClick={onSetTarget}>
              Set target
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function PipelineTable({
  summary,
  currency,
  canEditRenewal,
  canEditOpportunity,
  canConvertRenewal,
  canViewInvoices,
  onEdit,
  onInvoice,
}: {
  summary: SalesPipelineSummary;
  currency: string;
  canEditRenewal: boolean;
  canEditOpportunity: boolean;
  canConvertRenewal: boolean;
  canViewInvoices: boolean;
  onEdit: (item: PipelineItem) => void;
  onInvoice: (item: PipelineItem) => void;
}) {
  const items = summary.items;
  const showActions = canEditRenewal || canEditOpportunity || canConvertRenewal || canViewInvoices;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-950">Pipeline detail</h2>
          <p className="mt-1 text-sm text-slate-500">
            {items.length} shown of {summary.totals.itemCount} items, sorted by expected date.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {summary.bySource.map((source) => (
            <span
              key={source.source}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${
                source.source === "RENEWAL" ? toneClasses.emerald.badge : toneClasses.sky.badge
              }`}
            >
              {sourceLabels[source.source]} {source.count}
            </span>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="px-5 py-16 text-center">
          <p className="text-sm font-semibold text-slate-800">No pipeline items in this period</p>
          <p className="mt-1 text-xs text-slate-500">Try another period, source, or salesperson.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Account / item</th>
                <th className="px-3 py-3">Source</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3">Expected</th>
                <th className="px-3 py-3 text-right">Value</th>
                <th className="px-3 py-3 text-right">Weighted</th>
                <th className="px-5 py-3">Status</th>
                {showActions ? <th className="px-5 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const tone = itemStatusTone(item.status, item.source);
                return (
                  <tr key={`${item.source}-${item.id}`} className="align-top transition hover:bg-slate-50/70">
                    <td className="max-w-[320px] px-5 py-3">
                      <Link to={itemHref(item)} className="font-semibold text-slate-900 hover:text-brand-700">
                        {item.title}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {item.customerName} - {item.reference}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {item.productName ?? (item.billingCycle ? statusLabel(item.billingCycle) : "No product")}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${
                          item.source === "RENEWAL" ? toneClasses.emerald.badge : toneClasses.sky.badge
                        }`}
                      >
                        {sourceLabels[item.source]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">{item.ownerName}</td>
                    <td className="px-3 py-3">
                      <p className="text-xs font-semibold text-slate-700">{formatDate(item.expectedDate)}</p>
                      <p
                        className={`mt-0.5 text-[11px] font-semibold ${
                          item.daysUntil < 0
                            ? "text-rose-600"
                            : item.daysUntil <= 30
                              ? "text-amber-600"
                              : "text-slate-400"
                        }`}
                      >
                        {daysLabel(item.daysUntil)}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <p className="font-semibold tabular-nums text-slate-800">
                        {formatMoney(item.valueBase, currency)}
                      </p>
                      {item.currencyCode !== currency ? (
                        <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                          {formatMoney(item.value, item.currencyCode)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <p className="font-semibold tabular-nums text-slate-900">
                        {formatMoney(item.weightedValueBase, currency)}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-slate-400">
                        {item.probabilityPercent}% confidence
                      </p>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${toneClasses[tone].badge}`}
                      >
                        {statusLabel(item.status)}
                      </span>
                      {item.reminderDue ? (
                        <p className={`mt-1 text-[10px] font-bold ${item.daysUntil < 0 ? "text-rose-600" : "text-amber-600"}`}>
                          {item.daysUntil < 0 ? "Overdue" : "Notice due"}
                        </p>
                      ) : null}
                    </td>
                    {showActions ? (
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {item.source === "RENEWAL" && canEditRenewal ? (
                            <button
                              type="button"
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
                              onClick={() => onEdit(item)}
                            >
                              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                              Edit
                            </button>
                          ) : null}
                          {item.source === "OPPORTUNITY" && canEditOpportunity ? (
                            <button
                              type="button"
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
                              onClick={() => onEdit(item)}
                            >
                              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                              Edit
                            </button>
                          ) : null}
                          {item.source === "RENEWAL" && item.invoiceId && canViewInvoices ? (
                            <Link
                              to={`/invoices/${item.invoiceId}`}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
                            >
                              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                                <path d="M14 2v6h6" />
                                <path d="M8 13h8" />
                                <path d="M8 17h5" />
                              </svg>
                              Invoice
                            </Link>
                          ) : null}
                          {item.source === "RENEWAL" && !item.invoiceId && canConvertRenewal ? (
                            <button
                              type="button"
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 text-[11px] font-semibold text-brand-800 transition hover:bg-brand-100"
                              onClick={() => onInvoice(item)}
                            >
                              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                                <path d="M14 2v6h6" />
                                <path d="M12 18v-6" />
                                <path d="M9 15h6" />
                              </svg>
                              Create invoice
                            </button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ReminderPanel({ reminders }: { reminders: PipelineReminder[] }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-950">Renewal reminders</h2>
          <p className="mt-1 text-sm text-slate-500">Notice windows, overdue renewals, and due next actions.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
          {reminders.length}
        </span>
      </div>

      {reminders.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm font-semibold text-slate-800">No urgent reminders</p>
          <p className="mt-1 text-xs text-slate-500">Nothing is inside its notice window for this period.</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {reminders.map((reminder) => {
            const tone: Tone =
              reminder.reason === "RENEWAL_OVERDUE"
                ? "rose"
                : reminder.reason === "NEXT_ACTION"
                  ? "sky"
                  : "amber";
            return (
              <Link
                key={`${reminder.source}-${reminder.id}`}
                to={reminder.source === "RENEWAL" ? `/renewals/${reminder.id}` : `/opportunities/${reminder.id}`}
                className={`block rounded-xl border border-slate-100 p-3 transition hover:border-slate-200 ${toneClasses[tone].surface}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{reminder.title}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {reminder.customerName} - {reminder.ownerName}
                    </p>
                    {reminder.nextAction ? (
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{reminder.nextAction}</p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${toneClasses[tone].badge}`}
                  >
                    {daysLabel(reminder.daysUntil)}
                  </span>
                </div>
                <p className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {formatDate(reminder.dueDate)} - {statusLabel(reminder.reason)}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function OwnerPanel({ summary, currency }: { summary: SalesPipelineSummary; currency: string }) {
  const owners = summary.byOwner;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-slate-950">Salesperson performance</h2>
          <p className="mt-1 text-sm text-slate-500">Weighted pipeline, target coverage, and invoiced revenue.</p>
        </div>
      </div>
      {owners.length === 0 ? (
        <div className="px-5 py-10 text-center text-sm text-slate-500">No salesperson activity in this period.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Salesperson</th>
                <th className="px-3 py-3 text-right">Items</th>
                <th className="px-3 py-3 text-right">Open pipeline</th>
                <th className="px-3 py-3 text-right">Weighted</th>
                <th className="px-3 py-3 text-right">Target</th>
                <th className="px-3 py-3">Coverage</th>
                <th className="px-3 py-3 text-right">Invoiced</th>
                <th className="px-5 py-3 text-right">Target gap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {owners.map((owner) => {
                const coverage = Math.min(100, Math.max(0, owner.coveragePercent));
                const gap = Number(owner.gapBase);
                return (
                  <tr key={owner.ownerUserId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{owner.ownerName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{owner.ownerEmail}</p>
                    </td>
                    <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums text-slate-600">
                      {owner.pipelineCount}
                    </td>
                    <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums text-slate-700">
                      {formatMoney(owner.pipelineValueBase, currency)}
                    </td>
                    <td className="px-3 py-3 text-right text-xs font-bold tabular-nums text-slate-900">
                      {formatMoney(owner.weightedValueBase, currency)}
                    </td>
                    <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums text-slate-700">
                      {formatMoney(owner.targetBase, currency)}
                    </td>
                    <td className="min-w-[130px] px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-brand-600" style={{ width: `${coverage}%` }} />
                        </div>
                        <span className="text-[11px] font-bold tabular-nums text-slate-600">
                          {owner.coveragePercent.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right text-xs font-semibold tabular-nums text-emerald-700">
                      {formatMoney(owner.actualInvoicedBase, currency)}
                    </td>
                    <td
                      className={`px-5 py-3 text-right text-xs font-bold tabular-nums ${
                        gap > 0 ? "text-rose-700" : "text-emerald-700"
                      }`}
                    >
                      {signedMoney(owner.gapBase, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function EditItemModal({
  item,
  onClose,
  canEditRenewal,
  canEditOpportunity,
}: {
  item: PipelineItem | null;
  onClose: () => void;
  canEditRenewal: boolean;
  canEditOpportunity: boolean;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<RenewalStatus>("ACTIVE");
  const [expiryDate, setExpiryDate] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("0");
  const [noticeDays, setNoticeDays] = useState("30");
  const [autoRenew, setAutoRenew] = useState(false);
  const [stage, setStage] = useState<OpportunityStage>("NEW");
  const [probability, setProbability] = useState("0");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [estimatedValue, setEstimatedValue] = useState("0");
  const [nextAction, setNextAction] = useState("");
  const [nextActionDueAt, setNextActionDueAt] = useState("");
  const [formError, setFormError] = useState("");

  const allowed = item
    ? item.source === "RENEWAL"
      ? canEditRenewal
      : canEditOpportunity
    : false;

  const detail = useQuery<Renewal | Opportunity>({
    queryKey: ["sales-pipeline", "edit", item?.source ?? "NONE", item?.id ?? "NONE"],
    queryFn: () => {
      if (!item) throw new Error("Choose a pipeline item");
      return item.source === "RENEWAL" ? getRenewal(item.id) : getOpportunity(item.id);
    },
    enabled: Boolean(item && allowed),
  });

  const renewal = item?.source === "RENEWAL" ? (detail.data as Renewal | undefined) : undefined;
  const opportunity = item?.source === "OPPORTUNITY" ? (detail.data as Opportunity | undefined) : undefined;

  useEffect(() => {
    if (!item) return;
    setFormError("");
    if (item.source === "RENEWAL" && renewal) {
      setTitle(renewal.title);
      setStatus(renewal.status);
      setExpiryDate(renewal.expiryDate.slice(0, 10));
      setQuantity(renewal.quantity);
      setUnitPrice(renewal.unitPrice);
      setNoticeDays(String(renewal.noticeDays));
      setAutoRenew(renewal.autoRenew);
    }
    if (item.source === "OPPORTUNITY" && opportunity) {
      setTitle(opportunity.title);
      setStage(opportunity.stage);
      setProbability(String(opportunity.probabilityPercent));
      setExpectedCloseDate(opportunity.expectedCloseDate?.slice(0, 10) ?? "");
      setEstimatedValue(opportunity.estimatedValue);
      setNextAction(opportunity.nextAction ?? "");
      setNextActionDueAt(toDateTimeInput(opportunity.nextActionDueAt));
    }
  }, [item, renewal, opportunity]);

  const save = useMutation({
    mutationFn: async () => {
      if (!item) throw new Error("Choose a pipeline item");
      if (!title.trim()) throw new Error("Enter a title");
      if (item.source === "RENEWAL") {
        if (!renewal) throw new Error("Renewal is still loading");
        const parsedQuantity = Number(quantity);
        const parsedUnitPrice = Number(unitPrice);
        const parsedNoticeDays = Number(noticeDays);
        if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
          throw new Error("Enter a quantity greater than zero");
        }
        if (!Number.isFinite(parsedUnitPrice) || parsedUnitPrice < 0) {
          throw new Error("Enter a valid unit price");
        }
        if (!Number.isInteger(parsedNoticeDays) || parsedNoticeDays < 0 || parsedNoticeDays > 365) {
          throw new Error("Notice days must be between 0 and 365");
        }
        if (!expiryDate) throw new Error("Choose an expiry date");

        await updateRenewal(item.id, {
          title: title.trim(),
          ...(status !== renewal.status ? { status } : {}),
          expiryDate,
          quantity,
          unitPrice,
          noticeDays: parsedNoticeDays,
          autoRenew,
        });
        return;
      }

      if (!opportunity) throw new Error("Opportunity is still loading");
      const parsedValue = Number(estimatedValue);
      const parsedProbability = Number(probability);
      if (!Number.isFinite(parsedValue) || parsedValue < 0) {
        throw new Error("Enter a valid estimated value");
      }
      if (!Number.isInteger(parsedProbability) || parsedProbability < 0 || parsedProbability > 100) {
        throw new Error("Probability must be between 0 and 100");
      }

      await updateOpportunity(item.id, {
        title: title.trim(),
        estimatedValue,
        probabilityPercent: parsedProbability,
        expectedCloseDate: expectedCloseDate || null,
        nextAction: nextAction.trim() || null,
        nextActionDueAt: fromDateTimeInput(nextActionDueAt),
      });
      if (stage !== opportunity.stage) {
        await changeOpportunityStage(item.id, {
          stage,
          probabilityPercent: parsedProbability,
          expectedCloseDate: expectedCloseDate || undefined,
        });
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sales-pipeline"] }),
        queryClient.invalidateQueries({ queryKey: ["renewals"] }),
        queryClient.invalidateQueries({ queryKey: ["opportunities"] }),
      ]);
      onClose();
    },
    onError: (error) => setFormError(getApiErrorMessage(error)),
  });

  const renewalStatuses = renewal ? uniqueStatuses(renewal.status) : [];
  const terminalOpportunity = Boolean(opportunity && !OPEN_STAGES.includes(opportunity.stage));
  const computedValue =
    Number.isFinite(Number(quantity)) && Number.isFinite(Number(unitPrice))
      ? String(Number(quantity) * Number(unitPrice))
      : "0";

  return (
    <Modal
      open={Boolean(item)}
      title={item?.source === "RENEWAL" ? "Edit renewal" : "Edit opportunity"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" className="h-9 rounded-lg px-4 text-sm" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="h-9 rounded-lg px-4 text-sm"
            disabled={save.isPending || detail.isLoading || !detail.data}
            onClick={() => save.mutate()}
          >
            {save.isPending ? "Saving..." : "Save changes"}
          </Button>
        </>
      }
    >
      {!item ? null : detail.isLoading ? (
        <div className="space-y-3">
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-11 animate-pulse rounded-xl bg-slate-100" />
          </div>
        </div>
      ) : detail.isError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
          {getApiErrorMessage(detail.error)}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {sourceLabels[item.source]}
                </p>
                <p className="mt-1 truncate text-sm font-bold text-slate-900">{item.title}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {item.customerName} - {item.reference}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-inset ring-slate-200">
                {formatMoney(item.value, item.currencyCode)}
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-title">
              Title
            </label>
            <Input
              id="pipeline-edit-title"
              className="h-11 rounded-xl"
              value={title}
              maxLength={200}
              onChange={(event) => {
                setTitle(event.target.value);
                setFormError("");
              }}
            />
          </div>

          {item.source === "RENEWAL" && renewal ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-status">
                    Status
                  </label>
                  <select
                    id="pipeline-edit-status"
                    className={controlClass}
                    value={status}
                    onChange={(event) => setStatus(event.target.value as RenewalStatus)}
                  >
                    {renewalStatuses.map((value) => (
                      <option key={value} value={value}>
                        {statusLabel(value)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-expiry">
                    Expiry date
                  </label>
                  <Input
                    id="pipeline-edit-expiry"
                    className="h-11 rounded-xl"
                    type="date"
                    value={expiryDate}
                    onChange={(event) => setExpiryDate(event.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-quantity">
                    Quantity
                  </label>
                  <Input
                    id="pipeline-edit-quantity"
                    className="h-11 rounded-xl"
                    type="number"
                    min="0.0001"
                    step="0.0001"
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-price">
                    Unit price ({renewal.currencyCode})
                  </label>
                  <Input
                    id="pipeline-edit-price"
                    className="h-11 rounded-xl"
                    type="number"
                    min="0"
                    step="0.01"
                    value={unitPrice}
                    onChange={(event) => setUnitPrice(event.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-notice">
                    Notice days
                  </label>
                  <Input
                    id="pipeline-edit-notice"
                    className="h-11 rounded-xl"
                    type="number"
                    min="0"
                    max="365"
                    step="1"
                    value={noticeDays}
                    onChange={(event) => setNoticeDays(event.target.value)}
                  />
                </div>
                <label className="flex items-end gap-2 pb-2.5 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
                    checked={autoRenew}
                    onChange={(event) => setAutoRenew(event.target.checked)}
                  />
                  Auto-renew
                </label>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-brand-100 bg-brand-50/70 px-4 py-3">
                <span className="text-xs font-semibold text-brand-900">Contract value</span>
                <span className="text-sm font-bold tabular-nums text-brand-950">
                  {formatMoney(computedValue, renewal.currencyCode)}
                </span>
              </div>
            </>
          ) : null}

          {item.source === "OPPORTUNITY" && opportunity ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-stage">
                    Stage
                  </label>
                  {terminalOpportunity ? (
                    <div
                      id="pipeline-edit-stage"
                      className="flex h-11 items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700"
                    >
                      {stageLabel(opportunity.stage)}
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                        Closed
                      </span>
                    </div>
                  ) : (
                    <select
                      id="pipeline-edit-stage"
                      className={controlClass}
                      value={stage}
                      onChange={(event) => setStage(event.target.value as OpportunityStage)}
                    >
                      {OPEN_STAGES.map((value) => (
                        <option key={value} value={value}>
                          {stageLabel(value)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-probability">
                    Probability %
                  </label>
                  <Input
                    id="pipeline-edit-probability"
                    className="h-11 rounded-xl"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={probability}
                    onChange={(event) => setProbability(event.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-value">
                    Estimated value ({opportunity.currencyCode})
                  </label>
                  <Input
                    id="pipeline-edit-value"
                    className="h-11 rounded-xl"
                    type="number"
                    min="0"
                    step="0.01"
                    value={estimatedValue}
                    onChange={(event) => setEstimatedValue(event.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-close">
                    Expected close
                  </label>
                  <Input
                    id="pipeline-edit-close"
                    className="h-11 rounded-xl"
                    type="date"
                    value={expectedCloseDate}
                    onChange={(event) => setExpectedCloseDate(event.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-action">
                  Next action
                </label>
                <Input
                  id="pipeline-edit-action"
                  className="h-11 rounded-xl"
                  value={nextAction}
                  maxLength={500}
                  placeholder="Follow up on proposal, schedule technical review..."
                  onChange={(event) => setNextAction(event.target.value)}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-edit-action-date">
                  Next action due
                </label>
                <Input
                  id="pipeline-edit-action-date"
                  className="h-11 rounded-xl"
                  type="datetime-local"
                  value={nextActionDueAt}
                  onChange={(event) => setNextActionDueAt(event.target.value)}
                />
              </div>
            </>
          ) : null}

          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {formError}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function ConvertInvoiceModal({
  item,
  onClose,
  canViewInvoices,
}: {
  item: PipelineItem | null;
  onClose: () => void;
  canViewInvoices: boolean;
}) {
  const queryClient = useQueryClient();
  const [issueDate, setIssueDate] = useState(todayInput());
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [formError, setFormError] = useState("");
  const [result, setResult] = useState<RenewalInvoiceResult | null>(null);

  useEffect(() => {
    if (!item) return;
    setIssueDate(todayInput());
    setDueDate("");
    setNotes("");
    setTerms("");
    setFormError("");
    setResult(null);
  }, [item]);

  const convert = useMutation({
    mutationFn: () => {
      if (!item) throw new Error("Choose a renewal");
      if (!item.invoiceId && !issueDate) throw new Error("Choose an issue date");
      if (issueDate && dueDate && dueDate < issueDate) {
        throw new Error("The due date cannot be before the issue date");
      }
      return createRenewalInvoice(item.id, {
        issueDate,
        dueDate: dueDate || undefined,
        notes: notes.trim() || undefined,
        terms: terms.trim() || undefined,
      });
    },
    onSuccess: async (created) => {
      setResult(created);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sales-pipeline"] }),
        queryClient.invalidateQueries({ queryKey: ["renewals"] }),
        queryClient.invalidateQueries({ queryKey: ["invoices"] }),
      ]);
    },
    onError: (error) => setFormError(getApiErrorMessage(error)),
  });

  return (
    <Modal
      open={Boolean(item)}
      title={result ? "Draft invoice created" : "Create invoice from renewal"}
      onClose={onClose}
      footer={
        result ? (
          <>
            <Button variant="secondary" className="h-9 rounded-lg px-4 text-sm" onClick={onClose}>
              Close
            </Button>
            {canViewInvoices ? (
              <Link
                to={`/invoices/${result.invoice.id}`}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand-800 px-4 text-sm font-semibold text-white transition hover:bg-brand-900"
              >
                Open invoice
              </Link>
            ) : null}
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              className="h-9 rounded-lg px-4 text-sm"
              disabled={convert.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              className="h-9 rounded-lg px-4 text-sm"
              disabled={convert.isPending || !item}
              onClick={() => convert.mutate()}
            >
              {convert.isPending ? "Creating..." : "Create draft invoice"}
            </Button>
          </>
        )
      }
    >
      {!item ? null : result ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-bold text-emerald-950">
                  {result.invoice.invoiceNumber} is ready for review
                </p>
                <p className="mt-1 text-xs leading-5 text-emerald-800">
                  A draft invoice was created and linked to this renewal. Send it from the invoice workspace
                  to move it into actual invoiced revenue.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Customer</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{item.customerName}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Amount</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">
                {formatMoney(result.invoice.total, result.invoice.currencyCode || item.currencyCode)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{statusLabel(result.invoice.status)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Renewal</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{item.reference}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Renewal</p>
                <p className="mt-1 text-sm font-bold text-brand-950">{item.title}</p>
                <p className="mt-0.5 truncate text-xs text-brand-800">
                  {item.customerName} - {item.reference}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold tabular-nums text-brand-800 ring-1 ring-inset ring-brand-200">
                {formatMoney(item.value, item.currencyCode)}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-brand-100 pt-3 text-xs">
              <div>
                <p className="font-semibold text-brand-700">Owner</p>
                <p className="mt-0.5 font-medium text-brand-950">{item.ownerName}</p>
              </div>
              <div>
                <p className="font-semibold text-brand-700">Expires</p>
                <p className="mt-0.5 font-medium text-brand-950">{formatDate(item.expectedDate)}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            This creates a <span className="font-bold">draft invoice</span> with one line from the renewal
            quantity and unit price. Review it in the invoice workspace before sending. Invoiced revenue
            updates once the invoice is sent.
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-invoice-issue">
                Issue date
              </label>
              <Input
                id="pipeline-invoice-issue"
                className="h-11 rounded-xl"
                type="date"
                value={issueDate}
                onChange={(event) => {
                  setIssueDate(event.target.value);
                  setFormError("");
                }}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-invoice-due">
                Due date
              </label>
              <Input
                id="pipeline-invoice-due"
                className="h-11 rounded-xl"
                type="date"
                value={dueDate}
                min={issueDate}
                onChange={(event) => {
                  setDueDate(event.target.value);
                  setFormError("");
                }}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-invoice-notes">
              Invoice notes
            </label>
            <textarea
              id="pipeline-invoice-notes"
              className="min-h-20 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50"
              value={notes}
              maxLength={4000}
              placeholder={`Generated from renewal ${item.reference}`}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-invoice-terms">
              Terms
            </label>
            <textarea
              id="pipeline-invoice-terms"
              className="min-h-16 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 shadow-sm transition placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-50"
              value={terms}
              maxLength={4000}
              placeholder="Payment terms shown on the invoice"
              onChange={(event) => setTerms(event.target.value)}
            />
          </div>

          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {formError}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function TargetModal({
  open,
  onClose,
  summary,
  targets,
  owners,
  selectedOwnerUserId,
}: {
  open: boolean;
  onClose: () => void;
  summary: SalesPipelineSummary | undefined;
  targets: PipelineTarget[];
  owners: PipelineOwner[];
  selectedOwnerUserId?: string;
}) {
  const queryClient = useQueryClient();
  const [ownerUserId, setOwnerUserId] = useState("");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState("");

  const activeOwner = ownerUserId || selectedOwnerUserId || owners[0]?.id || "";
  const existing = summary
    ? targets.find(
        (target) =>
          target.ownerUserId === activeOwner &&
          target.periodType === summary.period.periodType &&
          target.periodYear === summary.period.year &&
          target.periodNumber === summary.period.number,
      )
    : undefined;

  useEffect(() => {
    if (!open) return;
    const initialOwner = selectedOwnerUserId || owners[0]?.id || "";
    setOwnerUserId(initialOwner);
    const match = summary
      ? targets.find(
          (target) =>
            target.ownerUserId === initialOwner &&
            target.periodType === summary.period.periodType &&
            target.periodYear === summary.period.year &&
            target.periodNumber === summary.period.number,
        )
      : undefined;
    setAmount(match?.targetAmount ?? "");
    setFormError("");
  }, [open, owners, selectedOwnerUserId, summary, targets]);

  useEffect(() => {
    if (!open) return;
    setAmount(existing?.targetAmount ?? "");
    setFormError("");
  }, [open, existing?.id, existing?.targetAmount]);

  const save = useMutation({
    mutationFn: () => {
      if (!summary) {
        throw new Error("Period is not loaded");
      }
      const parsed = Number(amount);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error("Enter a valid non-negative target amount");
      }
      if (!activeOwner) {
        throw new Error("Choose a salesperson");
      }
      return saveSalesTarget({
        ownerUserId: activeOwner,
        periodType: summary.period.periodType,
        periodYear: summary.period.year,
        periodNumber: summary.period.number,
        targetAmount: amount,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-pipeline"] });
      onClose();
    },
    onError: (error) => setFormError(getApiErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteSalesTarget(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-pipeline"] });
      onClose();
    },
    onError: (error) => setFormError(getApiErrorMessage(error)),
  });

  const owner = owners.find((item) => item.id === activeOwner);
  const busy = save.isPending || remove.isPending;

  return (
    <Modal
      open={open}
      title="Set sales target"
      onClose={onClose}
      footer={
        <>
          {existing ? (
            <Button
              variant="secondary"
              className="mr-auto h-9 rounded-lg border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              disabled={busy}
              onClick={() => remove.mutate(existing.id)}
            >
              Remove target
            </Button>
          ) : null}
          <Button variant="secondary" className="h-9 rounded-lg px-4 text-sm" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button className="h-9 rounded-lg px-4 text-sm" disabled={busy || !activeOwner || !summary} onClick={() => save.mutate()}>
            {save.isPending ? "Saving..." : "Save target"}
          </Button>
        </>
      }
    >
      {summary ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Period</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{summary.period.label}</p>
            <p className="text-xs text-slate-500">
              {formatDate(summary.period.from)} to {formatDate(summary.period.to)}
            </p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-target-owner">
              Salesperson
            </label>
            <select
              id="pipeline-target-owner"
              className={controlClass}
              value={activeOwner}
              onChange={(event) => setOwnerUserId(event.target.value)}
            >
              {owners.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.firstName} {item.lastName}
                </option>
              ))}
            </select>
            {owner ? <p className="mt-1 text-xs text-slate-500">{owner.email}</p> : null}
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pipeline-target-amount">
              Target amount ({summary.baseCurrencyCode})
            </label>
            <Input
              id="pipeline-target-amount"
              className="h-11 rounded-xl"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              placeholder="0.00"
              onChange={(event) => {
                setAmount(event.target.value);
                setFormError("");
              }}
            />
            <p className="mt-1 text-xs text-slate-500">
              Stored in the organization base currency. Weighted pipeline coverage updates immediately.
            </p>
          </div>
          {existing ? (
            <div className="rounded-xl border border-brand-100 bg-brand-50/70 p-3 text-xs text-brand-900">
              Current target: {formatMoney(existing.targetAmount, summary.baseCurrencyCode)}
            </div>
          ) : null}
          {formError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {formError}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-slate-500">Load a period before setting a target.</p>
      )}
    </Modal>
  );
}
