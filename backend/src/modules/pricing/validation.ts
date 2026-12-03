import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import { currencyCodeSchema, optionalText } from "../../common/sales/validation";

const jsonObject = z.record(z.string(), z.unknown());
const lines = z.array(jsonObject).min(1).max(500);

const writableFields = {
  name: z.string().trim().min(1).max(200),
  customerId: z.uuid().nullish(),
  contactId: z.uuid().nullish(),
  opportunityId: z.uuid().nullish(),
  ownerUserId: z.uuid().optional(),
  currencyCode: currencyCodeSchema.optional(),
  notes: optionalText(4000),
  settings: jsonObject,
  lines,
  summary: jsonObject,
  quoteId: z.uuid().nullish(),
};

export const createPricingSchema = z.strictObject(writableFields);

export const updatePricingSchema = z
  .strictObject({
    name: writableFields.name.optional(),
    customerId: z.uuid().nullish(),
    contactId: z.uuid().nullish(),
    opportunityId: z.uuid().nullish(),
    ownerUserId: z.uuid().optional(),
    currencyCode: currencyCodeSchema.optional(),
    notes: optionalText(4000),
    settings: jsonObject.optional(),
    lines: lines.optional(),
    summary: jsonObject.optional(),
    quoteId: z.uuid().nullish(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" });

export const duplicatePricingSchema = z
  .strictObject({
    name: optionalText(200),
  })
  .optional();

export const pricingListQuerySchema = listQuerySchema.extend({
  customerId: z.uuid().optional(),
  ownerUserId: z.uuid().optional(),
  includeDeleted: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export const pricingIdParamSchema = z.object({ id: z.uuid() });

export type CreatePricingInput = z.infer<typeof createPricingSchema>;
export type UpdatePricingInput = z.infer<typeof updatePricingSchema>;
export type DuplicatePricingInput = z.infer<typeof duplicatePricingSchema>;
export type PricingListQuery = z.infer<typeof pricingListQuerySchema>;
