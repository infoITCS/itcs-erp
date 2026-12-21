import { Router } from "express";
import { listQuerySchema } from "../../common/pagination/list-query";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAnyPermission, requirePermission } from "../../middleware/authorize";
import type { VendorCreditMemosController } from "./controller";
import {
  applyVendorCreditMemoSchema,
  createVendorCreditMemoSchema,
  updateVendorCreditMemoSchema,
  vendorCreditMemoIdParamSchema,
  vendorCreditMemoListQuerySchema,
} from "./validation";

export function createVendorCreditMemosRouter(controller: VendorCreditMemosController): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/",
    requirePermission("vendor-credit-memos:read"),
    validate({ query: vendorCreditMemoListQuerySchema }),
    controller.list,
  );
  router.get(
    "/form-options",
    requireAnyPermission("vendor-credit-memos:read", "vendor-credit-memos:create"),
    controller.formOptions,
  );
  router.post(
    "/",
    requirePermission("vendor-credit-memos:create"),
    validate({ body: createVendorCreditMemoSchema }),
    controller.create,
  );
  router.get(
    "/:id",
    requirePermission("vendor-credit-memos:read"),
    validate({ params: vendorCreditMemoIdParamSchema }),
    controller.get,
  );
  router.patch(
    "/:id",
    requirePermission("vendor-credit-memos:update"),
    validate({ params: vendorCreditMemoIdParamSchema, body: updateVendorCreditMemoSchema }),
    controller.update,
  );
  router.post(
    "/:id/post",
    requirePermission("vendor-credit-memos:post"),
    validate({ params: vendorCreditMemoIdParamSchema }),
    controller.post,
  );
  router.post(
    "/:id/apply",
    requirePermission("vendor-credit-memos:update"),
    validate({ params: vendorCreditMemoIdParamSchema, body: applyVendorCreditMemoSchema }),
    controller.applyToBill,
  );
  router.post(
    "/:id/void",
    requirePermission("vendor-credit-memos:update"),
    validate({ params: vendorCreditMemoIdParamSchema }),
    controller.voidMemo,
  );
  router.delete(
    "/:id",
    requirePermission("vendor-credit-memos:delete"),
    validate({ params: vendorCreditMemoIdParamSchema }),
    controller.remove,
  );
  router.post(
    "/:id/restore",
    requirePermission("vendor-credit-memos:restore"),
    validate({ params: vendorCreditMemoIdParamSchema }),
    controller.restore,
  );
  router.get(
    "/:id/audit",
    requirePermission("vendor-credit-memos:read"),
    validate({ params: vendorCreditMemoIdParamSchema, query: listQuerySchema }),
    controller.listAudit,
  );

  return router;
}
