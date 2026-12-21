import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import { currencyCodeSchema, moneyAmountSchema, positiveMoneySchema } from "../../common/sales/validation";
import { RENEWAL_BILLING_CYCLES, RENEWAL_STATUSES, RENEWAL_TYPES } from "./types";

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));
}

const renewalStatus = z.enum(RENEWAL_STATUSES);
const renewalType = z.enum(RENEWAL_TYPES);
const billingCycle = z.enum(RENEWAL_BILLING_CYCLES);
const dateOnly = z.iso.date();

export const createRenewalSchema = z
  .strictObject({
    title: z.string().trim().min(1, "Enter a renewal title").max(200),
    description: optionalText(4000),
    type: renewalType.optional(),
    status: z.enum(["DRAFT", "ACTIVE"]).optional(),
    customerId: z.uuid(),
    contactId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    productId: z.uuid().optional(),
    invoiceId: z.uuid().optional(),
    ownerUserId: z.uuid().optional(),
    currencyCode: currencyCodeSchema.optional(),
    quantity: positiveMoneySchema.optional(),
    unitPrice: moneyAmountSchema.optional(),
    billingCycle: billingCycle.optional(),
    startDate: dateOnly,
    expiryDate: dateOnly,
    noticeDays: z.number().int().min(0).max(365).optional(),
    autoRenew: z.boolean().optional(),
  })
  .refine((value) => value.startDate <= value.expiryDate, {
    message: "Expiry date cannot be before the start date",
    path: ["expiryDate"],
  });

export const updateRenewalSchema = z
  .strictObject({
    title: z.string().trim().min(1, "Enter a renewal title").max(200).optional(),
    description: optionalText(4000).nullable(),
    type: renewalType.optional(),
    status: renewalStatus.optional(),
    customerId: z.uuid().optional(),
    contactId: z.uuid().nullable().optional(),
    projectId: z.uuid().nullable().optional(),
    productId: z.uuid().nullable().optional(),
    invoiceId: z.uuid().nullable().optional(),
    ownerUserId: z.uuid().optional(),
    currencyCode: currencyCodeSchema.optional(),
    quantity: positiveMoneySchema.optional(),
    unitPrice: moneyAmountSchema.optional(),
    billingCycle: billingCycle.optional(),
    startDate: dateOnly.optional(),
    expiryDate: dateOnly.optional(),
    noticeDays: z.number().int().min(0).max(365).optional(),
    autoRenew: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" })
  .refine(
    (value) =>
      !value.startDate ||
      !value.expiryDate ||
      value.startDate <= value.expiryDate,
    { message: "Expiry date cannot be before the start date", path: ["expiryDate"] },
  );

export const changeRenewalStatusSchema = z.strictObject({
  status: renewalStatus,
});

export const convertRenewalInvoiceSchema = z
  .strictObject({
    issueDate: dateOnly.optional(),
    dueDate: dateOnly.optional(),
    customerReference: optionalText(120),
    notes: optionalText(4000),
    terms: optionalText(4000),
  })
  .refine((value) => !value.issueDate || !value.dueDate || value.dueDate >= value.issueDate, {
    message: "The due date cannot be before the issue date",
    path: ["dueDate"],
  })
  .default({ customerReference: undefined, notes: undefined, terms: undefined });

export const renewalListQuerySchema = listQuerySchema.extend({
  status: renewalStatus.optional(),
  type: renewalType.optional(),
  customerId: z.uuid().optional(),
  ownerUserId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  expiring: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  includeDeleted: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  sort: z.enum(["createdAt", "title", "expiryDate"]).optional(),
});

export const renewalIdParamSchema = z.object({ id: z.uuid() });

export type CreateRenewalInput = z.infer<typeof createRenewalSchema>;
export type UpdateRenewalInput = z.infer<typeof updateRenewalSchema>;
export type ConvertRenewalInvoiceInput = z.infer<typeof convertRenewalInvoiceSchema>;
export type RenewalListQuery = z.infer<typeof renewalListQuerySchema>;
