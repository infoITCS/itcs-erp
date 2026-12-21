import { Router } from "express";
import { listQuerySchema } from "../../common/pagination/list-query";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAnyPermission, requirePermission } from "../../middleware/authorize";
import type { CreditMemosController } from "./controller";
import {
  applyCreditMemoSchema,
  createCreditMemoSchema,
  creditMemoIdParamSchema,
  creditMemoListQuerySchema,
  updateCreditMemoSchema,
} from "./validation";

export function createCreditMemosRouter(controller: CreditMemosController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", requirePermission("credit-memos:read"), validate({ query: creditMemoListQuerySchema }), controller.list);
  router.get("/form-options", requireAnyPermission("credit-memos:read", "credit-memos:create"), controller.formOptions);
  router.post("/", requirePermission("credit-memos:create"), validate({ body: createCreditMemoSchema }), controller.create);
  router.get("/:id", requirePermission("credit-memos:read"), validate({ params: creditMemoIdParamSchema }), controller.get);
  router.patch(
    "/:id",
    requirePermission("credit-memos:update"),
    validate({ params: creditMemoIdParamSchema, body: updateCreditMemoSchema }),
    controller.update,
  );
  router.post("/:id/post", requirePermission("credit-memos:post"), validate({ params: creditMemoIdParamSchema }), controller.post);
  router.post(
    "/:id/apply",
    requirePermission("credit-memos:update"),
    validate({ params: creditMemoIdParamSchema, body: applyCreditMemoSchema }),
    controller.applyToInvoice,
  );
  router.post("/:id/void", requirePermission("credit-memos:update"), validate({ params: creditMemoIdParamSchema }), controller.voidMemo);
  router.delete("/:id", requirePermission("credit-memos:delete"), validate({ params: creditMemoIdParamSchema }), controller.remove);
  router.post("/:id/restore", requirePermission("credit-memos:restore"), validate({ params: creditMemoIdParamSchema }), controller.restore);
  router.get(
    "/:id/audit",
    requirePermission("credit-memos:read"),
    validate({ params: creditMemoIdParamSchema, query: listQuerySchema }),
    controller.listAudit,
  );

  return router;
}
