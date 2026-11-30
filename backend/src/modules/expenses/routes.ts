import { Router, type RequestHandler } from "express";
import { withIdempotency, type IdempotencyService } from "../../common/idempotency";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAnyPermission, requirePermission } from "../../middleware/authorize";
import { ExpensesController } from "./controller";
import type { ExpensesService } from "./service";
import {
  changeExpenseStatusSchema,
  createExpenseSchema,
  expenseAttachmentIdParamSchema,
  expenseAttachmentSchema,
  expenseIdParamSchema,
  expenseListQuerySchema,
  recordPaymentSchema,
  reconcileExpenseSchema,
  updateExpenseSchema,
} from "./validation";

export function createExpenseRoutes(
  serviceOrController: ExpensesService | ExpensesController,
  idempotency?: IdempotencyService,
): Router {
  const controller =
    serviceOrController instanceof ExpensesController ? serviceOrController : new ExpensesController(serviceOrController);
  const router = Router();
  router.use(authenticate);
  const idempotent = (scope: string, entityType: string): RequestHandler =>
    idempotency ? withIdempotency(idempotency, scope, entityType) : (_req, _res, next) => next();

  router.get("/form-options", requirePermission("expenses:read"), controller.formOptions);
  router.get(
    "/",
    requirePermission("expenses:read"),
    validate({ query: expenseListQuerySchema }),
    controller.listExpenses,
  );
  router.post(
    "/",
    requirePermission("expenses:create"),
    idempotent("expenses", "EXPENSE"),
    validate({ body: createExpenseSchema }),
    controller.createExpense,
  );

  router.get("/:id", requirePermission("expenses:read"), validate({ params: expenseIdParamSchema }), controller.getExpense);
  router.patch(
    "/:id",
    requirePermission("expenses:update"),
    validate({ params: expenseIdParamSchema, body: updateExpenseSchema }),
    controller.updateExpense,
  );
  router.post(
    "/:id/status",
    requireAnyPermission("expenses:approve", "expenses:update"),
    validate({ params: expenseIdParamSchema, body: changeExpenseStatusSchema }),
    controller.changeExpenseStatus,
  );
  router.post(
    "/:id/payment",
    requireAnyPermission("expenses:pay", "expenses:approve", "expenses:update"),
    idempotent("expense-payments", "EXPENSE"),
    validate({ params: expenseIdParamSchema, body: recordPaymentSchema }),
    controller.recordPayment,
  );
  router.post(
    "/:id/reconcile",
    requireAnyPermission("expenses:pay", "expenses:approve", "expenses:update"),
    validate({ params: expenseIdParamSchema, body: reconcileExpenseSchema }),
    controller.reconcileExpense,
  );
  router.post(
    "/:id/attachments",
    requireAnyPermission("expenses:create", "expenses:update"),
    validate({ params: expenseIdParamSchema, body: expenseAttachmentSchema }),
    controller.addAttachment,
  );
  router.delete(
    "/:id/attachments/:attachmentId",
    requirePermission("expenses:update"),
    validate({ params: expenseAttachmentIdParamSchema }),
    controller.removeAttachment,
  );
  router.post(
    "/:id/post",
    requireAnyPermission("expenses:post", "expenses:approve"),
    idempotent("expense-postings", "JOURNAL_ENTRY"),
    validate({ params: expenseIdParamSchema }),
    controller.postExpense,
  );
  router.delete(
    "/:id",
    requirePermission("expenses:delete"),
    validate({ params: expenseIdParamSchema }),
    controller.deleteExpense,
  );
  router.post(
    "/:id/restore",
    requireAnyPermission("expenses:delete", "expenses:update"),
    validate({ params: expenseIdParamSchema }),
    controller.restoreExpense,
  );

  return router;
}

export const createExpensesRouter = createExpenseRoutes;
