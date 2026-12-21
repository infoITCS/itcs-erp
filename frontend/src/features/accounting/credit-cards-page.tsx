import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { FormField } from "@/components/forms/FormField.tsx";
import { Modal } from "@/components/modals/Modal.tsx";
import { DataTable, type DataTableColumn } from "@/components/tables/DataTable.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { getApiErrorMessage } from "@/utils/api-error.ts";
import {
  createCreditCard,
  createCreditCardTransaction,
  getBankLinkOptions,
  linkCreditCardTransaction,
  listCreditCards,
  listCreditCardTransactions,
  postCreditCardTransaction,
} from "./api.ts";
import { AccountingShell, useAccountingPermissions } from "./shared.tsx";
import type { CreditCardTransactionView } from "./types.ts";

export default function CreditCardsPage() {
  const queryClient = useQueryClient();
  const { canCreate, canUpdate, canManage } = useAccountingPermissions();
  const canLink = canUpdate || canManage;

  const [selectedCardId, setSelectedCardId] = useState("");
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [txnModalOpen, setTxnModalOpen] = useState(false);
  const [linkTxn, setLinkTxn] = useState<CreditCardTransactionView | null>(null);

  // Card form
  const [name, setName] = useState("");
  const [issuerBank, setIssuerBank] = useState("Meezan Bank");
  const [cardLast4, setCardLast4] = useState("");
  const [creditLimit, setCreditLimit] = useState("500000");

  // Txn form
  const [txnCardId, setTxnCardId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [direction, setDirection] = useState<"CHARGE" | "SETTLEMENT" | "REFUND">("CHARGE");
  const [amount, setAmount] = useState("");
  const [txnDate, setTxnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [linkType, setLinkType] = useState<"VENDOR_BILL" | "INVOICE" | "EXPENSE">("EXPENSE");
  const [linkEntityId, setLinkEntityId] = useState("");

  const cards = useQuery({ queryKey: ["accounting", "credit-cards"], queryFn: listCreditCards });
  const txns = useQuery({
    queryKey: ["accounting", "credit-cards", "transactions", selectedCardId],
    queryFn: () => listCreditCardTransactions({ cardAccountId: selectedCardId || undefined }),
  });
  const linkOptions = useQuery({
    queryKey: ["accounting", "bank-activity", "link-options"],
    queryFn: getBankLinkOptions,
    enabled: Boolean(linkTxn) || txnModalOpen,
  });

  const saveCard = useMutation({
    mutationFn: () => createCreditCard({ name, issuerBank, cardLast4, creditLimit }),
    onSuccess: async () => {
      setCardModalOpen(false);
      setName("");
      setCardLast4("");
      await queryClient.invalidateQueries({ queryKey: ["accounting", "credit-cards"] });
    },
  });

  const saveTxn = useMutation({
    mutationFn: () =>
      createCreditCardTransaction({
        cardAccountId: txnCardId || cards.data?.items[0]?.id || "",
        transactionDate: txnDate,
        merchant,
        direction,
        amount,
        reference: reference || undefined,
        description: description || undefined,
        linkedEntityType: linkEntityId ? linkType : undefined,
        linkedEntityId: linkEntityId || undefined,
      }),
    onSuccess: async () => {
      setTxnModalOpen(false);
      setMerchant("");
      setAmount("");
      setReference("");
      setDescription("");
      setLinkEntityId("");
      await queryClient.invalidateQueries({ queryKey: ["accounting", "credit-cards"] });
    },
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      linkCreditCardTransaction(linkTxn!.id, {
        entityType: linkType,
        entityId: linkEntityId,
      }),
    onSuccess: async () => {
      setLinkTxn(null);
      setLinkEntityId("");
      await queryClient.invalidateQueries({ queryKey: ["accounting", "credit-cards"] });
    },
  });

  const postMutation = useMutation({
    mutationFn: postCreditCardTransaction,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["accounting", "credit-cards"] });
      await queryClient.invalidateQueries({ queryKey: ["accounting", "journals"] });
    },
  });

  const cardRows = cards.data?.items ?? [];
  const txnRows = txns.data?.items ?? [];

  const entityChoices =
    linkType === "INVOICE"
      ? (linkOptions.data?.invoices ?? []).map((i) => ({
          id: i.id,
          label: `${i.invoiceNumber} · ${i.customer?.displayName ?? ""} (${i.currencyCode} ${i.total})`,
        }))
      : linkType === "VENDOR_BILL"
        ? (linkOptions.data?.vendorBills ?? []).map((b) => ({
            id: b.id,
            label: `${b.billNumber} · ${b.vendor?.displayName ?? b.vendor?.name ?? ""} (${b.currencyCode} ${b.total})`,
          }))
        : (linkOptions.data?.expenses ?? []).map((e) => ({
            id: e.id,
            label: `${e.expenseNumber} · ${e.payee} (${e.currencyCode} ${e.total})`,
          }));

  const columns: DataTableColumn<CreditCardTransactionView>[] = [
    {
      id: "date",
      header: "Date",
      cell: (row) => <span className="text-xs text-slate-600">{formatDate(row.transactionDate)}</span>,
    },
    {
      id: "card",
      header: "Card",
      cell: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-900">{row.cardAccount?.name ?? "Card"}</p>
          <p className="text-slate-500">
            {row.cardAccount?.issuerBank} ·•••{row.cardAccount?.cardLast4}
          </p>
        </div>
      ),
    },
    {
      id: "merchant",
      header: "Merchant / Reference",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.merchant}</p>
          {row.reference ? <p className="text-xs text-slate-500">Ref: {row.reference}</p> : null}
        </div>
      ),
    },
    {
      id: "linked",
      header: "Linked Record",
      cell: (row) =>
        row.linkedEntityLabel ? (
          <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-medium text-indigo-800">
            {row.linkedEntityType}: {row.linkedEntityLabel}
          </span>
        ) : (
          <span className="text-xs text-slate-400">Unlinked</span>
        ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusPill status={row.status} />,
    },
    {
      id: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => (
        <span className="font-mono font-semibold tabular-nums text-slate-900">
          {formatMoney(row.amount, row.currencyCode)}
        </span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex justify-end gap-1.5">
          {canLink ? (
            <Button
              variant="secondary"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setLinkTxn(row);
                setLinkType(row.linkedEntityType ?? "EXPENSE");
                setLinkEntityId(row.linkedEntityId ?? "");
              }}
            >
              Link
            </Button>
          ) : null}
          {row.status !== "POSTED" && canManage ? (
            <Button
              className="h-7 px-2 text-xs"
              onClick={() => postMutation.mutate(row.id)}
              disabled={postMutation.isPending}
            >
              Post GL
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  function handleSaveCard(e: FormEvent) {
    e.preventDefault();
    saveCard.mutate();
  }

  function handleSaveTxn(e: FormEvent) {
    e.preventDefault();
    saveTxn.mutate();
  }

  function handleLinkSubmit(e: FormEvent) {
    e.preventDefault();
    linkMutation.mutate();
  }

  return (
    <AccountingShell
      title="Corporate Credit Cards"
      description="Manage corporate credit cards, record card charges or settlements, link them to Bills, Invoices, or Expenses, and post to the General Ledger."
      actions={
        <div className="flex flex-wrap gap-2">
          {canCreate ? (
            <Button variant="secondary" onClick={() => setCardModalOpen(true)}>
              New Credit Card
            </Button>
          ) : null}
          {canCreate && cardRows.length > 0 ? (
            <Button
              onClick={() => {
                setTxnCardId(selectedCardId || cardRows[0]?.id || "");
                setTxnModalOpen(true);
              }}
            >
              Record Card Payment
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cardRows.map((card) => {
          const active = selectedCardId === card.id;
          return (
            <div
              key={card.id}
              onClick={() => setSelectedCardId(active ? "" : card.id)}
              className={`cursor-pointer rounded-xl border p-4 transition ${
                active
                  ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-950">{card.name}</p>
                  <p className="text-xs text-slate-500">
                    {card.issuerBank} · •••• {card.cardLast4}
                  </p>
                </div>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                  GL {card.glAccount?.code ?? "21000"}
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-2">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Card Balance</span>
                  <p className="text-base font-black text-slate-950">
                    {formatMoney(card.currentBalance, card.currencyCode)}
                  </p>
                </div>
                <span className="text-xs text-slate-500">Limit {formatMoney(card.creditLimit, card.currencyCode)}</span>
              </div>
            </div>
          );
        })}
      </div>

      {postMutation.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {getApiErrorMessage(postMutation.error)}
        </div>
      ) : null}

      <DataTable
        columns={columns}
        rows={txnRows}
        getRowId={(row) => row.id}
        isLoading={txns.isPending}
        emptyMessage="No credit card transactions yet. Add a card and record card charges or settlements."
      />

      <Modal open={cardModalOpen} title="Add Corporate Credit Card" onClose={() => setCardModalOpen(false)}>
        <form className="flex flex-col gap-3" onSubmit={handleSaveCard}>
          {saveCard.isError ? (
            <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{getApiErrorMessage(saveCard.error)}</p>
          ) : null}
          <FormField htmlFor="cc-name" label="Card Label" required>
            <Input id="cc-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="ITCS Corporate Visa" />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField htmlFor="cc-bank" label="Issuer Bank" required>
              <Input id="cc-bank" required value={issuerBank} onChange={(e) => setIssuerBank(e.target.value)} />
            </FormField>
            <FormField htmlFor="cc-last4" label="Last 4 Digits" required>
              <Input id="cc-last4" required maxLength={8} value={cardLast4} onChange={(e) => setCardLast4(e.target.value)} placeholder="4242" />
            </FormField>
          </div>
          <FormField htmlFor="cc-limit" label="Credit Limit">
            <Input id="cc-limit" inputMode="decimal" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCardModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveCard.isPending}>
              {saveCard.isPending ? "Saving…" : "Save Card"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={txnModalOpen} title="Record Credit Card Transaction" onClose={() => setTxnModalOpen(false)}>
        <form className="flex flex-col gap-3" onSubmit={handleSaveTxn}>
          {saveTxn.isError ? (
            <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">{getApiErrorMessage(saveTxn.error)}</p>
          ) : null}
          <FormField htmlFor="cct-card" label="Credit Card" required>
            <select
              id="cct-card"
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={txnCardId}
              onChange={(e) => setTxnCardId(e.target.value)}
            >
              {cardRows.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (•••• {c.cardLast4})
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField htmlFor="cct-date" label="Date" required>
              <Input id="cct-date" type="date" required value={txnDate} onChange={(e) => setTxnDate(e.target.value)} />
            </FormField>
            <FormField htmlFor="cct-dir" label="Type" required>
              <select
                id="cct-dir"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={direction}
                onChange={(e) => setDirection(e.target.value as "CHARGE" | "SETTLEMENT" | "REFUND")}
              >
                <option value="CHARGE">Card Charge</option>
                <option value="SETTLEMENT">Card Settlement</option>
                <option value="REFUND">Refund</option>
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField htmlFor="cct-merchant" label="Merchant / Payee" required>
              <Input id="cct-merchant" required value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="AWS / Google Ads / Vendor" />
            </FormField>
            <FormField htmlFor="cct-amount" label="Amount" required>
              <Input id="cct-amount" required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField htmlFor="cct-link-type" label="Link Type (Optional)">
              <select
                id="cct-link-type"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={linkType}
                onChange={(e) => {
                  setLinkType(e.target.value as "VENDOR_BILL" | "INVOICE" | "EXPENSE");
                  setLinkEntityId("");
                }}
              >
                <option value="EXPENSE">Expense</option>
                <option value="VENDOR_BILL">Vendor Bill</option>
                <option value="INVOICE">Invoice</option>
              </select>
            </FormField>
            <FormField htmlFor="cct-link-id" label="Link To Record">
              <select
                id="cct-link-id"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={linkEntityId}
                onChange={(e) => setLinkEntityId(e.target.value)}
              >
                <option value="">None (link later)</option>
                {entityChoices.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <FormField htmlFor="cct-ref" label="Reference">
            <Input id="cct-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTxnModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveTxn.isPending}>
              {saveTxn.isPending ? "Saving…" : "Record Transaction"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(linkTxn)} title="Link Card Transaction" onClose={() => setLinkTxn(null)}>
        <form className="flex flex-col gap-3" onSubmit={handleLinkSubmit}>
          <FormField htmlFor="link-cc-type" label="Record Type" required>
            <select
              id="link-cc-type"
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={linkType}
              onChange={(e) => {
                setLinkType(e.target.value as "VENDOR_BILL" | "INVOICE" | "EXPENSE");
                setLinkEntityId("");
              }}
            >
              <option value="EXPENSE">Expense</option>
              <option value="VENDOR_BILL">Vendor Bill</option>
              <option value="INVOICE">Invoice</option>
            </select>
          </FormField>
          <FormField htmlFor="link-cc-id" label="Target Document" required>
            <select
              id="link-cc-id"
              required
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              value={linkEntityId}
              onChange={(e) => setLinkEntityId(e.target.value)}
            >
              <option value="">Select record…</option>
              {entityChoices.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLinkTxn(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={linkMutation.isPending || !linkEntityId}>
              {linkMutation.isPending ? "Linking…" : "Save Link"}
            </Button>
          </div>
        </form>
      </Modal>
    </AccountingShell>
  );
}
