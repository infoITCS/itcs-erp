import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { ExpensesService } from "./service";
import type {
  ChangeExpenseStatusInput,
  CreateExpenseInput,
  ExpenseAttachmentInput,
  ExpenseListQuery,
  RecordPaymentInput,
  ReconcileExpenseInput,
  UpdateExpenseInput,
} from "./validation";

function organizationId(req: Request): string {
  if (!req.auth?.organizationId) {
    throw new UnauthorizedError();
  }
  return req.auth.organizationId;
}

function actorId(req: Request): string {
  if (!req.auth?.userId) {
    throw new UnauthorizedError();
  }
  return req.auth.userId;
}

function meta(req: Request): RequestMeta {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

function permissions(req: Request): string[] {
  return req.auth?.permissions ?? [];
}

function id(req: Request): string {
  return (req.validated?.params as { id: string }).id;
}

function attachmentId(req: Request): string {
  return (req.validated?.params as { attachmentId: string }).attachmentId;
}

export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  listExpenses = asyncHandler(async (req: Request, res: Response) => {
    const page = await this.expensesService.listExpenses(
      organizationId(req),
      req.validated?.query as ExpenseListQuery,
      permissions(req),
    );
    sendSuccess(res, { message: "Expenses", data: page });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const options = await this.expensesService.formOptions(organizationId(req));
    sendSuccess(res, { message: "Expense form options", data: options });
  });

  createExpense = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.createExpense(
      organizationId(req),
      actorId(req),
      req.validated?.body as CreateExpenseInput,
      meta(req),
    );
    sendSuccess(res, { message: "Expense created", data: expense }, 201);
  });

  getExpense = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.getExpense(organizationId(req), id(req));
    sendSuccess(res, { message: "Expense", data: expense });
  });

  updateExpense = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.updateExpense(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as UpdateExpenseInput,
      meta(req),
    );
    sendSuccess(res, { message: "Expense updated", data: expense });
  });

  changeExpenseStatus = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.changeExpenseStatus(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as ChangeExpenseStatusInput,
      meta(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Expense status updated", data: expense });
  });

  recordPayment = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.recordPayment(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as RecordPaymentInput,
      meta(req),
    );
    sendSuccess(res, { message: "Payment recorded", data: expense });
  });

  reconcileExpense = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.reconcileExpense(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as ReconcileExpenseInput,
      meta(req),
    );
    sendSuccess(res, { message: "Expense reconciled", data: expense });
  });

  addAttachment = asyncHandler(async (req: Request, res: Response) => {
    const attachment = await this.expensesService.addAttachment(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as ExpenseAttachmentInput,
      meta(req),
    );
    sendSuccess(res, { message: "Expense attachment added", data: attachment }, 201);
  });

  removeAttachment = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.expensesService.removeAttachment(
      organizationId(req),
      actorId(req),
      id(req),
      attachmentId(req),
      meta(req),
    );
    sendSuccess(res, { message: "Expense attachment removed", data: result });
  });

  postExpense = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.expensesService.postExpense(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Expense posted", data: result }, 201);
  });

  deleteExpense = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.expensesService.deleteExpense(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Expense deleted", data: result });
  });

  restoreExpense = asyncHandler(async (req: Request, res: Response) => {
    const expense = await this.expensesService.restoreExpense(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Expense restored", data: expense }, 201);
  });
}
