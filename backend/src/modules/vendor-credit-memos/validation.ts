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
import { VENDOR_CREDIT_MEMO_STATUSES } from "./types";

export const createVendorCreditMemoSchema = z.strictObject({
  vendorId: z.uuid(),
  vendorBillId: z.uuid().optional(),
  creditDate: z.iso.date().optional(),
  reason: optionalText(240),
  vendorReference: optionalText(120),
  currencyCode: currencyCodeSchema.optional(),
  returnInventory: z.boolean().default(false),
  notes: optionalText(4000),
  lines: z.array(salesLineInputSchema).min(1, "Add at least one credit line").max(200),
});

export const updateVendorCreditMemoSchema = z
  .strictObject({
    vendorId: z.uuid().optional(),
    vendorBillId: z.uuid().nullable().optional(),
    creditDate: z.iso.date().optional(),
    reason: optionalText(240).nullable(),
    vendorReference: optionalText(120).nullable(),
    currencyCode: currencyCodeSchema.optional(),
    returnInventory: z.boolean().optional(),
    notes: optionalText(4000).nullable(),
    lines: z.array(salesLineInputSchema).min(1, "Add at least one credit line").max(200).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const applyVendorCreditMemoSchema = z.strictObject({
  vendorBillId: z.uuid(),
  amount: positiveMoneySchema,
  appliedDate: z.iso.date().optional(),
  notes: optionalText(1000),
});

export const vendorCreditMemoListQuerySchema = listQuerySchema.extend({
  status: z.enum(VENDOR_CREDIT_MEMO_STATUSES).optional(),
  vendorId: z.uuid().optional(),
  vendorBillId: z.uuid().optional(),
  includeDeleted: includeDeletedSchema,
});

export const vendorCreditMemoIdParamSchema = documentIdParamSchema;

export type CreateVendorCreditMemoInput = z.infer<typeof createVendorCreditMemoSchema>;
export type UpdateVendorCreditMemoInput = z.infer<typeof updateVendorCreditMemoSchema>;
export type ApplyVendorCreditMemoInput = z.infer<typeof applyVendorCreditMemoSchema>;
export type VendorCreditMemoListQuery = z.infer<typeof vendorCreditMemoListQuerySchema>;
