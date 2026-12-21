import { Router } from "express";
import { listQuerySchema } from "../../common/pagination/list-query";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAnyPermission, requirePermission } from "../../middleware/authorize";
import type { SalesReceiptsController } from "./controller";
import {
  createSalesReceiptSchema,
  salesReceiptIdParamSchema,
  salesReceiptListQuerySchema,
  updateSalesReceiptSchema,
} from "./validation";

export function createSalesReceiptsRouter(controller: SalesReceiptsController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", requirePermission("sales-receipts:read"), validate({ query: salesReceiptListQuerySchema }), controller.list);
  router.get("/form-options", requireAnyPermission("sales-receipts:read", "sales-receipts:create"), controller.formOptions);
  router.post("/", requirePermission("sales-receipts:create"), validate({ body: createSalesReceiptSchema }), controller.create);
  router.get("/:id", requirePermission("sales-receipts:read"), validate({ params: salesReceiptIdParamSchema }), controller.get);
  router.patch(
    "/:id",
    requirePermission("sales-receipts:update"),
    validate({ params: salesReceiptIdParamSchema, body: updateSalesReceiptSchema }),
    controller.update,
  );
  router.post("/:id/post", requirePermission("sales-receipts:post"), validate({ params: salesReceiptIdParamSchema }), controller.post);
  router.post("/:id/void", requirePermission("sales-receipts:update"), validate({ params: salesReceiptIdParamSchema }), controller.voidReceipt);
  router.delete("/:id", requirePermission("sales-receipts:delete"), validate({ params: salesReceiptIdParamSchema }), controller.remove);
  router.post("/:id/restore", requirePermission("sales-receipts:restore"), validate({ params: salesReceiptIdParamSchema }), controller.restore);
  router.get(
    "/:id/audit",
    requirePermission("sales-receipts:read"),
    validate({ params: salesReceiptIdParamSchema, query: listQuerySchema }),
    controller.listAudit,
  );

  return router;
}
