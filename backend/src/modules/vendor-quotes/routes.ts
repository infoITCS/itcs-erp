import { Router, type RequestHandler } from "express";
import { withIdempotency, type IdempotencyService } from "../../common/idempotency";
import { validate as validateRequest } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission as requirePermissions } from "../../middleware/authorize";
import { VendorQuoteController } from "./controller";
import type { VendorQuoteService } from "./service";
import {
  changeVendorQuoteStatusSchema,
  convertVendorQuoteSchema,
  createVendorQuoteSchema,
  updateVendorQuoteSchema,
  vendorQuoteIdParamSchema,
  vendorQuoteListQuerySchema,
} from "./validation";

export function createVendorQuoteRoutes(
  service: VendorQuoteService,
  idempotency?: IdempotencyService,
): Router {
  const router = Router();
  const controller = new VendorQuoteController(service);
  router.use(authenticate);
  const idempotent = (scope: string, entityType: string): RequestHandler =>
    idempotency ? withIdempotency(idempotency, scope, entityType) : (_req, _res, next) => next();

  router.get(
    "/form-options",
    requirePermissions("vendor-quotes:read"),
    controller.formOptions,
  );
  router.get(
    "/",
    requirePermissions("vendor-quotes:read"),
    validateRequest({ query: vendorQuoteListQuerySchema }),
    controller.listVendorQuotes,
  );
  router.post(
    "/",
    requirePermissions("vendor-quotes:create"),
    idempotent("vendor-quotes", "VENDOR_QUOTE"),
    validateRequest({ body: createVendorQuoteSchema }),
    controller.createVendorQuote,
  );
  router.get(
    "/:id",
    requirePermissions("vendor-quotes:read"),
    validateRequest({ params: vendorQuoteIdParamSchema }),
    controller.getVendorQuote,
  );
  router.patch(
    "/:id",
    requirePermissions("vendor-quotes:update"),
    validateRequest({ params: vendorQuoteIdParamSchema, body: updateVendorQuoteSchema }),
    controller.updateVendorQuote,
  );
  router.post(
    "/:id/status",
    requirePermissions("vendor-quotes:approve"),
    validateRequest({ params: vendorQuoteIdParamSchema, body: changeVendorQuoteStatusSchema }),
    controller.changeVendorQuoteStatus,
  );
  router.post(
    "/:id/duplicate",
    requirePermissions("vendor-quotes:create"),
    idempotent("vendor-quote-duplicates", "VENDOR_QUOTE"),
    validateRequest({ params: vendorQuoteIdParamSchema }),
    controller.duplicateVendorQuote,
  );
  router.post(
    "/:id/convert",
    requirePermissions("vendor-quotes:approve"),
    idempotent("vendor-quote-conversions", "PURCHASE_ORDER"),
    validateRequest({ params: vendorQuoteIdParamSchema, body: convertVendorQuoteSchema }),
    controller.convertVendorQuote,
  );
  router.delete(
    "/:id",
    requirePermissions("vendor-quotes:delete"),
    validateRequest({ params: vendorQuoteIdParamSchema }),
    controller.deleteVendorQuote,
  );
  router.post(
    "/:id/restore",
    requirePermissions("vendor-quotes:delete"),
    validateRequest({ params: vendorQuoteIdParamSchema }),
    controller.restoreVendorQuote,
  );

  return router;
}
