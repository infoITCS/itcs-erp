import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import {
  currencyCodeSchema,
  documentIdParamSchema,
  includeDeletedSchema,
  moneyAmountSchema,
  optionalText,
  percentageSchema,
  positiveMoneySchema,
} from "../../common/sales/validation";
import {
  EXPENSE_LINE_TYPES,
  EXPENSE_PAYMENT_METHODS,
  EXPENSE_PAYMENT_STATUSES,
  EXPENSE_STATUSES,
  OCR_STATUSES,
} from "./types";

const rateSchema = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,8})?$/, "Enter a rate with up to 8 decimal places");

export const expenseLineSchema = z
  .strictObject({
    productId: z.uuid().optional(),
    categoryId: z.uuid().optional(),
    lineType: z.enum(EXPENSE_LINE_TYPES).optional(),
    description: z.string().trim().min(1).max(1000),
    expenseDate: z.iso.date().optional(),
    quantity: positiveMoneySchema.optional(),
    unitPrice: moneyAmountSchema.optional(),
    amount: moneyAmountSchema.optional(),
    discountPercent: percentageSchema.optional(),
    taxCodeId: z.uuid().optional(),
    taxRate: percentageSchema.optional(),
    expenseAccount: optionalText(120),
    receiptUrl: optionalText(500),
    receiptNumber: optionalText(120),
    billable: z.boolean().optional(),
    reimbursable: z.boolean().optional(),
    customerId: z.uuid().optional(),
    position: z.number().int().min(0).max(10000).optional(),
  })
  .refine((line) => Boolean(line.amount) || Boolean(line.quantity && line.unitPrice), {
    message: "Provide an amount or both a quantity and unit price",
    path: ["amount"],
  });

export const attachmentSchema = z.strictObject({
  storageKey: z.string().trim().min(1).max(500),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(1).max(2147483647),
  sha256: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{64}$/, "Enter a valid SHA-256 checksum")
    .optional(),
  ocrStatus: z.enum(OCR_STATUSES).optional(),
  ocrData: z.record(z.string(), z.unknown()).optional(),
});

export const expenseAttachmentSchema = attachmentSchema;
export const createAttachmentSchema = attachmentSchema;

const documentLines = z.array(expenseLineSchema).min(1).max(200);

export const expenseListQuerySchema = listQuerySchema.extend({
  status: z.enum(EXPENSE_STATUSES).optional(),
  paymentStatus: z.enum(EXPENSE_PAYMENT_STATUSES).optional(),
  employeeId: z.uuid().optional(),
  vendorId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  includeDeleted: includeDeletedSchema,
});

export const listExpensesQuerySchema = expenseListQuerySchema;

export const createExpenseSchema = z
  .strictObject({
    employeeId: z.uuid().optional(),
    ownerUserId: z.uuid().optional(),
    reportId: z.uuid().optional(),
    vendorId: z.uuid().optional(),
    invoiceId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    categoryId: z.uuid().optional(),
    accountingCategoryId: z.uuid().optional(),
    expenseDate: z.iso.date().optional(),
    paymentDate: z.iso.date().optional(),
    paidDate: z.iso.date().optional(),
    dueDate: z.iso.date().optional(),
    merchant: z.string().trim().min(1).max(200).optional(),
    payee: z.string().trim().min(1).max(200).optional(),
    description: optionalText(4000),
    notes: optionalText(4000),
    currencyCode: currencyCodeSchema.optional(),
    exchangeRateToBase: rateSchema.optional(),
    baseCurrencyCode: currencyCodeSchema.optional(),
    paymentTermId: z.uuid().optional(),
    paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS).optional(),
    paymentStatus: z.enum(EXPENSE_PAYMENT_STATUSES).optional(),
    reconciliationReference: optionalText(120),
    lines: documentLines,
    attachments: z.array(attachmentSchema).max(50).optional(),
  })
  .refine((value) => Boolean(value.merchant ?? value.payee), {
    message: "Provide a merchant",
    path: ["merchant"],
  });

export const updateExpenseSchema = z
  .strictObject({
    employeeId: z.uuid().optional(),
    ownerUserId: z.uuid().optional(),
    vendorId: z.uuid().nullable().optional(),
    invoiceId: z.uuid().nullable().optional(),
    projectId: z.uuid().nullable().optional(),
    categoryId: z.uuid().nullable().optional(),
    accountingCategoryId: z.uuid().nullable().optional(),
    expenseDate: z.iso.date().optional(),
    paymentDate: z.iso.date().nullable().optional(),
    paidDate: z.iso.date().nullable().optional(),
    dueDate: z.iso.date().nullable().optional(),
    merchant: z.string().trim().min(1).max(200).optional(),
    payee: z.string().trim().min(1).max(200).optional(),
    description: optionalText(4000).nullable(),
    notes: optionalText(4000).nullable(),
    currencyCode: currencyCodeSchema.optional(),
    paymentTermId: z.uuid().nullable().optional(),
    paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS).nullable().optional(),
    reconciliationReference: optionalText(120).nullable(),
    lines: documentLines.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const changeExpenseStatusSchema = z.strictObject({
  status: z.enum(EXPENSE_STATUSES),
  reason: optionalText(500),
});

export const recordPaymentSchema = z.strictObject({
  amount: positiveMoneySchema,
  paymentDate: z.iso.date().optional(),
  paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS).optional(),
  reference: optionalText(120),
});

export const reconcileExpenseSchema = z
  .strictObject({
    reference: optionalText(120),
    reconciliationReference: optionalText(120),
    reconciledAt: z.iso.datetime().optional(),
  })
  .refine((value) => Boolean(value.reference ?? value.reconciliationReference), {
    message: "Provide a reconciliation reference",
    path: ["reference"],
  });

export const expenseIdParamSchema = documentIdParamSchema;
export const expenseAttachmentIdParamSchema = z.object({ id: z.uuid(), attachmentId: z.uuid() });

export const expenseAttachmentListSchema = z.array(attachmentSchema);

export { documentIdParamSchema, listQuerySchema };

export type ExpenseLineInput = z.infer<typeof expenseLineSchema>;
export type ExpenseAttachmentInput = z.infer<typeof expenseAttachmentSchema>;
export type ExpenseListQuery = z.infer<typeof expenseListQuerySchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type ChangeExpenseStatusInput = z.infer<typeof changeExpenseStatusSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type ReconcileExpenseInput = z.infer<typeof reconcileExpenseSchema>;
