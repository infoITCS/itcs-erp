import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.ts";
import { accountingKeys } from "@/lib/query-keys.ts";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createBankAccount,
  deleteBankAccount,
  getAccountingFormOptions,
  getBankLinkOptions,
  importBankStatement,
  linkBankTransaction,
  listBankAccounts,
  listBankTransactions,
  reconcileBankTransaction,
  restoreBankAccount,
  updateBankAccount,
} from "./api.ts";
import {
  AccountingShell,
  DirectionBadge,
  JournalViewerModal,
  ModalShell,
  invalidateAccounting,
  useAccountingPermissions,
  useCursorPagination,
} from "./shared.tsx";
import {
  BANK_TRANSACTION_DIRECTIONS,
  BANK_TRANSACTION_STATUSES,
  SOURCE_TYPE_LABELS,
  type BankAccountView,
  type BankStatementFormat,
  type BankTransactionDirectionValue,
  type BankTransactionStatusValue,
  type BankTransactionView,
} from "./types.ts";

export default function BankActivityPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { canCreate, canUpdate, canDelete, canRestore, canManage, canSeeDeleted } =
    useAccountingPermissions();
  const canReconcile = canUpdate || canManage;

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [bankAccountId, setBankAccountId] = useState(searchParams.get("bankAccountId") ?? "");
  const [direction, setDirection] = useState<BankTransactionDirectionValue | "">("");
  const [status, setStatus] = useState<BankTransactionStatusValue | "">(
    (searchParams.get("status") as BankTransactionStatusValue) ?? "",
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showDeletedBanks, setShowDeletedBanks] = useState(false);

  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(null);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<BankAccountView | null>(null);
  const [bankError, setBankError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Statement import & link state
  const [importOpen, setImportOpen] = useState(false);
  const [importBankId, setImportBankId] = useState("");
  const [importFormat, setImportFormat] = useState<BankStatementFormat>("MBL");
  const [importAssigneeId, setImportAssigneeId] = useState("");
  const [importCsv, setImportCsv] = useState(
    "Date,Description,Reference,Debit,Credit\n2026-12-21,Customer Remittance,FT-1001,0,150000\n2026-12-21,Cloud Hosting Fee,CHQ-402,25000,0",
  );
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [linkingTxn, setLinkingTxn] = useState<BankTransactionView | null>(null);
  const [linkEntityType, setLinkEntityType] = useState<"INVOICE" | "EXPENSE" | "VENDOR_BILL">("INVOICE");
  const [linkEntityId, setLinkEntityId] = useState("");

  // Bank form state
  const [glAccountId, setGlAccountId] = useState("");
  const [bankDisplayName, setBankDisplayName] = useState("");
  const [bankInstitution, setBankInstitution] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [iban, setIban] = useState("");
  const [branch, setBranch] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [bankIsActive, setBankIsActive] = useState(true);

  const paging = useCursorPagination(25);

  const formOptions = useQuery({
    queryKey: accountingKeys.formOptions(),
    queryFn: getAccountingFormOptions,
  });

  const linkOptions = useQuery({
    queryKey: ["accounting", "bank-activity", "link-options"],
    queryFn: getBankLinkOptions,
    enabled: importOpen || Boolean(linkingTxn),
  });

  const importMutation = useMutation({
    mutationFn: () =>
      importBankStatement({
        bankAccountId: importBankId || bankRows[0]?.id || "",
        format: importFormat,
        assignedUserId: importAssigneeId || undefined,
        csvContent: importCsv,
      }),
    onSuccess: async (res) => {
      setImportOpen(false);
      setImportMessage(`Imported ${res.importedCount} transactions and created ${res.importedCount} reconciliation tasks.`);
      await queryClient.invalidateQueries({ queryKey: ["accounting"] });
    },
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      linkBankTransaction(linkingTxn!.id, {
        entityType: linkEntityType,
        entityId: linkEntityId,
      }),
    onSuccess: async () => {
      setLinkingTxn(null);
      setLinkEntityId("");
      await queryClient.invalidateQueries({ queryKey: ["accounting"] });
    },
  });

  const bankAccounts = useQuery({
    queryKey: accountingKeys.bankAccounts.list({ includeDeleted: showDeletedBanks ? true : undefined, limit: 100 }),
    queryFn: () =>
      listBankAccounts({
        includeDeleted: showDeletedBanks ? true : undefined,
        limit: 100,
      }),
  });

  const txParams = {
    q: debouncedQ || undefined,
    bankAccountId: bankAccountId || undefined,
    direction: direction || undefined,
    status: status || undefined,
    from: from || undefined,
    to: to || undefined,
    cursor: paging.cursor,
    limit: paging.pageSize,
  };

  const transactions = useQuery({
    queryKey: accountingKeys.bankActivity.list(txParams),
    queryFn: () => listBankTransactions(txParams),
  });

  useEffect(() => {
    paging.reset();
  }, [debouncedQ, bankAccountId, direction, status, from, to]);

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

  const saveBankMutation = useMutation({
    mutationFn: () => {
      if (editingBank) {
        return updateBankAccount(editingBank.id, {
          name: bankDisplayName.trim(),
          bankName: bankInstitution.trim(),
          iban: iban.trim() || null,
          branch: branch.trim() || null,
          isActive: bankIsActive,
        });
      }
      return createBankAccount({
        glAccountId,
        name: bankDisplayName.trim(),
        bankName: bankInstitution.trim(),
        accountNumber: accountNumber.trim(),
        iban: iban.trim() || undefined,
        branch: branch.trim() || undefined,
        openingBalance: openingBalance.trim() || "0",
      });
    },
    onSuccess: () => {
      setBankError(null);
      setBankModalOpen(false);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setBankError(getApiErrorMessage(err)),
  });

  const deleteBankMutation = useMutation({
    mutationFn: (id: string) => deleteBankAccount(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const restoreBankMutation = useMutation({
    mutationFn: (id: string) => restoreBankAccount(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const bankGlOptions = (formOptions.data?.accounts ?? []).filter((a) => a.isBank);

  function openCreateBank() {
    setEditingBank(null);
    setGlAccountId(bankGlOptions[0]?.id ?? "");
    setBankDisplayName("");
    setBankInstitution("");
    setAccountNumber("");
    setIban("");
    setBranch("");
    setOpeningBalance("0");
    setBankIsActive(true);
    setBankError(null);
    setBankModalOpen(true);
  }

  function openEditBank(bank: BankAccountView) {
    setEditingBank(bank);
    setGlAccountId(bank.glAccountId);
    setBankDisplayName(bank.name);
    setBankInstitution(bank.bankName);
    setAccountNumber(bank.accountNumber);
    setIban(bank.iban ?? "");
    setBranch(bank.branch ?? "");
    setOpeningBalance(bank.openingBalance);
    setBankIsActive(bank.isActive);
    setBankError(null);
    setBankModalOpen(true);
  }

  const bankRows = bankAccounts.data?.items ?? [];
  const txRows = transactions.data?.items ?? [];
  const currency = bankRows[0]?.currencyCode ?? "PKR";

  const creditSum = txRows
    .filter((r) => r.direction === "CREDIT")
    .reduce((sum, r) => sum + Number(r.amount), 0);
  const debitSum = txRows
    .filter((r) => r.direction === "DEBIT")
    .reduce((sum, r) => sum + Number(r.amount), 0);
  const pendingCount = txRows.filter((r) => r.status === "PENDING").length;

  const renderMobileCard = (row: BankTransactionView) => (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{row.description}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {row.bankAccountName} · {formatDate(row.transactionDate)}
          </p>
          {row.reference ? <p className="truncate text-[11px] text-slate-400">Ref: {row.reference}</p> : null}
        </div>
        <span
          className={`shrink-0 whitespace-nowrap font-mono text-sm font-semibold tabular-nums ${
            row.direction === "CREDIT" ? "text-emerald-700" : "text-rose-700"
          }`}
        >
          {row.direction === "CREDIT" ? "+" : "-"}
          {formatMoney(row.amount, currency)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DirectionBadge direction={row.direction} />
        <StatusPill status={row.status} />
        <span className="text-[11px] text-slate-500">
          {SOURCE_TYPE_LABELS[row.sourceType] ?? row.sourceType}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <span className="text-[11px] text-slate-500">
          Balance:{" "}
          <span className="font-mono font-semibold text-slate-800">{formatMoney(row.balanceAfter, currency)}</span>
        </span>
        <div className="flex items-center gap-2">
          {row.journalEntryId ? (
            <button
              type="button"
              onClick={() => setSelectedJournalId(row.journalEntryId)}
              className="font-mono text-[11px] font-semibold text-brand-800 hover:underline"
            >
              {row.journalNumber ?? "Journal"}
            </button>
          ) : null}
          {row.status === "PENDING" && canReconcile ? (
            <Button
              variant="secondary"
              className="h-7 px-2.5 text-[11px]"
              disabled={reconcilingId === row.id}
              onClick={() => {
                setReconcilingId(row.id);
                reconcileMutation.mutate(row.id);
              }}
            >
              {reconcilingId === row.id ? "Reconciling…" : "Reconcile"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );

  const columns: DataTableColumn<BankTransactionView>[] = [
    {
      id: "transactionDate",
      header: "Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.transactionDate)}</span>,
    },
    {
      id: "bankAccountName",
      header: "Bank Account",
      cell: (row) => (
        <div>
          <p className="font-semibold text-slate-900">{row.bankAccountName}</p>
          <p className="text-[11px] text-slate-400">{SOURCE_TYPE_LABELS[row.sourceType] ?? row.sourceType}</p>
        </div>
      ),
    },
    {
      id: "description",
      header: "Description & Reference",
      cell: (row) => (
        <div className="min-w-[200px]">
          <p className="font-medium text-slate-900">{row.description}</p>
          {row.reference ? <p className="text-[11px] text-slate-500">Ref: {row.reference}</p> : null}
        </div>
      ),
    },
    {
      id: "direction",
      header: "Direction",
      cell: (row) => <DirectionBadge direction={row.direction} />,
    },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => (
        <span
          className={`whitespace-nowrap font-mono font-semibold tabular-nums ${
            row.direction === "CREDIT" ? "text-emerald-700" : "text-rose-700"
          }`}
        >
          {row.direction === "CREDIT" ? "+" : "-"}
          {formatMoney(row.amount, currency)}
        </span>
      ),
    },
    {
      id: "balanceAfter",
      header: "Running Balance",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-mono font-medium tabular-nums text-slate-800">
          {formatMoney(row.balanceAfter, currency)}
        </span>
      ),
    },
    {
      id: "journal",
      header: "Linked / Journal",
      cell: (row) => (
        <div className="space-y-0.5 text-xs">
          {row.linkedEntityLabel ? (
            <span className="inline-block rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-indigo-800">
              {row.linkedEntityType}: {row.linkedEntityLabel}
            </span>
          ) : null}
          {row.journalEntryId ? (
            <button
              type="button"
              onClick={() => setSelectedJournalId(row.journalEntryId)}
              className="block font-mono text-xs font-semibold text-brand-800 hover:underline"
            >
              {row.journalNumber ?? "View JV"}
            </button>
          ) : !row.linkedEntityLabel ? (
            <span className="text-xs text-slate-400">—</span>
          ) : null}
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} />,
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex justify-end gap-1.5">
          {canReconcile ? (
            <Button
              variant="secondary"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setLinkingTxn(row);
                setLinkEntityType(row.linkedEntityType ?? "INVOICE");
                setLinkEntityId(row.linkedEntityId ?? "");
              }}
            >
              {row.linkedEntityLabel ? "Relink" : "Link"}
            </Button>
          ) : null}
          {row.status === "PENDING" && canReconcile ? (
            <Button
              variant="secondary"
              className="h-7 px-2.5 text-xs"
              disabled={reconcilingId === row.id}
              onClick={() => {
                setReconcilingId(row.id);
                reconcileMutation.mutate(row.id);
              }}
            >
              {reconcilingId === row.id ? "Reconciling…" : "Reconcile"}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <AccountingShell
      title="Bank Activity & Accounts"
      description="Manage connected bank accounts, monitor real-time cash movements, and reconcile pending bank feed entries."
      actions={
        canCreate ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setImportBankId(bankAccountId || bankRows[0]?.id || "");
                setImportOpen(true);
              }}
              className="h-9 text-xs"
            >
              Import Bank Statement
            </Button>
            <Button onClick={openCreateBank} className="h-9 bg-slate-900 text-xs hover:bg-slate-800">
              + Add Bank Account
            </Button>
          </div>
        ) : null
      }
    >
      {importMessage ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {importMessage}
        </div>
      ) : null}
      {actionError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {actionError}
        </div>
      ) : null}

      {/* Connected Bank Accounts Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Connected Bank Accounts</h2>
            <p className="text-xs text-slate-500">Click an account to filter its statement feed below</p>
          </div>
          {canSeeDeleted ? (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={showDeletedBanks}
                onChange={(e) => setShowDeletedBanks(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show deleted accounts
            </label>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {bankRows.map((bank) => {
            const isSelected = bankAccountId === bank.id;
            return (
              <div
                key={bank.id}
                onClick={() => !bank.deletedAt && setBankAccountId(isSelected ? "" : bank.id)}
                className={`cursor-pointer rounded-xl border p-4 transition ${
                  bank.deletedAt
                    ? "border-slate-200 bg-slate-50 opacity-65"
                    : isSelected
                    ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="truncate text-sm font-bold text-slate-950">{bank.name}</p>
                      {bank.deletedAt ? (
                        <StatusPill status="DELETED" deleted />
                      ) : !bank.isActive ? (
                        <StatusPill status="INACTIVE" />
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {bank.bankName} · <span className="font-mono">{bank.accountNumber}</span>
                    </p>
                    {bank.iban ? <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{bank.iban}</p> : null}
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    GL {bank.glAccountCode}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">Balance</span>
                    <p className="truncate text-base font-black text-slate-950">
                      {formatMoney(bank.balance, bank.currencyCode)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {bank.deletedAt && canRestore ? (
                      <Button
                        variant="secondary"
                        className="h-7 px-2 text-xs"
                        onClick={() => restoreBankMutation.mutate(bank.id)}
                      >
                        Restore
                      </Button>
                    ) : (
                      <>
                        {canUpdate ? (
                          <Button
                            variant="secondary"
                            className="h-7 px-2 text-xs"
                            onClick={() => openEditBank(bank)}
                          >
                            Edit
                          </Button>
                        ) : null}
                        {canDelete ? (
                          <Button
                            variant="secondary"
                            className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50"
                            onClick={() => deleteBankMutation.mutate(bank.id)}
                          >
                            Delete
                          </Button>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters + Summary */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2 lg:col-span-2">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search description, reference, category…"
              aria-label="Search bank activity"
            />
          </div>
          <select
            aria-label="Filter by bank account"
            value={bankAccountId}
            onChange={(e) => setBankAccountId(e.target.value)}
            className="h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Bank Accounts</option>
            {bankRows
              .filter((b) => !b.deletedAt)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.accountNumber})
                </option>
              ))}
          </select>
          <select
            aria-label="Filter by direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value as BankTransactionDirectionValue | "")}
            className="h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Directions</option>
            {BANK_TRANSACTION_DIRECTIONS.map((d) => (
              <option key={d} value={d}>
                {d === "CREDIT" ? "Credit (Inflow)" : "Debit (Outflow)"}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as BankTransactionStatusValue | "")}
            className="h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          >
            <option value="">All Statuses</option>
            {BANK_TRANSACTION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === "PENDING" ? "Pending Reconciliation" : "Reconciled"}
              </option>
            ))}
          </select>
          <div className="flex min-w-0 gap-2">
            <Input
              type="date"
              className="min-w-0 flex-1"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="From date"
            />
            <Input
              type="date"
              className="min-w-0 flex-1"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label="To date"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              Page Inflows: <strong className="font-mono text-emerald-700">{formatMoney(creditSum, currency)}</strong>
            </span>
            <span>
              Page Outflows: <strong className="font-mono text-rose-700">{formatMoney(debitSum, currency)}</strong>
            </span>
            <span>
              Pending on page: <strong className="font-mono text-amber-700">{pendingCount}</strong>
            </span>
          </div>
          {q || bankAccountId || direction || status || from || to ? (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setBankAccountId("");
                setDirection("");
                setStatus("");
                setFrom("");
                setTo("");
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
        rows={txRows}
        getRowId={(r) => r.id}
        isLoading={transactions.isLoading}
        error={transactions.isError ? getApiErrorMessage(transactions.error) : null}
        emptyMessage="No bank feed activity matches the active filters."
        renderMobileCard={renderMobileCard}
        hasNextPage={Boolean(transactions.data?.pageInfo.hasNextPage)}
        hasPreviousPage={paging.hasPreviousPage}
        onNext={() => paging.goNext(transactions.data?.pageInfo.nextCursor)}
        onPrevious={paging.goPrevious}
        pageSize={paging.pageSize}
        onPageSizeChange={paging.setPageSize}
        onRetry={() => void transactions.refetch()}
        backTo="/accounting"
      />

      {/* Bank Account Create/Edit Modal */}
      <ModalShell
        open={bankModalOpen}
        onClose={() => setBankModalOpen(false)}
        title={editingBank ? `Edit ${editingBank.name}` : "Add Connected Bank Account"}
        subtitle="Link a real bank account to a Chart of Accounts GL asset account marked as Bank."
        footer={
          <>
            <Button variant="secondary" onClick={() => setBankModalOpen(false)} disabled={saveBankMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => saveBankMutation.mutate()}
              disabled={
                saveBankMutation.isPending ||
                !bankDisplayName.trim() ||
                !bankInstitution.trim() ||
                (!editingBank && (!glAccountId || !accountNumber.trim()))
              }
            >
              {saveBankMutation.isPending ? "Saving…" : editingBank ? "Save Changes" : "Create Bank Account"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          {!editingBank ? (
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-gl">
                Linked Bank GL Account <span className="text-red-500">*</span>
              </label>
              <select
                id="ba-gl"
                value={glAccountId}
                onChange={(e) => setGlAccountId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800"
              >
                <option value="">— Select Bank GL Account —</option>
                {bankGlOptions.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} · {acc.name}
                  </option>
                ))}
              </select>
              {bankGlOptions.length === 0 ? (
                <p className="mt-1 text-[11px] text-amber-700">
                  No GL account marked as Bank found. Create an Asset GL account with "Bank Account" enabled in Chart of Accounts first.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-name">
                Display Name <span className="text-red-500">*</span>
              </label>
              <Input
                id="ba-name"
                value={bankDisplayName}
                onChange={(e) => setBankDisplayName(e.target.value)}
                placeholder="e.g. Meezan Operating PKR"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-inst">
                Bank Institution <span className="text-red-500">*</span>
              </label>
              <Input
                id="ba-inst"
                value={bankInstitution}
                onChange={(e) => setBankInstitution(e.target.value)}
                placeholder="e.g. Meezan Bank Limited"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!editingBank ? (
              <div>
                <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-num">
                  Account Number <span className="text-red-500">*</span>
                </label>
                <Input
                  id="ba-num"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="0101-0001234567"
                />
              </div>
            ) : null}
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-iban">
                IBAN
              </label>
              <Input
                id="ba-iban"
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                placeholder="PK36MEZN000101..."
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-branch">
                Branch
              </label>
              <Input
                id="ba-branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Main Corporate Branch"
              />
            </div>
            {!editingBank ? (
              <div>
                <label className="mb-1 block font-semibold text-slate-700" htmlFor="ba-open">
                  Opening Balance
                </label>
                <Input
                  id="ba-open"
                  type="number"
                  step="0.01"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>
            ) : (
              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={bankIsActive}
                    onChange={(e) => setBankIsActive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Account Active
                </label>
              </div>
            )}
          </div>

          {bankError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {bankError}
            </p>
          ) : null}
        </div>
      </ModalShell>

      <JournalViewerModal journalId={selectedJournalId} onClose={() => setSelectedJournalId(null)} />

      <ModalShell
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Bank Statement (MBL / Al Baraka / HBL / Faysal)"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={importMutation.isPending || !importCsv.trim()}
              onClick={() => importMutation.mutate()}
            >
              {importMutation.isPending ? "Importing…" : "Import & Generate Tasks"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          {importMutation.isError ? (
            <p className="rounded bg-red-50 px-3 py-2 text-red-700">{getApiErrorMessage(importMutation.error)}</p>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="imp-bank">
                Bank Account
              </label>
              <select
                id="imp-bank"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                value={importBankId}
                onChange={(e) => setImportBankId(e.target.value)}
              >
                {bankRows.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.bankName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="imp-format">
                Bank Statement Format
              </label>
              <select
                id="imp-format"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                value={importFormat}
                onChange={(e) => setImportFormat(e.target.value as BankStatementFormat)}
              >
                <option value="MBL">Meezan Bank (MBL)</option>
                <option value="AL_BARAKA">Al Baraka Bank</option>
                <option value="HBL">Habib Bank (HBL)</option>
                <option value="FAYSAL">Faysal Bank</option>
                <option value="GENERIC_CSV">Generic CSV Statement</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="imp-user">
                Assign Reconciliation Tasks To
              </label>
              <select
                id="imp-user"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                value={importAssigneeId}
                onChange={(e) => setImportAssigneeId(e.target.value)}
              >
                <option value="">Me (Current User)</option>
                {(linkOptions.data?.users ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="imp-file">
              Upload CSV File (optional)
            </label>
            <input
              id="imp-file"
              type="file"
              accept=".csv,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((text) => setImportCsv(text));
              }}
              className="block w-full text-xs text-slate-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="imp-csv">
              Statement CSV Preview / Paste
            </label>
            <textarea
              id="imp-csv"
              rows={6}
              value={importCsv}
              onChange={(e) => setImportCsv(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs"
            />
          </div>
        </div>
      </ModalShell>

      <ModalShell
        open={Boolean(linkingTxn)}
        onClose={() => setLinkingTxn(null)}
        title="Link Bank Transaction to Invoice / Expense / Bill"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLinkingTxn(null)}>
              Cancel
            </Button>
            <Button
              disabled={linkMutation.isPending || !linkEntityId}
              onClick={() => linkMutation.mutate()}
            >
              {linkMutation.isPending ? "Linking…" : "Link & Reconcile"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          {linkMutation.isError ? (
            <p className="rounded bg-red-50 px-3 py-2 text-red-700">{getApiErrorMessage(linkMutation.error)}</p>
          ) : null}
          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="bt-link-type">
              Document Type
            </label>
            <select
              id="bt-link-type"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
              value={linkEntityType}
              onChange={(e) => {
                setLinkEntityType(e.target.value as "INVOICE" | "EXPENSE" | "VENDOR_BILL");
                setLinkEntityId("");
              }}
            >
              <option value="INVOICE">Customer Invoice</option>
              <option value="EXPENSE">Expense</option>
              <option value="VENDOR_BILL">Vendor Bill</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700" htmlFor="bt-link-id">
              Select Record
            </label>
            <select
              id="bt-link-id"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
              value={linkEntityId}
              onChange={(e) => setLinkEntityId(e.target.value)}
            >
              <option value="">Choose record…</option>
              {linkEntityType === "INVOICE"
                ? (linkOptions.data?.invoices ?? []).map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoiceNumber} · {i.customer?.displayName ?? ""} ({i.currencyCode} {i.total})
                    </option>
                  ))
                : linkEntityType === "EXPENSE"
                  ? (linkOptions.data?.expenses ?? []).map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.expenseNumber} · {ex.payee} ({ex.currencyCode} {ex.total})
                      </option>
                    ))
                  : (linkOptions.data?.vendorBills ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.billNumber} · {b.vendor?.displayName ?? b.vendor?.name ?? ""} ({b.currencyCode} {b.total})
                      </option>
                    ))}
            </select>
          </div>
        </div>
      </ModalShell>
    </AccountingShell>
  );
}
