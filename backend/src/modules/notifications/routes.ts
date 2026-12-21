import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import type { NotificationsController } from "./controller";

export function createNotificationsRouter(controller: NotificationsController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", controller.list);

  return router;
}
