import { Router } from "express";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/authorize";
import type { InventoryController } from "./controller";
import {
  createCountSheetSchema,
  createDirectMovementSchema,
  createPickingListSchema,
  opsIdParamSchema,
  opsListQuerySchema,
  updatePickingStatusSchema,
} from "./operations";
import { createAdjustmentSchema, movementQuerySchema, stockQuerySchema } from "./validation";

export function createInventoryRouter(controller: InventoryController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/stock", requirePermission("inventory:read"), validate({ query: stockQuerySchema }), controller.stock);
  router.get(
    "/movements",
    requirePermission("inventory:read"),
    validate({ query: movementQuerySchema }),
    controller.movements,
  );
  router.get("/form-options", requirePermission("inventory:read"), controller.formOptions);
  router.post(
    "/adjustments",
    requirePermission("inventory:manage"),
    validate({ body: createAdjustmentSchema }),
    controller.adjust,
  );

  router.get("/entries", requirePermission("inventory:read"), validate({ query: opsListQuerySchema }), controller.entries);
  router.post("/entries", requirePermission("inventory:manage"), validate({ body: createDirectMovementSchema }), controller.createEntry);

  router.get("/withdrawals", requirePermission("inventory:read"), validate({ query: opsListQuerySchema }), controller.withdrawals);
  router.post("/withdrawals", requirePermission("inventory:manage"), validate({ body: createDirectMovementSchema }), controller.createWithdrawal);

  router.get("/picking-lists", requirePermission("inventory:read"), validate({ query: opsListQuerySchema }), controller.pickingLists);
  router.post("/picking-lists", requirePermission("inventory:create"), validate({ body: createPickingListSchema }), controller.createPickingList);
  router.post(
    "/picking-lists/:id/status",
    requirePermission("inventory:manage"),
    validate({ params: opsIdParamSchema, body: updatePickingStatusSchema }),
    controller.updatePickingStatus,
  );

  router.get("/count-sheets", requirePermission("inventory:read"), validate({ query: opsListQuerySchema }), controller.countSheets);
  router.post("/count-sheets", requirePermission("inventory:create"), validate({ body: createCountSheetSchema }), controller.createCountSheet);
  router.post(
    "/count-sheets/:id/post",
    requirePermission("inventory:manage"),
    validate({ params: opsIdParamSchema }),
    controller.postCountSheet,
  );

  return router;
}
