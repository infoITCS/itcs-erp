import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import {
  currencyCodeSchema,
  documentIdParamSchema,
  includeDeletedSchema,
  optionalText,
  salesLineInputSchema,
} from "../../common/sales/validation";
import { PAYMENT_METHODS, SALES_RECEIPT_STATUSES } from "./types";

export const createSalesReceiptSchema = z.strictObject({
  customerId: z.uuid(),
  projectId: z.uuid().optional(),
  bankAccountId: z.uuid().optional(),
  receiptDate: z.iso.date().optional(),
  method: z.enum(PAYMENT_METHODS).default("BANK_TRANSFER"),
  reference: optionalText(120),
  currencyCode: currencyCodeSchema.optional(),
  notes: optionalText(4000),
  lines: z.array(salesLineInputSchema).min(1, "Add at least one receipt line").max(200),
});

export const updateSalesReceiptSchema = z
  .strictObject({
    customerId: z.uuid().optional(),
    projectId: z.uuid().nullable().optional(),
    bankAccountId: z.uuid().nullable().optional(),
    receiptDate: z.iso.date().optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    reference: optionalText(120).nullable(),
    currencyCode: currencyCodeSchema.optional(),
    notes: optionalText(4000).nullable(),
    lines: z.array(salesLineInputSchema).min(1, "Add at least one receipt line").max(200).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const salesReceiptListQuerySchema = listQuerySchema.extend({
  status: z.enum(SALES_RECEIPT_STATUSES).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  customerId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  includeDeleted: includeDeletedSchema,
});

export const salesReceiptIdParamSchema = documentIdParamSchema;

export type CreateSalesReceiptInput = z.infer<typeof createSalesReceiptSchema>;
export type UpdateSalesReceiptInput = z.infer<typeof updateSalesReceiptSchema>;
export type SalesReceiptListQuery = z.infer<typeof salesReceiptListQuerySchema>;
