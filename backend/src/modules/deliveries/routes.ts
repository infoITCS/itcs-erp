import { Router } from "express";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAnyPermission } from "../../middleware/authorize";
import type { DeliveriesController } from "./controller";
import {
  createDeliverySchema,
  deliveryIdParamSchema,
  deliveryListQuerySchema,
} from "./validation";

export function createDeliveriesRouter(controller: DeliveriesController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", requireAnyPermission("deliveries:read", "inventory:read"), validate({ query: deliveryListQuerySchema }), controller.list);
  router.get("/form-options", requireAnyPermission("deliveries:read", "inventory:read"), controller.formOptions);
  router.post("/", requireAnyPermission("deliveries:create", "inventory:manage"), validate({ body: createDeliverySchema }), controller.create);
  router.get("/:id", requireAnyPermission("deliveries:read", "inventory:read"), validate({ params: deliveryIdParamSchema }), controller.get);
  router.post("/:id/dispatch", requireAnyPermission("deliveries:update", "inventory:manage"), validate({ params: deliveryIdParamSchema }), controller.dispatch);
  router.post("/:id/deliver", requireAnyPermission("deliveries:update", "inventory:manage"), validate({ params: deliveryIdParamSchema }), controller.deliver);
  router.delete("/:id", requireAnyPermission("deliveries:delete", "inventory:manage"), validate({ params: deliveryIdParamSchema }), controller.remove);

  return router;
}
