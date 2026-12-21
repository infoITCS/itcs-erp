export const ACCOUNT_TYPES = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;
export type AccountTypeValue = (typeof ACCOUNT_TYPES)[number];

export const NORMAL_BALANCES = ["DEBIT", "CREDIT"] as const;
export type NormalBalanceValue = (typeof NORMAL_BALANCES)[number];

export const DOCUMENT_STATUSES = ["DRAFT", "POSTED"] as const;
export type DocumentStatusValue = (typeof DOCUMENT_STATUSES)[number];

export const BANK_TRANSACTION_DIRECTIONS = ["DEBIT", "CREDIT"] as const;
export type BankTransactionDirectionValue = (typeof BANK_TRANSACTION_DIRECTIONS)[number];

export const BANK_TRANSACTION_STATUSES = ["PENDING", "RECONCILED"] as const;
export type BankTransactionStatusValue = (typeof BANK_TRANSACTION_STATUSES)[number];

export const RECEIPT_METHODS = ["CASH", "BANK_TRANSFER", "CHEQUE", "CARD", "ONLINE", "OTHER"] as const;
export type ReceiptMethodValue = (typeof RECEIPT_METHODS)[number];

export const JOURNAL_SOURCE_TYPES = [
  "MANUAL_JOURNAL",
  "BANK_DEPOSIT",
  "BANK_TRANSFER",
  "ACCOUNTING_RECEIPT",
] as const;

export const ACCOUNT_TYPE_LABELS: Record<AccountTypeValue, string> = {
  ASSET: "Asset",
  LIABILITY: "Liability",
  EQUITY: "Equity",
  REVENUE: "Revenue",
  EXPENSE: "Expense",
};

export const RECEIPT_METHOD_LABELS: Record<ReceiptMethodValue, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
  ONLINE: "Online",
  OTHER: "Other",
};

export const SOURCE_TYPE_LABELS: Record<string, string> = {
  MANUAL_JOURNAL: "Manual Journal",
  BANK_DEPOSIT: "Bank Deposit",
  BANK_TRANSFER: "Bank Transfer",
  ACCOUNTING_RECEIPT: "Accounting Receipt",
  JOURNAL_ENTRY: "Journal Entry",
};

export interface AccountView {
  id: string;
  code: string;
  name: string;
  accountType: AccountTypeValue;
  normalBalance: NormalBalanceValue;
  parentId: string | null;
  parentName: string | null;
  description: string | null;
  currencyCode: string;
  isBank: boolean;
  isCash: boolean;
  isActive: boolean;
  isSystem: boolean;
  deletedAt: string | null;
  balance: string;
  createdAt: string;
}

export interface BankAccountView {
  id: string;
  glAccountId: string;
  glAccountCode: string;
  name: string;
  bankName: string;
  accountNumber: string;
  iban: string | null;
  branch: string | null;
  currencyCode: string;
  openingBalance: string;
  balance: string;
  isActive: boolean;
  deletedAt: string | null;
  createdAt: string;
}

export interface JournalLineView {
  id: string;
  accountCode: string;
  accountName: string | null;
  debit: string;
  credit: string;
  memo: string | null;
  sortOrder: number;
}

export interface JournalView {
  id: string;
  entryNumber: string;
  entryDate: string;
  sourceType: string;
  sourceId: string;
  description: string | null;
  currencyCode: string;
  status: DocumentStatusValue;
  debitTotal: string;
  creditTotal: string;
  postedAt: string | null;
  createdAt: string;
  lines: JournalLineView[];
}

export interface BankTransactionView {
  id: string;
  bankAccountId: string;
  bankAccountName: string;
  journalEntryId: string | null;
  journalNumber: string | null;
  transactionDate: string;
  description: string;
  reference: string | null;
  direction: BankTransactionDirectionValue;
  amount: string;
  balanceAfter: string;
  category: string | null;
  status: BankTransactionStatusValue;
  sourceType: string;
  sourceId: string;
  bankFormat?: string | null;
  linkedEntityType?: "INVOICE" | "EXPENSE" | "VENDOR_BILL" | null;
  linkedEntityId?: string | null;
  linkedEntityLabel?: string | null;
  taskId?: string | null;
  reconciledAt?: string | null;
  createdAt: string;
}

export type BankStatementFormat = "MBL" | "AL_BARAKA" | "HBL" | "FAYSAL" | "GENERIC_CSV";

export interface CreditCardAccountView {
  id: string;
  name: string;
  issuerBank: string;
  cardLast4: string;
  currencyCode: string;
  creditLimit: string;
  currentBalance: string;
  isActive: boolean;
  glAccount?: { id: string; code: string; name: string };
  transactionCount: number;
}

export interface CreditCardTransactionView {
  id: string;
  cardAccountId: string;
  transactionDate: string;
  merchant: string;
  description: string | null;
  reference: string | null;
  direction: "CHARGE" | "SETTLEMENT" | "REFUND";
  amount: string;
  currencyCode: string;
  linkedEntityType: "VENDOR_BILL" | "INVOICE" | "EXPENSE" | null;
  linkedEntityId: string | null;
  linkedEntityLabel: string | null;
  status: "UNLINKED" | "LINKED" | "POSTED";
  postedAt: string | null;
  cardAccount?: { id: string; name: string; issuerBank: string; cardLast4: string };
  journalEntry?: { id: string; entryNumber: string } | null;
}

export interface DepositView {
  id: string;
  depositNumber: string;
  bankAccountId: string;
  bankAccountName: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  journalEntryId: string | null;
  journalNumber: string | null;
  depositDate: string;
  payerName: string | null;
  amount: string;
  currencyCode: string;
  reference: string | null;
  notes: string | null;
  status: DocumentStatusValue;
  postedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface TransferView {
  id: string;
  transferNumber: string;
  fromBankAccountId: string;
  fromBankAccountName: string;
  fromAccountCode: string;
  toBankAccountId: string;
  toBankAccountName: string;
  toAccountCode: string;
  journalEntryId: string | null;
  journalNumber: string | null;
  transferDate: string;
  amount: string;
  currencyCode: string;
  reference: string | null;
  notes: string | null;
  status: DocumentStatusValue;
  postedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface ReceiptView {
  id: string;
  receiptNumber: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  bankAccountId: string | null;
  bankAccountName: string | null;
  journalEntryId: string | null;
  journalNumber: string | null;
  receiptDate: string;
  payerName: string;
  method: ReceiptMethodValue;
  amount: string;
  currencyCode: string;
  reference: string | null;
  notes: string | null;
  status: DocumentStatusValue;
  postedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface AccountBalanceView {
  code: string;
  name: string;
  accountType: AccountTypeValue;
  normalBalance: NormalBalanceValue;
  isCash: boolean;
  debit: string;
  credit: string;
  balance: string;
}

export interface AccountingDashboardSummary {
  generatedAt: string;
  currencyCode: string;
  totals: {
    bankBalance: string;
    cashBalance: string;
    postedJournals: number;
    pendingTransactions: number;
    depositsThisMonth: string;
    receiptsThisMonth: string;
    transfersThisMonth: string;
  };
  accountBalances: AccountBalanceView[];
  monthly: Array<{ month: string; debits: string; credits: string }>;
  recentActivity: BankTransactionView[];
  bankAccounts: BankAccountView[];
}

export interface AccountingFormOptions {
  accounts: Array<{
    id: string;
    code: string;
    name: string;
    accountType: AccountTypeValue;
    isBank: boolean;
    isCash: boolean;
  }>;
  bankAccounts: Array<{
    id: string;
    name: string;
    accountNumber: string;
    currencyCode: string;
    glAccountCode: string;
  }>;
  currencies: string[];
  accountTypes: Array<{ value: AccountTypeValue; label: string }>;
  normalBalances: Array<{ value: NormalBalanceValue; label: string }>;
  statuses: Array<{ value: DocumentStatusValue; label: string }>;
  transactionStatuses: Array<{ value: BankTransactionStatusValue; label: string }>;
  receiptMethods: Array<{ value: ReceiptMethodValue; label: string }>;
}

export interface CreateAccountInput {
  code: string;
  name: string;
  accountType: AccountTypeValue;
  normalBalance?: NormalBalanceValue;
  parentId?: string;
  description?: string;
  currencyCode?: string;
  isBank?: boolean;
  isCash?: boolean;
}

export interface UpdateAccountInput {
  name?: string;
  normalBalance?: NormalBalanceValue;
  parentId?: string | null;
  description?: string | null;
  isActive?: boolean;
  isBank?: boolean;
  isCash?: boolean;
}

export interface CreateBankAccountInput {
  glAccountId: string;
  name: string;
  bankName: string;
  accountNumber: string;
  iban?: string;
  branch?: string;
  currencyCode?: string;
  openingBalance?: string;
}

export interface UpdateBankAccountInput {
  name?: string;
  bankName?: string;
  iban?: string | null;
  branch?: string | null;
  isActive?: boolean;
}

export interface JournalLineInput {
  accountCode: string;
  debit: string;
  credit: string;
  memo?: string;
}

export interface CreateJournalInput {
  entryDate?: string;
  description?: string;
  currencyCode?: string;
  lines: JournalLineInput[];
}

export interface UpdateJournalInput {
  entryDate?: string;
  description?: string | null;
  lines?: JournalLineInput[];
}

export interface CreateDepositInput {
  bankAccountId: string;
  accountId: string;
  depositDate?: string;
  payerName?: string;
  amount: string;
  currencyCode?: string;
  reference?: string;
  notes?: string;
}

export interface CreateTransferInput {
  fromBankAccountId: string;
  toBankAccountId: string;
  transferDate?: string;
  amount: string;
  currencyCode?: string;
  reference?: string;
  notes?: string;
}

export interface CreateReceiptInput {
  accountId: string;
  bankAccountId?: string;
  receiptDate?: string;
  payerName: string;
  method: ReceiptMethodValue;
  amount: string;
  currencyCode?: string;
  reference?: string;
  notes?: string;
}

export interface PostDocumentInput {
  description?: string;
  lines?: JournalLineInput[];
}
