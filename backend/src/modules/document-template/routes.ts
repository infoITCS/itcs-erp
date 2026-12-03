import { Router } from "express";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAdministrator } from "../../middleware/authorize";
import type { DocumentTemplateController } from "./controller";
import { documentTemplateSchema } from "./validation";

export function createDocumentTemplateRouter(controller: DocumentTemplateController): Router {
  const router = Router();
  router.use(authenticate);
  router.get("/", controller.get);
  router.put(
    "/",
    requireAdministrator,
    validate({ body: documentTemplateSchema }),
    controller.update,
  );
  return router;
}
