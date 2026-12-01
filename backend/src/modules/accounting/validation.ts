import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import {
  currencyCodeSchema,
  documentIdParamSchema,
  includeDeletedSchema,
  moneyAmountSchema,
  optionalText,
  positiveMoneySchema,
} from "../../common/sales/validation";
import {
  ACCOUNT_TYPES,
  BANK_TRANSACTION_DIRECTIONS,
  BANK_TRANSACTION_STATUSES,
  DOCUMENT_STATUSES,
  NORMAL_BALANCES,
  RECEIPT_METHODS,
} from "./types";

const activeSchema = z
  .enum(["true", "false"])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === "true"));

const accountCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Use letters, numbers, dots, dashes or underscores");

export const accountingIdParamSchema = documentIdParamSchema;

export const accountListQuerySchema = listQuerySchema.extend({
  accountType: z.enum(ACCOUNT_TYPES).optional(),
  active: activeSchema,
  includeDeleted: includeDeletedSchema,
});

export const bankAccountListQuerySchema = listQuerySchema.extend({
  active: activeSchema,
  includeDeleted: includeDeletedSchema,
});

export const bankTransactionListQuerySchema = listQuerySchema.extend({
  bankAccountId: z.uuid().optional(),
  direction: z.enum(BANK_TRANSACTION_DIRECTIONS).optional(),
  status: z.enum(BANK_TRANSACTION_STATUSES).optional(),
  sourceType: optionalText(64),
});

export const journalListQuerySchema = listQuerySchema.extend({
  status: z.enum(DOCUMENT_STATUSES).optional(),
  sourceType: optionalText(64),
});

export const depositListQuerySchema = listQuerySchema.extend({
  bankAccountId: z.uuid().optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  includeDeleted: includeDeletedSchema,
});

export const transferListQuerySchema = listQuerySchema.extend({
  bankAccountId: z.uuid().optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  includeDeleted: includeDeletedSchema,
});

export const receiptListQuerySchema = listQuerySchema.extend({
  bankAccountId: z.uuid().optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  method: z.enum(RECEIPT_METHODS).optional(),
  includeDeleted: includeDeletedSchema,
});

export const createAccountSchema = z
  .strictObject({
    code: accountCodeSchema,
    name: z.string().trim().min(2).max(160),
    accountType: z.enum(ACCOUNT_TYPES),
    normalBalance: z.enum(NORMAL_BALANCES).optional(),
    parentId: z.uuid().optional(),
    description: optionalText(500),
    currencyCode: currencyCodeSchema.optional(),
    isBank: z.boolean().optional(),
    isCash: z.boolean().optional(),
  })
  .refine((value) => !(value.isBank && value.isCash), {
    message: "An account cannot be both a bank and a cash account",
    path: ["isBank"],
  });

export const updateAccountSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(160).optional(),
    normalBalance: z.enum(NORMAL_BALANCES).optional(),
    parentId: z.uuid().nullable().optional(),
    description: optionalText(500).nullable(),
    isActive: z.boolean().optional(),
    isBank: z.boolean().optional(),
    isCash: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const createBankAccountSchema = z.strictObject({
  glAccountId: z.uuid(),
  name: z.string().trim().min(2).max(160),
  bankName: z.string().trim().min(2).max(160),
  accountNumber: z.string().trim().min(2).max(80),
  iban: optionalText(80),
  branch: optionalText(120),
  currencyCode: currencyCodeSchema.optional(),
  openingBalance: moneyAmountSchema.optional(),
});

export const updateBankAccountSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(160).optional(),
    bankName: z.string().trim().min(2).max(160).optional(),
    iban: optionalText(80).nullable(),
    branch: optionalText(120).nullable(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const journalLineSchema = z
  .strictObject({
    accountCode: accountCodeSchema,
    debit: moneyAmountSchema,
    credit: moneyAmountSchema,
    memo: optionalText(500),
  })
  .refine((line) => Number(line.debit) > 0 !== Number(line.credit) > 0, {
    message: "Each line must be either a debit or a credit, not both",
    path: ["debit"],
  });

export const createJournalSchema = z.strictObject({
  entryDate: z.iso.date().optional(),
  description: optionalText(1000),
  currencyCode: currencyCodeSchema.optional(),
  lines: z.array(journalLineSchema).min(2).max(200),
});

export const updateJournalSchema = z
  .strictObject({
    entryDate: z.iso.date().optional(),
    description: optionalText(1000).nullable(),
    lines: z.array(journalLineSchema).min(2).max(200).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const createDepositSchema = z.strictObject({
  bankAccountId: z.uuid(),
  accountId: z.uuid(),
  depositDate: z.iso.date().optional(),
  payerName: optionalText(160),
  amount: positiveMoneySchema,
  currencyCode: currencyCodeSchema.optional(),
  reference: optionalText(120),
  notes: optionalText(2000),
});

export const createTransferSchema = z
  .strictObject({
    fromBankAccountId: z.uuid(),
    toBankAccountId: z.uuid(),
    transferDate: z.iso.date().optional(),
    amount: positiveMoneySchema,
    currencyCode: currencyCodeSchema.optional(),
    reference: optionalText(120),
    notes: optionalText(2000),
  })
  .refine((value) => value.fromBankAccountId !== value.toBankAccountId, {
    message: "Select two different bank accounts",
    path: ["toBankAccountId"],
  });

export const createReceiptSchema = z.strictObject({
  accountId: z.uuid(),
  bankAccountId: z.uuid().optional(),
  receiptDate: z.iso.date().optional(),
  payerName: z.string().trim().min(2).max(160),
  method: z.enum(RECEIPT_METHODS),
  amount: positiveMoneySchema,
  currencyCode: currencyCodeSchema.optional(),
  reference: optionalText(120),
  notes: optionalText(2000),
});

export const postDocumentSchema = z
  .strictObject({
    description: optionalText(1000),
    lines: z.array(journalLineSchema).min(2).max(200).optional(),
  })
  .optional();

export type AccountListQuery = z.infer<typeof accountListQuerySchema>;
export type BankAccountListQuery = z.infer<typeof bankAccountListQuerySchema>;
export type BankTransactionListQuery = z.infer<typeof bankTransactionListQuerySchema>;
export type JournalListQuery = z.infer<typeof journalListQuerySchema>;
export type DepositListQuery = z.infer<typeof depositListQuerySchema>;
export type TransferListQuery = z.infer<typeof transferListQuerySchema>;
export type ReceiptListQuery = z.infer<typeof receiptListQuerySchema>;
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type CreateBankAccountInput = z.infer<typeof createBankAccountSchema>;
export type UpdateBankAccountInput = z.infer<typeof updateBankAccountSchema>;
export type JournalLineInput = z.infer<typeof journalLineSchema>;
export type CreateJournalInput = z.infer<typeof createJournalSchema>;
export type UpdateJournalInput = z.infer<typeof updateJournalSchema>;
export type CreateDepositInput = z.infer<typeof createDepositSchema>;
export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type CreateReceiptInput = z.infer<typeof createReceiptSchema>;
export type PostDocumentInput = z.infer<typeof postDocumentSchema>;
