import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/Button.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { accountingKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import { getAccountingDashboard, reconcileBankTransaction } from "./api.ts";
import {
  AccountTypeBadge,
  AccountingShell,
  DirectionBadge,
  JournalViewerModal,
  invalidateAccounting,
  useAccountingPermissions,
} from "./shared.tsx";
import { ACCOUNT_TYPE_LABELS, ACCOUNT_TYPES, type AccountTypeValue } from "./types.ts";

function monthLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export default function AccountingDashboardPage() {
  const queryClient = useQueryClient();
  const { canCreate, canUpdate, canManage } = useAccountingPermissions();
  const canReconcile = canUpdate || canManage;
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const dashboard = useQuery({
    queryKey: accountingKeys.dashboard(),
    queryFn: getAccountingDashboard,
  });

  const reconcileMutation = useMutation({
    mutationFn: (id: string) => reconcileBankTransaction(id),
    onSuccess: () => {
      setReconcilingId(null);
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => {
      setReconcilingId(null);
      setActionError(getApiErrorMessage(err));
    },
  });

  const data = dashboard.data;
  const currency = data?.currencyCode ?? "PKR";

  const bankBalNum = Number(data?.totals.bankBalance ?? 0);
  const cashBalNum = Number(data?.totals.cashBalance ?? 0);
  const totalLiquidity = bankBalNum + cashBalNum;
  const monthlyInflows =
    Number(data?.totals.depositsThisMonth ?? 0) + Number(data?.totals.receiptsThisMonth ?? 0);

  const chartData = (data?.monthly ?? []).map((row) => ({
    label: monthLabel(row.month),
    debits: Number(row.debits),
    credits: Number(row.credits),
  }));

  const typeTotals = ACCOUNT_TYPES.map((type) => {
    const matching = (data?.accountBalances ?? []).filter((a) => a.accountType === type);
    const total = matching.reduce((sum, a) => sum + Number(a.balance), 0);
    return { type, count: matching.length, total };
  });

  return (
    <AccountingShell
      title="Accounting Dashboard"
      description="Real-time treasury liquidity, bank reconciliation posture, general ledger cashflow, and trial balances."
      actions={
        canCreate ? (
          <>
            <Link
              to="/accounting/transactions?new=1"
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              + Journal Entry
            </Link>
            <Link
              to="/accounting/deposits?new=1"
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              + Bank Deposit
            </Link>
            <Link
              to="/accounting/receipts?new=1"
              className="inline-flex h-9 items-center rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              + New Receipt
            </Link>
          </>
        ) : null
      }
    >
      {dashboard.isError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {getApiErrorMessage(dashboard.error)}
        </div>
      ) : null}

      {actionError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {actionError}
        </div>
      ) : null}

      {/* Executive Treasury KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="absolute inset-x-0 top-0 h-1 bg-slate-900" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Cash &amp; Bank</p>
          <p className="mt-2 truncate text-2xl font-black tracking-tight text-slate-950">
            {formatMoney(totalLiquidity, currency)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Bank: <strong className="text-slate-700">{formatMoney(bankBalNum, currency)}</strong> · Cash:{" "}
            <strong className="text-slate-700">{formatMoney(cashBalNum, currency)}</strong>
          </p>
        </div>

        <Link
          to="/accounting/bank-activity"
          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-sky-600" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bank Accounts</p>
          <p className="mt-2 truncate text-2xl font-black tracking-tight text-slate-950">
            {formatMoney(bankBalNum, currency)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            {(data?.bankAccounts ?? []).length} active connected bank account(s)
          </p>
        </Link>

        <Link
          to="/accounting/bank-activity?status=PENDING"
          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pending Reconciliation</p>
          <p className="mt-2 text-2xl font-black tracking-tight text-slate-950">
            {data?.totals.pendingTransactions ?? 0}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">Unreconciled bank feed movements</p>
        </Link>

        <Link
          to="/accounting/deposits"
          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Monthly Inflows</p>
          <p className="mt-2 truncate text-2xl font-black tracking-tight text-slate-950">
            {formatMoney(monthlyInflows, currency)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Deposits: <strong>{formatMoney(data?.totals.depositsThisMonth ?? 0, currency)}</strong> · Receipts:{" "}
            <strong>{formatMoney(data?.totals.receiptsThisMonth ?? 0, currency)}</strong>
          </p>
        </Link>

        <Link
          to="/accounting/transactions"
          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow"
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-indigo-600" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Posted GL Journals</p>
          <p className="mt-2 text-2xl font-black tracking-tight text-slate-950">
            {data?.totals.postedJournals ?? 0}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Transfers this month: <strong>{formatMoney(data?.totals.transfersThisMonth ?? 0, currency)}</strong>
          </p>
        </Link>
      </div>

      {/* Main Analytics + Bank Accounts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Ledger Monthly Cashflow Chart */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">General Ledger Volume (12 Months)</h2>
              <p className="text-xs text-slate-500">Monthly posted journal debits vs credits ({currency})</p>
            </div>
            <Link
              to="/accounting/transactions"
              className="text-xs font-semibold text-brand-800 hover:underline"
            >
              View Ledger →
            </Link>
          </div>

          {dashboard.isLoading ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              Loading ledger analytics…
            </div>
          ) : chartData.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center">
              <p className="text-sm font-semibold text-slate-700">No posted ledger entries yet</p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Post a Journal Entry, Bank Deposit, Transfer, or Receipt to see monthly general ledger activity here.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="acctDebitsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0f172a" stopOpacity={0.2} />
                      <stop offset="100%" stopColor="#0f172a" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="acctCreditsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="4 6" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={54}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v) => compactNumber(Number(v))}
                  />
                  <Tooltip
                    formatter={(value) => formatMoney(Number(value), currency)}
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid #e2e8f0",
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="debits"
                    name="Debits"
                    stroke="#0f172a"
                    strokeWidth={2}
                    fill="url(#acctDebitsGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="credits"
                    name="Credits"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#acctCreditsGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Connected Bank Accounts Card */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Connected Bank Accounts</h2>
              <p className="text-xs text-slate-500">Live GL-backed treasury balances</p>
            </div>
            <Link to="/accounting/bank-activity" className="text-xs font-semibold text-brand-800 hover:underline">
              Manage
            </Link>
          </div>

          <div className="flex-1 space-y-2.5">
            {(data?.bankAccounts ?? []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                No bank accounts configured yet.
              </div>
            ) : (
              (data?.bankAccounts ?? []).map((bank) => (
                <div
                  key={bank.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 transition hover:border-slate-300 hover:bg-white"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">{bank.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {bank.bankName} · <span className="font-mono">{bank.accountNumber}</span>
                      </p>
                    </div>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                      GL {bank.glAccountCode}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/70 pt-2">
                    <span className="text-sm font-black tracking-tight text-slate-950">
                      {formatMoney(bank.balance, bank.currencyCode)}
                    </span>
                    <div className="flex gap-2 text-[11px] font-semibold">
                      <Link
                        to={`/accounting/bank-activity?bankAccountId=${bank.id}`}
                        className="text-brand-800 hover:underline"
                      >
                        Feed
                      </Link>
                      {canCreate ? (
                        <Link
                          to={`/accounting/deposits?bankAccountId=${bank.id}&new=1`}
                          className="text-emerald-700 hover:underline"
                        >
                          Deposit
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent Bank Activity + Account Class Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Recent Bank Activity */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Bank Activity</h2>
              <p className="text-xs text-slate-500">Latest bank account movements &amp; reconciliation status</p>
            </div>
            <Link to="/accounting/bank-activity" className="text-xs font-semibold text-brand-800 hover:underline">
              All Activity →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Bank &amp; Description</th>
                  <th className="px-4 py-2.5 font-semibold">Direction</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.recentActivity ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                      No recent bank activity recorded. Post a Deposit, Transfer, or Receipt to see live movements.
                    </td>
                  </tr>
                ) : (
                  (data?.recentActivity ?? []).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                        {formatDate(tx.transactionDate)}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900">{tx.description}</p>
                        <p className="text-[11px] text-slate-500">
                          {tx.bankAccountName}
                          {tx.reference ? ` · Ref: ${tx.reference}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-2.5">
                        <DirectionBadge direction={tx.direction} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {formatMoney(tx.amount, currency)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusPill status={tx.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {tx.journalEntryId ? (
                            <button
                              type="button"
                              onClick={() => setSelectedJournalId(tx.journalEntryId)}
                              className="rounded px-2 py-1 text-[11px] font-semibold text-brand-800 hover:bg-brand-50"
                            >
                              {tx.journalNumber ?? "Journal"}
                            </button>
                          ) : null}
                          {tx.status === "PENDING" && canReconcile ? (
                            <Button
                              variant="secondary"
                              className="h-7 px-2.5 text-[11px]"
                              disabled={reconcilingId === tx.id}
                              onClick={() => {
                                setReconcilingId(tx.id);
                                reconcileMutation.mutate(tx.id);
                              }}
                            >
                              {reconcilingId === tx.id ? "Saving…" : "Reconcile"}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Account Balances Rollup */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Ledger Balances by Class</h2>
              <p className="text-xs text-slate-500">Chart of Accounts summary</p>
            </div>
            <Link to="/accounting/accounts" className="text-xs font-semibold text-brand-800 hover:underline">
              Full COA →
            </Link>
          </div>
          <div className="divide-y divide-slate-100 p-4">
            {typeTotals.map((item) => (
              <Link
                key={item.type}
                to={`/accounting/accounts?type=${item.type}`}
                className="flex items-center justify-between rounded-lg px-2 py-2.5 transition hover:bg-slate-50"
              >
                <div className="flex items-center gap-2.5">
                  <AccountTypeBadge type={item.type as AccountTypeValue} />
                  <span className="text-xs text-slate-500">{item.count} accts</span>
                </div>
                <span className="font-mono text-xs font-bold text-slate-900">
                  {formatMoney(item.total, currency)}
                </span>
              </Link>
            ))}
          </div>

          {/* Top Active Accounts */}
          <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Key General Ledger Accounts
            </p>
            <div className="space-y-1.5 text-xs">
              {(data?.accountBalances ?? []).slice(0, 6).map((acc) => (
                <div key={acc.code} className="flex items-center justify-between">
                  <span className="truncate text-slate-700">
                    <span className="font-mono text-[11px] text-slate-500">{acc.code}</span>{" "}
                    {ACCOUNT_TYPE_LABELS[acc.accountType] ? acc.name : acc.name}
                  </span>
                  <span className="ml-2 shrink-0 font-mono font-semibold text-slate-900">
                    {formatMoney(acc.balance, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <JournalViewerModal journalId={selectedJournalId} onClose={() => setSelectedJournalId(null)} />
    </AccountingShell>
  );
}
