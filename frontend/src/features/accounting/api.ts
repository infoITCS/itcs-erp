import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type { Page } from "../sales/shared.tsx";
import type {
  AccountView,
  AccountingDashboardSummary,
  AccountingFormOptions,
  BankAccountView,
  BankTransactionView,
  CreateAccountInput,
  CreateBankAccountInput,
  CreateDepositInput,
  CreateJournalInput,
  CreateReceiptInput,
  CreateTransferInput,
  DepositView,
  JournalView,
  PostDocumentInput,
  ReceiptView,
  TransferView,
  UpdateAccountInput,
  UpdateBankAccountInput,
  UpdateJournalInput,
} from "./types.ts";

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

function idempotencyHeaders() {
  const key =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { "Idempotency-Key": key };
}

export type AccountingQueryParams = Record<string, string | number | boolean | undefined>;

// Dashboard & Form Options
export function getAccountingDashboard(): Promise<AccountingDashboardSummary> {
  return data(http.get<ApiSuccess<AccountingDashboardSummary>>("/api/v1/accounting/dashboard"));
}

export function getAccountingFormOptions(): Promise<AccountingFormOptions> {
  return data(http.get<ApiSuccess<AccountingFormOptions>>("/api/v1/accounting/form-options"));
}

// Chart of Accounts
export function listAccounts(params: AccountingQueryParams): Promise<Page<AccountView>> {
  return data(http.get<ApiSuccess<Page<AccountView>>>("/api/v1/accounting/accounts", { params }));
}

export function getAccount(id: string): Promise<AccountView> {
  return data(http.get<ApiSuccess<AccountView>>(`/api/v1/accounting/accounts/${id}`));
}

export function createAccount(body: CreateAccountInput): Promise<AccountView> {
  return data(http.post("/api/v1/accounting/accounts", body, { headers: idempotencyHeaders() }));
}

export function updateAccount(id: string, body: UpdateAccountInput): Promise<AccountView> {
  return data(http.patch(`/api/v1/accounting/accounts/${id}`, body));
}

export function deleteAccount(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/accounting/accounts/${id}`));
}

export function restoreAccount(id: string): Promise<AccountView> {
  return data(http.post(`/api/v1/accounting/accounts/${id}/restore`));
}

// Bank Accounts
export function listBankAccounts(params: AccountingQueryParams): Promise<Page<BankAccountView>> {
  return data(http.get<ApiSuccess<Page<BankAccountView>>>("/api/v1/accounting/bank-accounts", { params }));
}

export function getBankAccount(id: string): Promise<BankAccountView> {
  return data(http.get<ApiSuccess<BankAccountView>>(`/api/v1/accounting/bank-accounts/${id}`));
}

export function createBankAccount(body: CreateBankAccountInput): Promise<BankAccountView> {
  return data(http.post("/api/v1/accounting/bank-accounts", body, { headers: idempotencyHeaders() }));
}

export function updateBankAccount(id: string, body: UpdateBankAccountInput): Promise<BankAccountView> {
  return data(http.patch(`/api/v1/accounting/bank-accounts/${id}`, body));
}

export function deleteBankAccount(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/accounting/bank-accounts/${id}`));
}

export function restoreBankAccount(id: string): Promise<BankAccountView> {
  return data(http.post(`/api/v1/accounting/bank-accounts/${id}/restore`));
}

// Bank Activity
export function listBankTransactions(params: AccountingQueryParams): Promise<Page<BankTransactionView>> {
  return data(http.get<ApiSuccess<Page<BankTransactionView>>>("/api/v1/accounting/bank-activity", { params }));
}

export function getBankTransaction(id: string): Promise<BankTransactionView> {
  return data(http.get<ApiSuccess<BankTransactionView>>(`/api/v1/accounting/bank-activity/${id}`));
}

export function reconcileBankTransaction(id: string): Promise<BankTransactionView> {
  return data(http.post(`/api/v1/accounting/bank-activity/${id}/reconcile`));
}

export function getBankLinkOptions(): Promise<{
  invoices: Array<{ id: string; invoiceNumber: string; total: string; amountPaid: string; currencyCode: string; status: string; customer?: { displayName: string } }>;
  expenses: Array<{ id: string; expenseNumber: string; payee: string; total: string; currencyCode: string; status: string }>;
  vendorBills: Array<{ id: string; billNumber: string; total: string; amountPaid: string; currencyCode: string; status: string; vendor?: { name: string; displayName: string | null } }>;
  users: Array<{ id: string; firstName: string; lastName: string; email: string }>;
}> {
  return data(http.get("/api/v1/accounting/bank-activity/link-options"));
}

export function importBankStatement(body: {
  bankAccountId: string;
  format: "MBL" | "AL_BARAKA" | "HBL" | "FAYSAL" | "GENERIC_CSV";
  assignedUserId?: string;
  csvContent: string;
}): Promise<{ importedCount: number; items: Array<{ id: string; taskId: string; taskNumber: string }> }> {
  return data(http.post("/api/v1/accounting/bank-activity/import", body));
}

export function linkBankTransaction(
  id: string,
  body: { entityType: "INVOICE" | "EXPENSE" | "VENDOR_BILL"; entityId: string },
): Promise<BankTransactionView> {
  return data(http.post(`/api/v1/accounting/bank-activity/${id}/link`, body));
}

export function listCreditCards(): Promise<{
  items: Array<import("./types.ts").CreditCardAccountView>;
}> {
  return data(http.get("/api/v1/accounting/credit-cards"));
}

export function createCreditCard(body: {
  name: string;
  issuerBank: string;
  cardLast4: string;
  glAccountId?: string;
  currencyCode?: string;
  creditLimit?: string;
}): Promise<import("./types.ts").CreditCardAccountView> {
  return data(http.post("/api/v1/accounting/credit-cards", body));
}

export function listCreditCardTransactions(params?: {
  cardAccountId?: string;
  status?: string;
}): Promise<{ items: Array<import("./types.ts").CreditCardTransactionView> }> {
  return data(http.get("/api/v1/accounting/credit-cards/transactions", { params }));
}

export function createCreditCardTransaction(body: {
  cardAccountId: string;
  transactionDate?: string;
  merchant: string;
  description?: string;
  reference?: string;
  direction?: "CHARGE" | "SETTLEMENT" | "REFUND";
  amount: string;
  linkedEntityType?: "VENDOR_BILL" | "INVOICE" | "EXPENSE";
  linkedEntityId?: string;
}): Promise<import("./types.ts").CreditCardTransactionView> {
  return data(http.post("/api/v1/accounting/credit-cards/transactions", body));
}

export function linkCreditCardTransaction(
  id: string,
  body: { entityType: "VENDOR_BILL" | "INVOICE" | "EXPENSE"; entityId: string },
): Promise<import("./types.ts").CreditCardTransactionView> {
  return data(http.post(`/api/v1/accounting/credit-cards/transactions/${id}/link`, body));
}

export function postCreditCardTransaction(
  id: string,
): Promise<import("./types.ts").CreditCardTransactionView> {
  return data(http.post(`/api/v1/accounting/credit-cards/transactions/${id}/post`));
}

// Accounting Transactions (Journals)
export function listJournals(params: AccountingQueryParams): Promise<Page<JournalView>> {
  return data(http.get<ApiSuccess<Page<JournalView>>>("/api/v1/accounting/journals", { params }));
}

export function getJournal(id: string): Promise<JournalView> {
  return data(http.get<ApiSuccess<JournalView>>(`/api/v1/accounting/journals/${id}`));
}

export function createJournal(body: CreateJournalInput): Promise<JournalView> {
  return data(http.post("/api/v1/accounting/journals", body, { headers: idempotencyHeaders() }));
}

export function updateJournal(id: string, body: UpdateJournalInput): Promise<JournalView> {
  return data(http.patch(`/api/v1/accounting/journals/${id}`, body));
}

export function postJournal(id: string): Promise<JournalView> {
  return data(http.post(`/api/v1/accounting/journals/${id}/post`, undefined, { headers: idempotencyHeaders() }));
}

export function deleteJournal(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/accounting/journals/${id}`));
}

// Bank Deposits
export function listDeposits(params: AccountingQueryParams): Promise<Page<DepositView>> {
  return data(http.get<ApiSuccess<Page<DepositView>>>("/api/v1/accounting/deposits", { params }));
}

export function getDeposit(id: string): Promise<DepositView> {
  return data(http.get<ApiSuccess<DepositView>>(`/api/v1/accounting/deposits/${id}`));
}

export function createDeposit(body: CreateDepositInput): Promise<DepositView> {
  return data(http.post("/api/v1/accounting/deposits", body, { headers: idempotencyHeaders() }));
}

export function postDeposit(id: string, body?: PostDocumentInput): Promise<DepositView> {
  return data(http.post(`/api/v1/accounting/deposits/${id}/post`, body, { headers: idempotencyHeaders() }));
}

export function deleteDeposit(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/accounting/deposits/${id}`));
}

export function restoreDeposit(id: string): Promise<DepositView> {
  return data(http.post(`/api/v1/accounting/deposits/${id}/restore`));
}

// Bank Transfers
export function listTransfers(params: AccountingQueryParams): Promise<Page<TransferView>> {
  return data(http.get<ApiSuccess<Page<TransferView>>>("/api/v1/accounting/transfers", { params }));
}

export function getTransfer(id: string): Promise<TransferView> {
  return data(http.get<ApiSuccess<TransferView>>(`/api/v1/accounting/transfers/${id}`));
}

export function createTransfer(body: CreateTransferInput): Promise<TransferView> {
  return data(http.post("/api/v1/accounting/transfers", body, { headers: idempotencyHeaders() }));
}

export function postTransfer(id: string, body?: PostDocumentInput): Promise<TransferView> {
  return data(http.post(`/api/v1/accounting/transfers/${id}/post`, body, { headers: idempotencyHeaders() }));
}

export function deleteTransfer(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/accounting/transfers/${id}`));
}

export function restoreTransfer(id: string): Promise<TransferView> {
  return data(http.post(`/api/v1/accounting/transfers/${id}/restore`));
}

// Accounting Receipts
export function listReceipts(params: AccountingQueryParams): Promise<Page<ReceiptView>> {
  return data(http.get<ApiSuccess<Page<ReceiptView>>>("/api/v1/accounting/receipts", { params }));
}

export function getReceipt(id: string): Promise<ReceiptView> {
  return data(http.get<ApiSuccess<ReceiptView>>(`/api/v1/accounting/receipts/${id}`));
}

export function createReceipt(body: CreateReceiptInput): Promise<ReceiptView> {
  return data(http.post("/api/v1/accounting/receipts", body, { headers: idempotencyHeaders() }));
}

export function postReceipt(id: string, body?: PostDocumentInput): Promise<ReceiptView> {
  return data(http.post(`/api/v1/accounting/receipts/${id}/post`, body, { headers: idempotencyHeaders() }));
}

export function deleteReceipt(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/accounting/receipts/${id}`));
}

export function restoreReceipt(id: string): Promise<ReceiptView> {
  return data(http.post(`/api/v1/accounting/receipts/${id}/restore`));
}
