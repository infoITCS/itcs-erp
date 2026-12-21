import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type {
  CurrencyRef,
  CustomerOption,
  OwnerRef,
  Page,
  PaymentTermRef,
  ProductOption,
  TaxCodeOption,
} from "../sales/shared.tsx";

export const EXPENSE_PERMISSIONS = {
  read: "expenses:read",
  create: "expenses:create",
  update: "expenses:update",
  delete: "expenses:delete",
  approve: "expenses:approve",
  post: "expenses:post",
  pay: "expenses:pay",
} as const;

export type ExpenseStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED" | "POSTED" | "VOID";
export type ExpensePaymentStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID" | "RECONCILED";
export type ExpensePaymentMethod =
  | "BANK_TRANSFER"
  | "CASH"
  | "CHECK"
  | "CHEQUE"
  | "MOBILE_WALLET"
  | "ONLINE"
  | "OTHER";
export type ExpenseLineType = "EXPENSE" | "MILEAGE" | "MEAL" | "ENTERTAINMENT" | "OTHER";
export type OcrStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export const EXPENSE_STATUSES: ExpenseStatus[] = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "POSTED", "VOID"];
export const EXPENSE_PAYMENT_STATUSES: ExpensePaymentStatus[] = [
  "UNPAID",
  "PARTIALLY_PAID",
  "PAID",
  "RECONCILED",
];
export const EXPENSE_PAYMENT_METHODS: ExpensePaymentMethod[] = [
  "BANK_TRANSFER",
  "CASH",
  "CHECK",
  "CHEQUE",
  "MOBILE_WALLET",
  "ONLINE",
  "OTHER",
];
export const EXPENSE_LINE_TYPES: ExpenseLineType[] = ["EXPENSE", "MILEAGE", "MEAL", "ENTERTAINMENT", "OTHER"];

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  POSTED: "Posted",
  VOID: "Void",
};

export const EXPENSE_PAYMENT_STATUS_LABELS: Record<ExpensePaymentStatus, string> = {
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  RECONCILED: "Reconciled",
};

export const EXPENSE_PAYMENT_METHOD_LABELS: Record<ExpensePaymentMethod, string> = {
  BANK_TRANSFER: "Bank transfer",
  CASH: "Cash",
  CHECK: "Check",
  CHEQUE: "Cheque",
  MOBILE_WALLET: "Mobile wallet",
  ONLINE: "Online",
  OTHER: "Other",
};

export const EXPENSE_LINE_TYPE_LABELS: Record<ExpenseLineType, string> = {
  EXPENSE: "Expense",
  MILEAGE: "Mileage",
  MEAL: "Meal",
  ENTERTAINMENT: "Entertainment",
  OTHER: "Other",
};

export const EXPENSE_STATUS_TRANSITIONS: Record<ExpenseStatus, ExpenseStatus[]> = {
  DRAFT: ["SUBMITTED", "APPROVED", "REJECTED"],
  SUBMITTED: ["APPROVED", "REJECTED", "DRAFT"],
  APPROVED: ["POSTED", "REJECTED"],
  REJECTED: ["DRAFT"],
  POSTED: ["VOID"],
  VOID: [],
};

export const EXPENSE_PAYMENT_STATUS_TRANSITIONS: Record<ExpensePaymentStatus, ExpensePaymentStatus[]> = {
  UNPAID: ["PARTIALLY_PAID", "PAID", "RECONCILED"],
  PARTIALLY_PAID: ["PAID", "RECONCILED"],
  PAID: ["RECONCILED"],
  RECONCILED: [],
};

export function expenseStatusLabel(status: string): string {
  return EXPENSE_STATUS_LABELS[status as ExpenseStatus] ?? status.replaceAll("_", " ");
}

export function expensePaymentStatusLabel(status: string): string {
  return EXPENSE_PAYMENT_STATUS_LABELS[status as ExpensePaymentStatus] ?? status.replaceAll("_", " ");
}

export function expensePaymentMethodLabel(method: string | null | undefined): string {
  return method ? EXPENSE_PAYMENT_METHOD_LABELS[method as ExpensePaymentMethod] ?? method : "—";
}

export function expenseLineTypeLabel(type: string | null | undefined): string {
  return type ? EXPENSE_LINE_TYPE_LABELS[type as ExpenseLineType] ?? type : EXPENSE_LINE_TYPE_LABELS.EXPENSE;
}

export function expenseDocNumber(value: { expenseNumber?: string | null; id: string }): string {
  return value.expenseNumber ?? value.id.slice(0, 8);
}

export function expenseBalance(row: Pick<Expense, "total" | "amountPaid">): number {
  return Math.max((Number(row.total) || 0) - (Number(row.amountPaid) || 0), 0);
}

export interface ExpenseVendor {
  id: string;
  vendorNumber?: string | null;
  code?: string | null;
  displayName?: string | null;
  name?: string | null;
  status?: string;
  currencyCode?: string;
  paymentTermId?: string | null;
}

export interface ExpenseCategory {
  id: string;
  code?: string | null;
  name?: string | null;
}

export type ExpenseEmployee = OwnerRef;

export interface ExpenseLine {
  id: string;
  productId: string | null;
  categoryId: string | null;
  lineType: string | null;
  description: string;
  expenseDate: string | null;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxCodeId: string | null;
  taxCode: string | null;
  taxRate: string;
  amount: string;
  lineSubtotal: string;
  lineDiscount: string;
  lineTax: string;
  lineTotal: string;
  expenseAccount: string | null;
  receiptUrl: string | null;
  receiptNumber: string | null;
  billable: boolean;
  reimbursable: boolean;
  customerId: string | null;
  position: number;
  sortOrder: number;
}

export interface ExpenseAttachment {
  id: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  ocrStatus: string | null;
  ocrData: unknown;
  uploadedById: string;
  createdAt: string;
  uploadedBy?: OwnerRef | null;
}

export interface JournalEntrySummary {
  id: string;
  journalNumber: string;
  entryNumber?: string;
  status: string;
  totalDebit: string;
  totalCredit: string;
  postedAt: string | null;
  lines?: Array<{
    id: string;
    accountCode: string;
    debit: string;
    credit: string;
    memo?: string | null;
  }>;
}

export interface Expense {
  id: string;
  expenseNumber: string;
  reportId: string | null;
  employeeId: string;
  ownerUserId: string;
  vendorId: string | null;
  invoiceId?: string | null;
  projectId?: string | null;
  categoryId: string | null;
  accountingCategoryId: string | null;
  merchant: string;
  payee: string;
  description: string | null;
  notes: string | null;
  status: ExpenseStatus;
  paymentStatus: ExpensePaymentStatus;
  currencyCode: string;
  exchangeRateToBase: string | null;
  baseCurrencyCode: string | null;
  paymentTermId: string | null;
  paymentMethod: ExpensePaymentMethod | null;
  reconciliationReference: string | null;
  bankReference?: string | null;
  reconciledAt: string | null;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase: string | null;
  amountPaid: string;
  expenseDate: string;
  paymentDate: string | null;
  paidDate: string | null;
  dueDate: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  voidedAt?: string | null;
  journalEntryId: string | null;
  journalEntry?: JournalEntrySummary | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  employee?: ExpenseEmployee | null;
  vendor?: ExpenseVendor | null;
  category?: ExpenseCategory | null;
  currency?: CurrencyRef | null;
  paymentTerm?: PaymentTermRef | null;
  lines: ExpenseLine[];
  attachments: ExpenseAttachment[];
  _count?: { lines?: number; attachments?: number };
}

export interface ExpenseFormOptions {
  employees: ExpenseEmployee[];
  vendors: ExpenseVendor[];
  categories: ExpenseCategory[];
  currencies: CurrencyRef[];
  paymentTerms: PaymentTermRef[];
  products: ProductOption[];
  taxCodes: TaxCodeOption[];
  customers: CustomerOption[];
  statuses: Array<{ value: ExpenseStatus; label: string }>;
  statusTransitions: Record<ExpenseStatus, ExpenseStatus[]>;
  paymentStatuses: Array<{ value: ExpensePaymentStatus; label: string }>;
  paymentStatusTransitions: Record<ExpensePaymentStatus, ExpensePaymentStatus[]>;
  paymentMethods: Array<{ value: ExpensePaymentMethod; label: string }>;
}

export interface ExpenseLineWrite {
  productId?: string;
  categoryId?: string;
  lineType?: ExpenseLineType;
  description: string;
  expenseDate?: string;
  quantity?: string;
  unitPrice?: string;
  amount?: string;
  discountPercent?: string;
  taxCodeId?: string;
  taxRate?: string;
  expenseAccount?: string;
  receiptUrl?: string;
  receiptNumber?: string;
  billable?: boolean;
  reimbursable?: boolean;
  customerId?: string;
  position?: number;
}

export interface ExpenseWrite {
  employeeId?: string;
  ownerUserId?: string;
  reportId?: string;
  vendorId?: string;
  invoiceId?: string;
  projectId?: string;
  categoryId?: string;
  accountingCategoryId?: string;
  expenseDate?: string;
  paymentDate?: string;
  paidDate?: string;
  dueDate?: string;
  merchant?: string;
  payee?: string;
  description?: string;
  notes?: string;
  currencyCode?: string;
  exchangeRateToBase?: string;
  baseCurrencyCode?: string;
  paymentTermId?: string;
  paymentMethod?: ExpensePaymentMethod;
  paymentStatus?: ExpensePaymentStatus;
  reconciliationReference?: string;
  lines: ExpenseLineWrite[];
}

export interface ExpenseUpdate {
  employeeId?: string | null;
  ownerUserId?: string | null;
  reportId?: string | null;
  vendorId?: string | null;
  invoiceId?: string | null;
  projectId?: string | null;
  categoryId?: string | null;
  accountingCategoryId?: string | null;
  expenseDate?: string | null;
  paymentDate?: string | null;
  paidDate?: string | null;
  dueDate?: string | null;
  merchant?: string | null;
  payee?: string | null;
  description?: string | null;
  notes?: string | null;
  currencyCode?: string | null;
  exchangeRateToBase?: string | null;
  baseCurrencyCode?: string | null;
  paymentTermId?: string | null;
  paymentMethod?: ExpensePaymentMethod | null;
  reconciliationReference?: string | null;
  lines?: ExpenseLineWrite[];
}

export interface ExpensePaymentWrite {
  amount: string;
  paymentDate?: string;
  paymentMethod?: ExpensePaymentMethod;
  reference?: string;
}

export interface ExpenseReconcileWrite {
  reference?: string;
  reconciliationReference?: string;
  reconciledAt?: string;
}

export interface ExpenseAttachmentWrite {
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  ocrStatus?: OcrStatus;
  ocrData?: Record<string, unknown>;
}

type ProductOptionApi = Omit<ProductOption, "taxCode"> & { taxCode?: string | { code?: string | null } | null };
type CustomerOptionApi = CustomerOption & { paymentTermId?: string | null };

function normalizeProductOption(product: ProductOptionApi): ProductOption {
  const taxCode = typeof product.taxCode === "string" ? product.taxCode : product.taxCode?.code ?? null;
  return { ...product, taxCode };
}

function normalizeCustomerOption(customer: CustomerOptionApi): CustomerOption {
  return { ...customer, paymentTermId: customer.paymentTermId ?? null };
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listExpenses(params: Record<string, string | number | boolean | undefined>): Promise<Page<Expense>> {
  return data(http.get<ApiSuccess<Page<Expense>>>("/api/v1/expenses", { params }));
}

export function getExpenseFormOptions(): Promise<ExpenseFormOptions> {
  return data(http.get<ApiSuccess<ExpenseFormOptions>>("/api/v1/expenses/form-options")).then((options) => ({
    ...options,
    products: (options.products ?? []).map((product) => normalizeProductOption(product as ProductOptionApi)),
    customers: (options.customers ?? []).map((customer) => normalizeCustomerOption(customer as CustomerOptionApi)),
  }));
}

export function getExpense(id: string): Promise<Expense & { journalEntry: JournalEntrySummary | null }> {
  return data(http.get<ApiSuccess<Expense & { journalEntry: JournalEntrySummary | null }>>(`/api/v1/expenses/${id}`));
}

export function createExpense(body: ExpenseWrite): Promise<Expense> {
  return data(http.post("/api/v1/expenses", body));
}

export function updateExpense(id: string, body: ExpenseUpdate): Promise<Expense> {
  return data(http.patch(`/api/v1/expenses/${id}`, body));
}

export function changeExpenseStatus(id: string, status: ExpenseStatus, reason?: string): Promise<Expense> {
  return data(http.post(`/api/v1/expenses/${id}/status`, { status, reason: reason || undefined }));
}

export function recordExpensePayment(id: string, body: ExpensePaymentWrite): Promise<Expense> {
  return data(http.post(`/api/v1/expenses/${id}/payment`, body));
}

export function reconcileExpense(id: string, body: ExpenseReconcileWrite): Promise<Expense> {
  return data(http.post(`/api/v1/expenses/${id}/reconcile`, body));
}

export function addExpenseAttachment(id: string, body: ExpenseAttachmentWrite): Promise<ExpenseAttachment> {
  return data(http.post(`/api/v1/expenses/${id}/attachments`, body));
}

export function removeExpenseAttachment(id: string, attachmentId: string): Promise<{ id: string }> {
  return data(http.delete(`/api/v1/expenses/${id}/attachments/${attachmentId}`));
}

export function postExpense(id: string): Promise<Expense> {
  return data(http.post(`/api/v1/expenses/${id}/post`));
}

export function deleteExpense(id: string): Promise<{ id: string }> {
  return data(http.delete(`/api/v1/expenses/${id}`));
}

export function restoreExpense(id: string): Promise<Expense> {
  return data(http.post(`/api/v1/expenses/${id}/restore`));
}
