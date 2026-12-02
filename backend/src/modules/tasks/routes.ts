import { Router } from "express";
import { listQuerySchema } from "../../common/pagination/list-query";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/authorize";
import type { TasksController } from "./controller";
import {
  changeTaskStatusSchema,
  createTaskSchema,
  taskIdParamSchema,
  taskListQuerySchema,
  updateTaskSchema,
} from "./validation";

export function createTasksRouter(controller: TasksController): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", requirePermission("tasks:read"), validate({ query: taskListQuerySchema }), controller.list);
  router.get("/form-options", requirePermission("tasks:read"), controller.formOptions);
  router.post("/", requirePermission("tasks:create"), validate({ body: createTaskSchema }), controller.create);

  router.get("/:id", requirePermission("tasks:read"), validate({ params: taskIdParamSchema }), controller.get);
  router.patch(
    "/:id",
    requirePermission("tasks:update"),
    validate({ params: taskIdParamSchema, body: updateTaskSchema }),
    controller.update,
  );
  router.post(
    "/:id/status",
    requirePermission("tasks:update"),
    validate({ params: taskIdParamSchema, body: changeTaskStatusSchema }),
    controller.changeStatus,
  );
  router.delete(
    "/:id",
    requirePermission("tasks:delete"),
    validate({ params: taskIdParamSchema }),
    controller.remove,
  );
  router.get(
    "/:id/audit",
    requirePermission("tasks:read"),
    validate({ params: taskIdParamSchema, query: listQuerySchema }),
    controller.listAudit,
  );

  return router;
}
