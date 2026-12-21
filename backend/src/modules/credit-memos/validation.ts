import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import {
  currencyCodeSchema,
  documentIdParamSchema,
  includeDeletedSchema,
  optionalText,
  positiveMoneySchema,
  salesLineInputSchema,
} from "../../common/sales/validation";
import { CREDIT_MEMO_STATUSES } from "./types";

export const createCreditMemoSchema = z.strictObject({
  customerId: z.uuid(),
  invoiceId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  creditDate: z.iso.date().optional(),
  reason: optionalText(240),
  reference: optionalText(120),
  currencyCode: currencyCodeSchema.optional(),
  restockInventory: z.boolean().default(false),
  notes: optionalText(4000),
  lines: z.array(salesLineInputSchema).min(1, "Add at least one credit line").max(200),
});

export const updateCreditMemoSchema = z
  .strictObject({
    customerId: z.uuid().optional(),
    invoiceId: z.uuid().nullable().optional(),
    projectId: z.uuid().nullable().optional(),
    creditDate: z.iso.date().optional(),
    reason: optionalText(240).nullable(),
    reference: optionalText(120).nullable(),
    currencyCode: currencyCodeSchema.optional(),
    restockInventory: z.boolean().optional(),
    notes: optionalText(4000).nullable(),
    lines: z.array(salesLineInputSchema).min(1, "Add at least one credit line").max(200).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const applyCreditMemoSchema = z.strictObject({
  invoiceId: z.uuid(),
  amount: positiveMoneySchema,
  appliedDate: z.iso.date().optional(),
  notes: optionalText(1000),
});

export const creditMemoListQuerySchema = listQuerySchema.extend({
  status: z.enum(CREDIT_MEMO_STATUSES).optional(),
  customerId: z.uuid().optional(),
  invoiceId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  includeDeleted: includeDeletedSchema,
});

export const creditMemoIdParamSchema = documentIdParamSchema;

export type CreateCreditMemoInput = z.infer<typeof createCreditMemoSchema>;
export type UpdateCreditMemoInput = z.infer<typeof updateCreditMemoSchema>;
export type ApplyCreditMemoInput = z.infer<typeof applyCreditMemoSchema>;
export type CreditMemoListQuery = z.infer<typeof creditMemoListQuerySchema>;
