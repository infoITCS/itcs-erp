import { z } from "zod";
import { moneyAmountSchema } from "../../common/sales/validation";
import { PIPELINE_PERIOD_TYPES } from "./types";

export const salesPipelineQuerySchema = z.object({
  period: z.enum(PIPELINE_PERIOD_TYPES).default("MONTH"),
  anchor: z.iso.date().optional(),
  ownerUserId: z.uuid().optional(),
  source: z.enum(["ALL", "RENEWAL", "OPPORTUNITY"]).default("ALL"),
  customerId: z.uuid().optional(),
  q: z.string().trim().max(120).optional(),
  itemLimit: z.coerce.number().int().min(1).max(500).default(200),
});

export const salesTargetSchema = z
  .strictObject({
    ownerUserId: z.uuid(),
    periodType: z.enum(PIPELINE_PERIOD_TYPES),
    periodYear: z.number().int().min(2000).max(2100),
    periodNumber: z.number().int().min(0).max(12),
    targetAmount: moneyAmountSchema,
  })
  .superRefine((value, ctx) => {
    if (value.periodType === "MONTH" && (value.periodNumber < 1 || value.periodNumber > 12)) {
      ctx.addIssue({
        code: "custom",
        message: "Choose a month between 1 and 12",
        path: ["periodNumber"],
      });
    }
    if (value.periodType === "QUARTER" && (value.periodNumber < 1 || value.periodNumber > 4)) {
      ctx.addIssue({
        code: "custom",
        message: "Choose a quarter between 1 and 4",
        path: ["periodNumber"],
      });
    }
    if (value.periodType === "YEAR" && value.periodNumber !== 0) {
      ctx.addIssue({
        code: "custom",
        message: "Yearly targets use period number 0",
        path: ["periodNumber"],
      });
    }
  });

export const salesTargetIdParamSchema = z.object({ id: z.uuid() });

export type SalesPipelineQuery = z.infer<typeof salesPipelineQuerySchema>;
export type SalesTargetInput = z.infer<typeof salesTargetSchema>;
