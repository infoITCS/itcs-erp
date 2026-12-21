import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import { documentIdParamSchema, optionalText, positiveMoneySchema } from "../../common/sales/validation";

export const DELIVERY_STATUSES = ["DRAFT", "DISPATCHED", "DELIVERED", "VOID"] as const;

export const deliveryLineSchema = z.strictObject({
  productId: z.uuid(),
  quantity: positiveMoneySchema,
  notes: optionalText(500),
});

export const createDeliverySchema = z.strictObject({
  customerId: z.uuid(),
  salesOrderId: z.uuid().optional(),
  deliveryDate: z.iso.date().optional(),
  location: optionalText(120),
  carrier: optionalText(120),
  trackingNumber: optionalText(120),
  notes: optionalText(2000),
  lines: z.array(deliveryLineSchema).min(1, "Add at least one delivery line").max(200),
});

export const deliveryListQuerySchema = listQuerySchema.extend({
  status: z.enum(DELIVERY_STATUSES).optional(),
  customerId: z.uuid().optional(),
  salesOrderId: z.uuid().optional(),
});

export const deliveryIdParamSchema = documentIdParamSchema;

export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type DeliveryListQuery = z.infer<typeof deliveryListQuerySchema>;
