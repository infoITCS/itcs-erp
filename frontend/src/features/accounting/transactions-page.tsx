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
  createJournal,
  deleteJournal,
  getAccountingFormOptions,
  listJournals,
  postJournal,
  updateJournal,
} from "./api.ts";
import {
  AccountingShell,
  JournalViewerModal,
  ModalShell,
  invalidateAccounting,
  useAccountingPermissions,
  useCursorPagination,
} from "./shared.tsx";
import {
  DOCUMENT_STATUSES,
  JOURNAL_SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  type DocumentStatusValue,
  type JournalLineInput,
  type JournalView,
} from "./types.ts";

function emptyJournalLines(defaultDebitCode = "", defaultCreditCode = ""): JournalLineInput[] {
  return [
    { accountCode: defaultDebitCode, debit: "0", credit: "0", memo: "" },
    { accountCode: defaultCreditCode, debit: "0", credit: "0", memo: "" },
  ];
}

export default function AccountingTransactionsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canCreate, canUpdate, canPost, canDelete } = useAccountingPermissions();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [status, setStatus] = useState<DocumentStatusValue | "">("");
  const [sourceType, setSourceType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [viewingJournalId, setViewingJournalId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingJournal, setEditingJournal] = useState<JournalView | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Journal editor state
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [currencyCode, setCurrencyCode] = useState("PKR");
  const [description, setDescription] = useState("");
  const [lines, setLines] = useState<JournalLineInput[]>(emptyJournalLines());

  const paging = useCursorPagination(25);

  const formOptions = useQuery({
    queryKey: accountingKeys.formOptions(),
    queryFn: getAccountingFormOptions,
  });

  const listParams = {
    q: debouncedQ || undefined,
    status: status || undefined,
    sourceType: sourceType || undefined,
    from: from || undefined,
    to: to || undefined,
    cursor: paging.cursor,
    limit: paging.pageSize,
  };

  const journals = useQuery({
    queryKey: accountingKeys.journals.list(listParams),
    queryFn: () => listJournals(listParams),
  });

  useEffect(() => {
    paging.reset();
  }, [debouncedQ, status, sourceType, from, to]);

  useEffect(() => {
    if (searchParams.get("new") === "1" && canCreate && formOptions.data) {
      openCreate();
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, formOptions.data, canCreate]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const normalizedLines = lines.map((line) => ({
        accountCode: line.accountCode,
        debit: Number(line.debit || 0).toFixed(4),
        credit: Number(line.credit || 0).toFixed(4),
        memo: line.memo?.trim() || undefined,
      }));
      if (editingJournal) {
        return updateJournal(editingJournal.id, {
          entryDate,
          description: description.trim() || null,
          lines: normalizedLines,
        });
      }
      return createJournal({
        entryDate,
        description: description.trim() || undefined,
        currencyCode,
        lines: normalizedLines,
      });
    },
    onSuccess: () => {
      setFormError(null);
      setEditorOpen(false);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setFormError(getApiErrorMessage(err)),
  });

  const postMutation = useMutation({
    mutationFn: (id: string) => postJournal(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteJournal(id),
    onSuccess: () => {
      setActionError(null);
      void invalidateAccounting(queryClient);
    },
    onError: (err) => setActionError(getApiErrorMessage(err)),
  });

  function openCreate() {
    const accounts = formOptions.data?.accounts ?? [];
    setEditingJournal(null);
    setEntryDate(new Date().toISOString().slice(0, 10));
    setCurrencyCode(formOptions.data?.currencies[0] ?? "PKR");
    setDescription("");
    setLines(emptyJournalLines(accounts[0]?.code ?? "", accounts[1]?.code ?? accounts[0]?.code ?? ""));
    setFormError(null);
    setEditorOpen(true);
  }

  function openEdit(journal: JournalView) {
    setEditingJournal(journal);
    setEntryDate(journal.entryDate);
    setCurrencyCode(journal.currencyCode);
    setDescription(journal.description ?? "");
    setLines(
      journal.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: String(Number(l.debit)),
        credit: String(Number(l.credit)),
        memo: l.memo ?? "",
      })),
    );
    setFormError(null);
    setEditorOpen(true);
  }

  const totalDebit = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const diff = Math.abs(totalDebit - totalCredit);
  const linesValid =
    lines.length >= 2 &&
    totalDebit > 0 &&
    diff < 0.0005 &&
    lines.every(
      (l) =>
        Boolean(l.accountCode) &&
        ((Number(l.debit) > 0 && Number(l.credit || 0) === 0) ||
          (Number(l.credit) > 0 && Number(l.debit || 0) === 0)),
    );

  const rows = journals.data?.items ?? [];

  const columns: DataTableColumn<JournalView>[] = [
    {
      id: "entryNumber",
      header: "Journal #",
      cell: (row) => (
        <button
          type="button"
          onClick={() => setViewingJournalId(row.id)}
          className="font-mono text-xs font-bold text-brand-800 hover:underline"
        >
          {row.entryNumber}
        </button>
      ),
    },
    {
      id: "entryDate",
      header: "Date",
      cell: (row) => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(row.entryDate)}</span>,
    },
    {
      id: "sourceType",
      header: "Source",
      cell: (row) => (
        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
          {SOURCE_TYPE_LABELS[row.sourceType] ?? row.sourceType}
        </span>
      ),
    },
    {
      id: "description",
      header: "Description & Accounts",
      cell: (row) => (
        <div className="min-w-[240px]">
          <p className="font-medium text-slate-900">{row.description || "No description"}</p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">
            {row.lines.map((l) => `${l.accountCode}${l.accountName ? ` (${l.accountName})` : ""}`).join(" · ")}
          </p>
        </div>
      ),
    },
    {
      id: "debitTotal",
      header: "Debit",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-mono font-semibold tabular-nums text-slate-900">
          {formatMoney(row.debitTotal, row.currencyCode)}
        </span>
      ),
    },
    {
      id: "creditTotal",
      header: "Credit",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-mono font-semibold tabular-nums text-slate-900">
          {formatMoney(row.creditTotal, row.currencyCode)}
        </span>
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
        <div className="flex items-center justify-end gap-1.5">
          <Button variant="secondary" className="h-7 px-2 text-xs" onClick={() => setViewingJournalId(row.id)}>
            Lines
          </Button>
          {row.status === "DRAFT" && canUpdate ? (
            <Button variant="secondary" className="h-7 px-2 text-xs" onClick={() => openEdit(row)}>
              Edit
            </Button>
          ) : null}
          {row.status === "DRAFT" && canPost ? (
            <Button
              className="h-7 bg-emerald-700 px-2.5 text-xs hover:bg-emerald-800"
              disabled={postMutation.isPending}
              onClick={() => postMutation.mutate(row.id)}
            >
              Post
            </Button>
          ) : null}
          {row.status === "DRAFT" && row.sourceType === "MANUAL_JOURNAL" && canDelete ? (
            <Button
              variant="secondary"
              className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50"
              onClick={() => deleteMutation.mutate(row.id)}
            >
              Delete
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <AccountingShell
      title="Accounting Transactions"
      description="Double-entry general ledger journal book covering manual adjustments, deposits, transfers, and receipts."
      actions={
        canCreate ? (
          <Button onClick={openCreate} className="h-9 bg-slate-900 text-xs hover:bg-slate-800">
            + New Journal Entry
          </Button>
        ) : null
      }
    >
      {actionError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {actionError}
        </div>
      ) : null}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search journal #, description, source…"
            aria-label="Search journals"
          />
        </div>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value as DocumentStatusValue | "")}
          className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
        >
          <option value="">All Statuses</option>
          {DOCUMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "DRAFT" ? "Draft" : "Posted"}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by source"
          value={sourceType}
          onChange={(e) => setSourceType(e.target.value)}
          className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
        >
          <option value="">All Sources</option>
          {JOURNAL_SOURCE_TYPES.map((st) => (
            <option key={st} value={st}>
              {SOURCE_TYPE_LABELS[st] ?? st}
            </option>
          ))}
        </select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={journals.isLoading}
        error={journals.isError ? getApiErrorMessage(journals.error) : null}
        emptyMessage="No journal entries found. Click '+ New Journal Entry' to record a balanced GL transaction."
        hasNextPage={Boolean(journals.data?.pageInfo.hasNextPage)}
        hasPreviousPage={paging.hasPreviousPage}
        onNext={() => paging.goNext(journals.data?.pageInfo.nextCursor)}
        onPrevious={paging.goPrevious}
        pageSize={paging.pageSize}
        onPageSizeChange={paging.setPageSize}
        onRetry={() => void journals.refetch()}
        backTo="/accounting"
      />

      {/* Create / Edit Manual Journal Entry Modal */}
      <ModalShell
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingJournal ? `Edit Draft Journal ${editingJournal.entryNumber}` : "New Double-Entry Journal"}
        subtitle="Each line must contain either a Debit or a Credit, and total Debits must equal total Credits."
        maxWidthClass="max-w-4xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditorOpen(false)} disabled={saveMutation.isPending}>
              Cancel
            </Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !linesValid}>
              {saveMutation.isPending ? "Saving…" : editingJournal ? "Update Draft Journal" : "Save Draft Journal"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="je-date">
                Entry Date
              </label>
              <Input id="je-date" type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="je-curr">
                Currency
              </label>
              <select
                id="je-curr"
                disabled={Boolean(editingJournal)}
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
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-slate-700" htmlFor="je-desc">
                Description / Narrative
              </label>
              <Input
                id="je-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Monthly office rent accrual or adjusting entry"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">GL Account *</th>
                  <th className="px-3 py-2 font-semibold">Line Memo</th>
                  <th className="w-32 px-3 py-2 text-right font-semibold">Debit</th>
                  <th className="w-32 px-3 py-2 text-right font-semibold">Credit</th>
                  <th className="w-12 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2">
                      <select
                        value={line.accountCode}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((row, idx) => (idx === index ? { ...row, accountCode: e.target.value } : row)),
                          )
                        }
                        className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800"
                      >
                        <option value="">— Select GL Account —</option>
                        {(formOptions.data?.accounts ?? []).map((acc) => (
                          <option key={acc.id} value={acc.code}>
                            {acc.code} · {acc.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        className="h-8 text-xs"
                        value={line.memo ?? ""}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((row, idx) => (idx === index ? { ...row, memo: e.target.value } : row)),
                          )
                        }
                        placeholder="Optional memo"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        className="h-8 text-right font-mono text-xs"
                        value={line.debit}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLines((prev) =>
                            prev.map((row, idx) =>
                              idx === index
                                ? { ...row, debit: val, credit: Number(val) > 0 ? "0" : row.credit }
                                : row,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        className="h-8 text-right font-mono text-xs"
                        value={line.credit}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLines((prev) =>
                            prev.map((row, idx) =>
                              idx === index
                                ? { ...row, credit: val, debit: Number(val) > 0 ? "0" : row.debit }
                                : row,
                            ),
                          );
                        }}
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      {lines.length > 2 ? (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== index))}
                          className="rounded px-2 py-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          ✕
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                <tr>
                  <td colSpan={2} className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setLines((prev) => [...prev, { accountCode: "", debit: "0", credit: "0", memo: "" }])}
                      className="font-semibold text-brand-800 hover:underline"
                    >
                      + Add Ledger Line
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-900">
                    {formatMoney(totalDebit, currencyCode)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-900">
                    {formatMoney(totalCredit, currencyCode)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 font-semibold ${
              linesValid
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            <span>{linesValid ? "Journal lines are balanced and valid." : "Ensure at least 2 valid lines and equal Debit / Credit totals."}</span>
            <span className="font-mono">Out of balance: {formatMoney(diff, currencyCode)}</span>
          </div>

          {formError ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {formError}
            </p>
          ) : null}
        </div>
      </ModalShell>

      <JournalViewerModal journalId={viewingJournalId} onClose={() => setViewingJournalId(null)} />
    </AccountingShell>
  );
}
