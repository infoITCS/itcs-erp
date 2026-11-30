import { Prisma } from "@prisma/client";
import { ValidationFailedError } from "../../common/errors/app-error";

export const EXPENSES_MODULE = "expenses" as const;
export const EXPENSE_MODULE = EXPENSES_MODULE;

export const EXPENSE_STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "POSTED", "VOID"] as const;
export type ExpenseStatusValue = (typeof EXPENSE_STATUSES)[number];

export const EXPENSE_PAYMENT_STATUSES = ["UNPAID", "PARTIALLY_PAID", "PAID", "RECONCILED"] as const;
export type ExpensePaymentStatusValue = (typeof EXPENSE_PAYMENT_STATUSES)[number];

export const EXPENSE_PAYMENT_METHODS = [
  "BANK_TRANSFER",
  "CASH",
  "CHECK",
  "CHEQUE",
  "MOBILE_WALLET",
  "ONLINE",
  "OTHER",
] as const;
export type ExpensePaymentMethodValue = (typeof EXPENSE_PAYMENT_METHODS)[number];

export const EXPENSE_LINE_TYPES = ["EXPENSE", "MILEAGE", "MEAL", "ENTERTAINMENT", "OTHER"] as const;
export type ExpenseLineTypeValue = (typeof EXPENSE_LINE_TYPES)[number];

export const OCR_STATUSES = ["PENDING", "PROCESSING", "COMPLETED", "FAILED"] as const;
export type OcrStatusValue = (typeof OCR_STATUSES)[number];

export const EXPENSE_STATUS_TRANSITIONS: Record<ExpenseStatusValue, readonly ExpenseStatusValue[]> = {
  DRAFT: ["SUBMITTED", "APPROVED", "REJECTED"],
  SUBMITTED: ["APPROVED", "REJECTED", "DRAFT"],
  APPROVED: ["POSTED", "REJECTED"],
  REJECTED: ["DRAFT"],
  POSTED: ["VOID"],
  VOID: [],
};

export const EXPENSE_PAYMENT_STATUS_TRANSITIONS: Record<
  ExpensePaymentStatusValue,
  readonly ExpensePaymentStatusValue[]
> = {
  UNPAID: ["PARTIALLY_PAID", "PAID", "RECONCILED"],
  PARTIALLY_PAID: ["PAID", "RECONCILED"],
  PAID: ["RECONCILED"],
  RECONCILED: [],
};

export const EXPENSE_MANUAL_STATUSES = EXPENSE_STATUSES;
export type ExpenseManualStatus = ExpenseStatusValue;

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatusValue, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  POSTED: "Posted",
  VOID: "Void",
};

export const EXPENSE_PAYMENT_STATUS_LABELS: Record<ExpensePaymentStatusValue, string> = {
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  RECONCILED: "Reconciled",
};

export const EXPENSE_PAYMENT_METHOD_LABELS: Record<ExpensePaymentMethodValue, string> = {
  BANK_TRANSFER: "Bank transfer",
  CASH: "Cash",
  CHECK: "Check",
  CHEQUE: "Cheque",
  MOBILE_WALLET: "Mobile wallet",
  ONLINE: "Online",
  OTHER: "Other",
};

export const EXPENSE_LINE_TYPE_LABELS: Record<ExpenseLineTypeValue, string> = {
  EXPENSE: "Expense",
  MILEAGE: "Mileage",
  MEAL: "Meal",
  ENTERTAINMENT: "Entertainment",
  OTHER: "Other",
};

export { DEFAULT_EXPENSE_ACCOUNT, DEFAULT_LIABILITY_ACCOUNT } from "../purchasing/types";

function assertTransition<TStatus extends string>(
  transitions: Record<TStatus, readonly TStatus[]>,
  labels: Record<TStatus, string>,
  document: string,
  current: TStatus,
  next: TStatus,
): void {
  if (!transitions[current]?.includes(next)) {
    throw new ValidationFailedError({
      status: [`A ${labels[current]} ${document} cannot move to ${labels[next]}`],
    });
  }
}

export function assertExpenseTransition(current: ExpenseStatusValue, next: ExpenseStatusValue): void {
  assertTransition(EXPENSE_STATUS_TRANSITIONS, EXPENSE_STATUS_LABELS, "expense", current, next);
}

export function assertExpensePaymentTransition(
  current: ExpensePaymentStatusValue,
  next: ExpensePaymentStatusValue,
): void {
  assertTransition(
    EXPENSE_PAYMENT_STATUS_TRANSITIONS,
    EXPENSE_PAYMENT_STATUS_LABELS,
    "expense payment",
    current,
    next,
  );
}

export function statusOptions<TStatus extends string>(
  statuses: readonly TStatus[],
  labels: Record<TStatus, string>,
): Array<{ value: TStatus; label: string }> {
  return statuses.map((status) => ({ value: status, label: labels[status] }));
}

export function transitionOptions<TStatus extends string>(
  transitions: Record<TStatus, readonly TStatus[]>,
  statuses: readonly TStatus[],
): Record<TStatus, readonly TStatus[]> {
  return Object.fromEntries(statuses.map((status) => [status, transitions[status]])) as Record<
    TStatus,
    readonly TStatus[]
  >;
}

export function expensePaymentStatusFromAmount(
  amountPaid: { toString(): string },
  total: { toString(): string },
): ExpensePaymentStatusValue {
  const paid = new Prisma.Decimal(amountPaid.toString());
  const due = new Prisma.Decimal(total.toString());
  if (paid.lte(0)) {
    return "UNPAID";
  }
  return paid.gte(due) ? "PAID" : "PARTIALLY_PAID";
}
