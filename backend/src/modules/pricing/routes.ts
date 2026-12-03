import { Router } from "express";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/authorize";
import type { PricingController } from "./controller";
import {
  createPricingSchema,
  duplicatePricingSchema,
  pricingIdParamSchema,
  pricingListQuerySchema,
  updatePricingSchema,
} from "./validation";

export function createPricingRouter(controller: PricingController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", requirePermission("quotes:read"), validate({ query: pricingListQuerySchema }), controller.list);
  router.post("/", requirePermission("quotes:create"), validate({ body: createPricingSchema }), controller.create);

  router.get("/:id", requirePermission("quotes:read"), validate({ params: pricingIdParamSchema }), controller.get);
  router.patch(
    "/:id",
    requirePermission("quotes:update"),
    validate({ params: pricingIdParamSchema, body: updatePricingSchema }),
    controller.update,
  );
  router.post(
    "/:id/duplicate",
    requirePermission("quotes:create"),
    validate({ params: pricingIdParamSchema, body: duplicatePricingSchema }),
    controller.duplicate,
  );
  router.delete(
    "/:id",
    requirePermission("quotes:delete"),
    validate({ params: pricingIdParamSchema }),
    controller.remove,
  );

  return router;
}
