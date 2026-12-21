import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { INVOICE_SALE_CATEGORIES } from "@/features/invoices/api.ts";
import { formatMoney } from "@/features/sales/shared.tsx";
import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";

export interface SalesSummaryReport {
  totals: {
    invoiceCount: number;
    quotesCount: number;
    ordersCount: number;
    totalInvoicedBase: number;
    totalPaid: number;
    outstandingBase: number;
    pipelineValueBase: number;
    openOpportunitiesCount: number;
  };
  bySaleCategory: Array<{ code: string; count: number; totalBase: number }>;
  byCurrency: Array<{ currencyCode: string; count: number; total: number }>;
  monthlyRevenue: Array<{ month: string; totalBase: number }>;
  resellerPerformance: Array<{
    id: string;
    resellerNumber: string;
    displayName: string;
    status: string;
    customerCount: number;
    invoiceCount: number;
    revenueBase: number;
    commissionPercent: number;
    estimatedReward: number;
    rewardTier: string;
  }>;
  renewalSummary: {
    totalCount: number;
    expiringSoon30d: number;
    totalAnnualValue: number;
  };
}

export interface FinanceSummaryReport {
  accountsReceivable: number;
  overdueReceivable: number;
  accountsPayable: number;
  overduePayable: number;
  taxSubmittedCount: number;
  taxPendingCount: number;
  totalExpenses: number;
  whtExpensesTotal: number;
  totalBankBalance: number;
  bankAccounts: Array<{ id: string; accountName: string; bankName: string | null; currencyCode: string; currentBalance: number }>;
}

export interface InventorySummaryReport {
  totalProducts: number;
  stockedCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalValuation: number;
  purchaseOrdersCount: number;
  purchaseOrdersValue: number;
  lowStockItems: Array<{ id: string; code: string; name: string; available: number; reorderPoint: number }>;
}

export async function getSalesSummaryReport(): Promise<SalesSummaryReport> {
  const res = await http.get<ApiSuccess<SalesSummaryReport>>("/api/v1/reports/sales-summary");
  if (!res.data.data) throw new Error("Empty report response");
  return res.data.data;
}

export async function getFinanceSummaryReport(): Promise<FinanceSummaryReport> {
  const res = await http.get<ApiSuccess<FinanceSummaryReport>>("/api/v1/reports/finance-summary");
  if (!res.data.data) throw new Error("Empty finance report response");
  return res.data.data;
}

export async function getInventorySummaryReport(): Promise<InventorySummaryReport> {
  const res = await http.get<ApiSuccess<InventorySummaryReport>>("/api/v1/reports/inventory-summary");
  if (!res.data.data) throw new Error("Empty inventory report response");
  return res.data.data;
}

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState<"sales" | "finance" | "inventory">("sales");
  const report = useQuery({ queryKey: ["reports", "sales-summary"], queryFn: getSalesSummaryReport });
  const financeReport = useQuery({
    queryKey: ["reports", "finance-summary"],
    queryFn: getFinanceSummaryReport,
    enabled: activeTab === "finance",
  });
  const inventoryReport = useQuery({
    queryKey: ["reports", "inventory-summary"],
    queryFn: getInventorySummaryReport,
    enabled: activeTab === "inventory",
  });

  function exportReport() {
    const payload =
      activeTab === "sales" ? report.data : activeTab === "finance" ? financeReport.data : inventoryReport.data;
    if (!payload) return;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `itcs-erp-${activeTab}-report.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const data = report.data;
  const catNames = new Map<string, string>(INVOICE_SALE_CATEGORIES.map((c) => [c.code, c.name]));
  const maxCategoryTotal = Math.max(1, ...(data?.bySaleCategory ?? []).map((c) => c.totalBase));
  const maxMonthlyTotal = Math.max(1, ...(data?.monthlyRevenue ?? []).map((m) => m.totalBase));

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-brand-800">
            Executive Intelligence Suite
          </span>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Enterprise Reports &amp; Analytics</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time visibility across Sales (CINV), Reseller Rewards, Finance AR/AP, Tax Compliance, and Inventory.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            to="/sales-pipeline"
          >
            Sales Pipeline
          </Link>
          <Link
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            to="/renewals"
          >
            Renewals Forecast
          </Link>
          <button
            type="button"
            onClick={exportReport}
            className="inline-flex h-9 items-center rounded-lg bg-brand-800 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-brand-900"
          >
            Export JSON
          </button>
        </div>
      </header>

      <div className="inline-flex w-fit flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
        {(
          [
            { id: "sales", label: "Sales & Revenue" },
            { id: "finance", label: "Finance, Tax & AR/AP" },
            { id: "inventory", label: "Inventory & Purchasing" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              activeTab === tab.id
                ? "bg-white text-slate-950 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "sales" && data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Invoiced (PKR)</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{formatMoney(data.totals.totalInvoicedBase, "PKR")}</p>
              <p className="mt-1 text-xs text-slate-500">{data.totals.invoiceCount} Invoices · {data.totals.ordersCount} Orders</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Collected / Paid</p>
              <p className="mt-2 text-2xl font-bold text-emerald-700">{formatMoney(data.totals.totalPaid, "PKR")}</p>
              <p className="mt-1 text-xs text-amber-700">Outstanding: {formatMoney(data.totals.outstandingBase, "PKR")}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active Pipeline</p>
              <p className="mt-2 text-2xl font-bold text-indigo-700">{formatMoney(data.totals.pipelineValueBase, "PKR")}</p>
              <p className="mt-1 text-xs text-slate-500">{data.totals.openOpportunitiesCount} Open Opportunities</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Annual Renewals</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{formatMoney(data.renewalSummary.totalAnnualValue, "PKR")}</p>
              <p className="mt-1 text-xs text-rose-600">{data.renewalSummary.expiringSoon30d} Expiring within 30d</p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-4 text-sm font-semibold text-slate-900">Revenue by Sale Category (CINV)</h2>
              {data.bySaleCategory.length === 0 ? (
                <p className="text-sm text-slate-500">No categorized invoices yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.bySaleCategory.map((cat) => (
                    <div key={cat.code} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {cat.code} — {catNames.get(cat.code) ?? cat.code} ({cat.count})
                        </span>
                        <span className="font-semibold text-slate-900">{formatMoney(cat.totalBase, "PKR")}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-brand-700"
                          style={{ width: `${Math.max(4, (cat.totalBase / maxCategoryTotal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-4 text-sm font-semibold text-slate-900">Monthly Revenue Trend (Last 6 Months)</h2>
              {data.monthlyRevenue.length === 0 ? (
                <p className="text-sm text-slate-500">No monthly revenue data yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.monthlyRevenue.map((m) => (
                    <div key={m.month} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700">{m.month}</span>
                        <span className="font-semibold text-slate-900">{formatMoney(m.totalBase, "PKR")}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${Math.max(4, (m.totalBase / maxMonthlyTotal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Reseller Performance &amp; Reward Tiers</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Reseller</th>
                    <th className="py-2">Tier</th>
                    <th className="py-2 text-right">Invoices</th>
                    <th className="py-2 text-right">Revenue (PKR)</th>
                    <th className="py-2 text-right">Est. Reward</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.resellerPerformance.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 font-medium text-slate-900">{r.displayName}</td>
                      <td className="py-2.5">
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {r.rewardTier}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">{r.invoiceCount}</td>
                      <td className="py-2.5 text-right font-medium">{formatMoney(r.revenueBase, "PKR")}</td>
                      <td className="py-2.5 text-right font-semibold text-emerald-700">
                        {formatMoney(r.estimatedReward, "PKR")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === "finance" && financeReport.data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Accounts Receivable (AR)</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">
                {formatMoney(financeReport.data.accountsReceivable, "PKR")}
              </p>
              <p className="mt-1 text-xs text-rose-600">
                Overdue: {formatMoney(financeReport.data.overdueReceivable, "PKR")}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Accounts Payable (AP)</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">
                {formatMoney(financeReport.data.accountsPayable, "PKR")}
              </p>
              <p className="mt-1 text-xs text-rose-600">
                Overdue: {formatMoney(financeReport.data.overduePayable, "PKR")}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sales Tax Compliance</p>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                {financeReport.data.taxSubmittedCount} Submitted
              </p>
              <p className="mt-1 text-xs text-amber-700">{financeReport.data.taxPendingCount} Not Submitted</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Bank Balance</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">
                {formatMoney(financeReport.data.totalBankBalance, "PKR")}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Expenses: {formatMoney(financeReport.data.totalExpenses, "PKR")}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Active Bank Accounts</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Account</th>
                    <th className="py-2">Bank</th>
                    <th className="py-2">Currency</th>
                    <th className="py-2 text-right">Current Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {financeReport.data.bankAccounts.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 font-medium text-slate-900">{b.accountName}</td>
                      <td className="py-2.5 text-slate-600">{b.bankName ?? "—"}</td>
                      <td className="py-2.5 font-mono text-xs">{b.currencyCode}</td>
                      <td className="py-2.5 text-right font-semibold text-slate-900">
                        {formatMoney(b.currentBalance, b.currencyCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === "inventory" && inventoryReport.data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stocked Products</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{inventoryReport.data.stockedCount}</p>
              <p className="mt-1 text-xs text-slate-500">Total Catalog: {inventoryReport.data.totalProducts}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Inventory Valuation</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">
                {formatMoney(inventoryReport.data.totalValuation, "PKR")}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Low / Out of Stock</p>
              <p className="mt-2 text-2xl font-bold text-amber-700">{inventoryReport.data.lowStockCount}</p>
              <p className="mt-1 text-xs text-rose-600">{inventoryReport.data.outOfStockCount} Out of Stock</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Purchase Orders</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{inventoryReport.data.purchaseOrdersCount}</p>
              <p className="mt-1 text-xs text-slate-500">
                Value: {formatMoney(inventoryReport.data.purchaseOrdersValue, "PKR")}
              </p>
            </div>
          </div>

          {inventoryReport.data.lowStockItems.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Low Stock Alert Items</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Code</th>
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Available</th>
                      <th className="py-2 text-right">Reorder Point</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inventoryReport.data.lowStockItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 font-mono text-xs">{item.code}</td>
                        <td className="py-2.5 font-medium text-slate-900">{item.name}</td>
                        <td className="py-2.5 text-right font-semibold text-rose-600">{item.available}</td>
                        <td className="py-2.5 text-right text-slate-600">{item.reorderPoint}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
