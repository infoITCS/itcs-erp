import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";

export interface ErpNotificationItem {
  id: string;
  category: "RENEWAL" | "FINANCE" | "SALES" | "PURCHASING" | "TASK" | "INVENTORY";
  severity: "CRITICAL" | "WARNING" | "INFO";
  title: string;
  message: string;
  link: string;
  createdAt: string;
}

async function fetchNotifications(): Promise<ErpNotificationItem[]> {
  const res = await http.get<ApiSuccess<ErpNotificationItem[]>>("/api/v1/notifications");
  return res.data.data ?? [];
}

const SEVERITY_STYLES: Record<ErpNotificationItem["severity"], { badge: string; border: string }> = {
  CRITICAL: {
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    border: "border-l-4 border-l-rose-500",
  },
  WARNING: {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    border: "border-l-4 border-l-amber-500",
  },
  INFO: {
    badge: "bg-sky-100 text-sky-800 border-sky-200",
    border: "border-l-4 border-l-sky-500",
  },
};

export default function NotificationsPage() {
  const [category, setCategory] = useState<"ALL" | ErpNotificationItem["category"]>("ALL");
  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("itcs_dismissed_notifications") ?? "[]");
    } catch {
      return [];
    }
  });

  const query = useQuery({
    queryKey: ["notifications", "list"],
    queryFn: fetchNotifications,
  });

  function dismiss(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    localStorage.setItem("itcs_dismissed_notifications", JSON.stringify(next));
  }

  function clearDismissed() {
    setDismissed([]);
    localStorage.removeItem("itcs_dismissed_notifications");
  }

  const activeAll = (query.data ?? []).filter((item) => !dismissed.includes(item.id));
  const items = activeAll.filter((item) => category === "ALL" || item.category === category);
  const criticalCount = activeAll.filter((i) => i.severity === "CRITICAL").length;
  const warningCount = activeAll.filter((i) => i.severity === "WARNING").length;
  const infoCount = activeAll.filter((i) => i.severity === "INFO").length;

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-brand-800">
            Command &amp; Alert Center
          </span>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">ERP Notifications &amp; Alerts</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time operational alerts for expiring renewals, overdue invoices, pending sales tax, tasks, and low stock.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dismissed.length > 0 ? (
            <button
              type="button"
              onClick={clearDismissed}
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Restore Dismissed ({dismissed.length})
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => query.refetch()}
            className="inline-flex h-9 items-center rounded-lg bg-brand-800 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-brand-900"
          >
            Refresh Alerts
          </button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Active</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{activeAll.length}</p>
        </div>
        <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Critical</p>
          <p className="mt-1 text-2xl font-bold text-rose-700">{criticalCount}</p>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Warnings</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{warningCount}</p>
        </div>
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Informational</p>
          <p className="mt-1 text-2xl font-bold text-sky-700">{infoCount}</p>
        </div>
      </div>

      <div className="inline-flex w-fit flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
        {(["ALL", "RENEWAL", "FINANCE", "SALES", "PURCHASING", "TASK", "INVENTORY"] as const).map((cat) => {
          const count = cat === "ALL" ? activeAll.length : activeAll.filter((i) => i.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                category === cat ? "bg-white text-slate-950 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {cat === "ALL" ? "All Alerts" : cat} ({count})
            </button>
          );
        })}
      </div>

      {query.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading live ERP notifications...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          All clear — no active alerts in this category.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const style = SEVERITY_STYLES[item.severity];
            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:shadow-md sm:flex-row sm:items-center ${style.border}`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
                    >
                      {item.severity}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {item.category}
                    </span>
                    <span className="text-[11px] text-slate-400">{item.createdAt.slice(0, 10)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-600">{item.message}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to={item.link}
                    className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => dismiss(item.id)}
                    className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
