import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatMoney } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { accountingKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createAccount,
  deleteAccount,
  getAccountingDashboard,
  getAccountingFormOptions,
  listAccounts,
  restoreAccount,
  updateAccount,
} from "./api.ts";
import {
  AccountTypeBadge,
  AccountingShell,
  ModalShell,
  invalidateAccounting,
  useAccountingPermissions,
  useCursorPagination,
} from "./shared.tsx";
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  NORMAL_BALANCES,
  type AccountTypeValue,
  type AccountView,
  type NormalBalanceValue,
} from "./types.ts";

function defaultNormalFor(type: AccountTypeValue): NormalBalanceValue {
  return type === "LIABILITY" || type === "EQUITY" || type === "REVENUE" ? "CREDIT" : "DEBIT";
}

export default function ChartOfAccountsPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { canCreate, canUpdate, canDelete, canRestore, canSeeDeleted } = useAccountingPermissions();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [accountType, setAccountType] = useState<AccountTypeValue | "">(
    (searchParams.get("type") as AccountTypeValue) ?? "",
  );
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AccountView | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Account form fields
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [formType, setFormType] = useState<AccountTypeValue>("ASSET");
  const [normalBalance, setNormalBalance] = useState<NormalBalanceValue>("DEBIT");
  const [parentId, setParentId] = useState("");
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [description, setDescription] = useState("");
  const [isBank, setIsBank] = useState(false);
  const [isCash, setIsCash] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const paging = useCursorPagination(50);

  const formOptions = useQuery({
    queryKey: accountingKeys.formOptions(),
    queryFn: getAccountingFormOptions,
  });

  const dashboard = useQuery({
    queryKey: accountingKeys.dashboard(),
    queryFn: getAccountingDashboard,
  });

  const listParams = {
    q: debouncedQ || undefined,
    accountType: accountType || undefined,
    active: activeFilter || undefined,
    includeDeleted: includeDeleted ? true : undefined,
    cursor: paging.cursor,
    limit: paging.pageSize,
    order: "asc" as const,
  };

  const accounts = useQuery({
    queryKey: accountingKeys.accounts.list(listParams),
    queryFn: () => listAccounts(listParams),
  });

  useEffect(() => {
    paging.reset();
  }, [debouncedQ, accountType, activeFilter, includeDeleted]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return updateAccount(editing.id, {
          name: name.trim(),
          normalBalance,
          parentId: parentId || null,
          description: description.trim() || null,
          isActive,
          isBank: editing.accountType === "ASSET" ? isBank : false,
          isCash: editing.accountType === "ASSET" ? isCash : false,
        });
      }
      return createAccount({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        accountType: formType,
        normalBalance,
        parentId: parentId || undefined,
        description: description.trim() || undefined,
        currencyCode,
        isBank: formType === "ASSET" ? isBank : false,
        isCash: formType === "ASSET" ? isCash : false,
      });
    },
    onSuccess: () => {
      setFormError(null);
      setModalOpen(false);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setFormError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => restoreAccount(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  function openCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setFormType("ASSET");
    setNormalBalance("DEBIT");
    setParentId("");
    setCurrencyCode(formOptions.data?.currencies[0] ?? dashboard.data?.currencyCode ?? "PKR");
    setDescription("");
    setIsBank(false);
    setIsCash(false);
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(account: AccountView) {
    setEditing(account);
    setCode(account.code);
    setName(account.name);
    setFormType(account.accountType);
    setNormalBalance(account.normalBalance);
    setParentId(account.parentId ?? "");
    setCurrencyCode(account.currencyCode);
    setDescription(account.description ?? "");
    setIsBank(account.isBank);
    setIsCash(account.isCash);
    setIsActive(account.isActive);
    setFormError(null);
    setModalOpen(true);
  }

  const rows = accounts.data?.items ?? [];
  const baseCurrency = dashboard.data?.currencyCode ?? "PKR";
  const allBalances = dashboard.data?.accountBalances ?? [];

  const columns: DataTableColumn<AccountView>[] = [
    {
      id: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs font-bold text-slate-900">{row.code}</span>,
    },
    {
      id: "name",
      header: "Account Name",
      cell: (row) => (
        <div className="min-w-[210px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-950">{row.name}</span>
            {row.isSystem ? (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                System
              </span>
            ) : null}
            {row.isBank ? (
              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200">
                Bank
              </span>
            ) : null}
            {row.isCash ? (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                Cash
              </span>
            ) : null}
          </div>
          {row.parentName ? (
            <p className="mt-0.5 text-[11px] text-slate-400">Parent: {row.parentName}</p>
          ) : row.description ? (
            <p className="mt-0.5 truncate text-[11px] text-slate-500">{row.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: "accountType",
      header: "Class",
      cell: (row) => <AccountTypeBadge type={row.accountType} />,
    },
    {
      id: "normalBalance",
      header: "Normal",
      cell: (row) => (
        <span className="font-mono text-xs font-medium text-slate-600">{row.normalBalance}</span>
      ),
    },
    {
      id: "balance",
      header: "Balance",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-mono font-bold tabular-nums text-slate-950">
          {formatMoney(row.balance, row.currencyCode)}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => (
        <StatusPill
          status={row.isActive ? "ACTIVE" : "INACTIVE"}
          deleted={Boolean(row.deletedAt)}
        />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.deletedAt ? (
            canRestore ? (
              <Button
                variant="secondary"
                className="h-7 px-2.5 text-xs"
                onClick={() => restoreMutation.mutate(row.id)}
              >
                Restore
              </Button>
            ) : null
          ) : (
            <>
              {canUpdate ? (
                <Button variant="secondary" className="h-7 px-2.5 text-xs" onClick={() => openEdit(row)}>
                  Edit
                </Button>
              ) : null}
              {canDelete && !row.isSystem ? (
                <Button
                  variant="secondary"
                  className="h-7 px-2.5 text-xs text-rose-600 hover:bg-rose-50"
                  onClick={() => deleteMutation.mutate(row.id)}
                >
                  Delete
                </Button>
              ) : null}
            </>
          )}
        </div>
      ),
    },
  ];

  const effectiveType = editing ? editing.accountType : formType;

  return (
    <AccountingShell
      title="Chart of Accounts"
      description="Structured general ledger hierarchy covering Assets, Liabilities, Equity, Revenue, and Expenses with live balances."
      actions={
        canCreate ? (
          <Button onClick={openCreate} className="h-9 bg-slate-900 text-xs hover:bg-slate-800">
            + New GL Account
          </Button>
        ) : null
      }
    >
      {actionError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {actionError}
        </div>
      ) : null}

      {/* 5 Account Class Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {ACCOUNT_TYPES.map((type) => {
          const matching = allBalances.filter((a) => a.accountType === type);
          const total = matching.reduce((sum, a) => sum + Number(a.balance), 0);
          const selected = accountType === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => setAccountType(selected ? "" : type)}
              className={`rounded-2xl border p-4 text-left transition ${
                selected
                  ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                  : "border-slate-200 bg-white shadow-sm hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <AccountTypeBadge type={type} />
                <span className="text-[11px] font-semibold text-slate-400">{matching.length}</span>
              </div>
              <p className="mt-2.5 truncate font-mono text-base font-black text-slate-950">
                {formatMoney(total, baseCurrency)}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="w-full sm:w-64">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search code, name, description…"
              aria-label="Search accounts"
            />
          </div>
          <select
            aria-label="Filter by account class"
            value={accountType}
            onChange={(e) => setAccountType(e.target.value as AccountTypeValue | "")}
            className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Classes</option>
            {ACCOUNT_TYPES.map((t) => (
              <option key={t} value={t}>
                {ACCOUNT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by active state"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value as "" | "true" | "false")}
            className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All States</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {canSeeDeleted ? (
            <label className="inline-flex cursor-pointer items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={includeDeleted}
                onChange={(e) => setIncludeDeleted(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show deleted
            </label>
          ) : null}
          {q || accountType || activeFilter || includeDeleted ? (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setAccountType("");
                setActiveFilter("");
                setIncludeDeleted(false);
              }}
              className="font-semibold text-brand-800 hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={accounts.isLoading}
        error={accounts.isError ? getApiErrorMessage(accounts.error) : null}
        emptyMessage="No GL accounts match the selected criteria."
        hasNextPage={Boolean(accounts.data?.pageInfo.hasNextPage)}
        hasPreviousPage={paging.hasPreviousPage}
        onNext={() => paging.goNext(accounts.data?.pageInfo.nextCursor)}
        onPrevious={paging.goPrevious}
        pageSize={paging.pageSize}
        onPageSizeChange={paging.setPageSize}
        onRetry={() => void accounts.refetch()}
        backTo="/accounting"
      />

      {/* Create / Edit GL Account Modal */}
      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Account ${editing.code}` : "Create General Ledger Account"}
        subtitle="Configure account classification, parent hierarchy, and treasury bank/cash flags."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saveMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !name.trim() || (!editing && !code.trim())}
            >
              {saveMutation.isPending ? "Saving…" : editing ? "Save Account" : "Create Account"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-code">
                Account Code <span className="text-red-500">*</span>
              </label>
              <Input
                id="coa-code"
                disabled={Boolean(editing)}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. 10150"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-name">
                Account Name <span className="text-red-500">*</span>
              </label>
              <Input
                id="coa-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bank - Meezan Corporate"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-type">
                Account Type
              </label>
              <select
                id="coa-type"
                disabled={Boolean(editing)}
                value={effectiveType}
                onChange={(e) => {
                  const next = e.target.value as AccountTypeValue;
                  setFormType(next);
                  setNormalBalance(defaultNormalFor(next));
                  if (next !== "ASSET") {
                    setIsBank(false);
                    setIsCash(false);
                  }
                }}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 disabled:bg-slate-100"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ACCOUNT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-normal">
                Normal Balance
              </label>
              <select
                id="coa-normal"
                value={normalBalance}
                onChange={(e) => setNormalBalance(e.target.value as NormalBalanceValue)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                {NORMAL_BALANCES.map((nb) => (
                  <option key={nb} value={nb}>
                    {nb}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-curr">
                Currency
              </label>
              <select
                id="coa-curr"
                disabled={Boolean(editing)}
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 disabled:bg-slate-100"
              >
                {(formOptions.data?.currencies ?? ["PKR", "USD"]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-parent">
              Parent Account (Optional)
            </label>
            <select
              id="coa-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
            >
              <option value="">— No parent account (Top-level) —</option>
              {(formOptions.data?.accounts ?? [])
                .filter((a) => !editing || a.id !== editing.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name}
                  </option>
                ))}
            </select>
          </div>

          {effectiveType === "ASSET" ? (
            <div className="flex flex-wrap gap-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={isBank}
                  onChange={(e) => {
                    setIsBank(e.target.checked);
                    if (e.target.checked) setIsCash(false);
                  }}
                  className="rounded border-slate-300"
                />
                Bank Account GL (links to Bank Accounts)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={isCash}
                  onChange={(e) => {
                    setIsCash(e.target.checked);
                    if (e.target.checked) setIsBank(false);
                  }}
                  className="rounded border-slate-300"
                />
                Cash on Hand GL
              </label>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="coa-desc">
              Description
            </label>
            <Input
              id="coa-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional usage notes for finance team"
            />
          </div>

          {editing ? (
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300"
              />
              Account Active
            </label>
          ) : null}

          {formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </p>
          ) : null}
        </div>
      </ModalShell>
    </AccountingShell>
  );
}
