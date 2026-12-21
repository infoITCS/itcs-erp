import { Router } from "express";
import { listQuerySchema } from "../../common/pagination/list-query";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/authorize";
import type { PrismaClient } from "@prisma/client";
import type { RenewalsController } from "./controller";
import { attachRenewalAlertRoutes } from "./alerts";
import {
  changeRenewalStatusSchema,
  convertRenewalInvoiceSchema,
  createRenewalSchema,
  renewalIdParamSchema,
  renewalListQuerySchema,
  updateRenewalSchema,
} from "./validation";

export function createRenewalsRouter(controller: RenewalsController, db?: PrismaClient): Router {
  const router = Router();
  router.use(authenticate);
  if (db) {
    attachRenewalAlertRoutes(router, db);
  }

  router.get("/", requirePermission("renewals:read"), validate({ query: renewalListQuerySchema }), controller.list);
  router.get("/form-options", requirePermission("renewals:read"), controller.formOptions);
  router.post(
    "/",
    requirePermission("renewals:create"),
    validate({ body: createRenewalSchema }),
    controller.create,
  );

  router.get("/:id", requirePermission("renewals:read"), validate({ params: renewalIdParamSchema }), controller.get);
  router.patch(
    "/:id",
    requirePermission("renewals:update"),
    validate({ params: renewalIdParamSchema, body: updateRenewalSchema }),
    controller.update,
  );
  router.post(
    "/:id/status",
    requirePermission("renewals:update"),
    validate({ params: renewalIdParamSchema, body: changeRenewalStatusSchema }),
    controller.changeStatus,
  );
  router.post(
    "/:id/invoice",
    requirePermission("renewals:convert"),
    validate({ params: renewalIdParamSchema, body: convertRenewalInvoiceSchema }),
    controller.createInvoice,
  );
  router.delete(
    "/:id",
    requirePermission("renewals:delete"),
    validate({ params: renewalIdParamSchema }),
    controller.remove,
  );
  router.get(
    "/:id/audit",
    requirePermission("renewals:read"),
    validate({ params: renewalIdParamSchema, query: listQuerySchema }),
    controller.listAudit,
  );

  return router;
}
