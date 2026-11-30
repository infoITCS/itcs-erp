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
import { VENDOR_QUOTE_MANUAL_STATUSES, VENDOR_QUOTE_STATUSES } from "./types";

export const vendorQuoteLineSchema = z.strictObject({
  productId: z.uuid().optional(),
  productCode: optionalText(64),
  productName: z.string().trim().min(1).max(200),
  description: optionalText(1000),
  unitOfMeasure: optionalText(32),
  quantity: positiveMoneySchema,
  unitPrice: moneyAmountSchema,
  discountPercent: percentageSchema.optional(),
  taxCodeId: z.uuid().optional(),
  taxRate: percentageSchema.optional(),
  expenseAccount: optionalText(120),
  isService: z.boolean().optional(),
});

const quoteLines = z.array(vendorQuoteLineSchema).min(1).max(200);

export const vendorQuoteListQuerySchema = listQuerySchema.extend({
  status: z.enum(VENDOR_QUOTE_STATUSES).optional(),
  vendorId: z.uuid().optional(),
  includeDeleted: includeDeletedSchema,
});

export const createVendorQuoteSchema = z.strictObject({
  vendorId: z.uuid(),
  ownerUserId: z.uuid().optional(),
  quoteDate: z.iso.date().optional(),
  validUntil: z.iso.date().optional(),
  vendorReference: optionalText(120),
  currencyCode: currencyCodeSchema.optional(),
  paymentTermId: z.uuid().optional(),
  notes: optionalText(4000),
  terms: optionalText(4000),
  lines: quoteLines,
});

export const updateVendorQuoteSchema = z
  .strictObject({
    vendorId: z.uuid().optional(),
    ownerUserId: z.uuid().optional(),
    quoteDate: z.iso.date().optional(),
    validUntil: z.iso.date().nullable().optional(),
    vendorReference: optionalText(120).nullable(),
    currencyCode: currencyCodeSchema.optional(),
    paymentTermId: z.uuid().nullable().optional(),
    notes: optionalText(4000).nullable(),
    terms: optionalText(4000).nullable(),
    lines: quoteLines.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const changeVendorQuoteStatusSchema = z.strictObject({
  status: z.enum(VENDOR_QUOTE_MANUAL_STATUSES),
  reason: optionalText(500),
});

export const convertVendorQuoteSchema = z
  .strictObject({
    ownerUserId: z.uuid().optional(),
    orderDate: z.iso.date().optional(),
    expectedDeliveryDate: z.iso.date().optional(),
    vendorReference: optionalText(120),
    notes: optionalText(4000),
    terms: optionalText(4000),
  })
  .optional();

export const vendorQuoteIdParamSchema = documentIdParamSchema;

export type VendorQuoteLineInput = z.infer<typeof vendorQuoteLineSchema>;
export type VendorQuoteListQuery = z.infer<typeof vendorQuoteListQuerySchema>;
export type CreateVendorQuoteInput = z.infer<typeof createVendorQuoteSchema>;
export type UpdateVendorQuoteInput = z.infer<typeof updateVendorQuoteSchema>;
export type ChangeVendorQuoteStatusInput = z.infer<typeof changeVendorQuoteStatusSchema>;
export type ConvertVendorQuoteInput = z.infer<typeof convertVendorQuoteSchema>;
