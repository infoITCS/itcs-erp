import { Router } from "express";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/authorize";
import type { SalesPipelineController } from "./controller";
import {
  salesPipelineQuerySchema,
  salesTargetIdParamSchema,
  salesTargetSchema,
} from "./validation";

export function createSalesPipelineRouter(controller: SalesPipelineController): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/",
    requirePermission("sales-pipeline:read"),
    validate({ query: salesPipelineQuerySchema }),
    controller.dashboard,
  );
  router.get(
    "/form-options",
    requirePermission("sales-pipeline:read"),
    controller.formOptions,
  );
  router.put(
    "/targets",
    requirePermission("sales-pipeline:manage"),
    validate({ body: salesTargetSchema }),
    controller.upsertTarget,
  );
  router.delete(
    "/targets/:id",
    requirePermission("sales-pipeline:manage"),
    validate({ params: salesTargetIdParamSchema }),
    controller.deleteTarget,
  );

  return router;
}
