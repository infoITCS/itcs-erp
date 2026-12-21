import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/authorize";
import type { ReportsController } from "./controller";

export function createReportsRouter(controller: ReportsController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/sales-summary", requirePermission("reports:read"), controller.salesSummary);
  router.get("/finance-summary", requirePermission("reports:read"), controller.financeSummary);
  router.get("/inventory-summary", requirePermission("reports:read"), controller.inventorySummary);

  return router;
}
