import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import type { ListQuery } from "../../common/pagination/list-query";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import type { RequestMeta } from "../auth/types";
import type { CreditMemosService } from "./service";
import type {
  ApplyCreditMemoInput,
  CreateCreditMemoInput,
  CreditMemoListQuery,
  UpdateCreditMemoInput,
} from "./validation";

function meta(req: Request): RequestMeta {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

function organizationId(req: Request): string {
  if (!req.auth?.organizationId) throw new UnauthorizedError();
  return req.auth.organizationId;
}

function actorId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

export class CreditMemosController {
  constructor(private readonly service: CreditMemosService) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as CreditMemoListQuery;
    const data = await this.service.list(organizationId(req), query);
    sendSuccess(res, { message: "Credit memos", data });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.service.formOptions(organizationId(req));
    sendSuccess(res, { message: "Credit memo form options", data });
  });

  get = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.get(organizationId(req), params.id);
    sendSuccess(res, { message: "Credit memo", data });
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreateCreditMemoInput;
    const data = await this.service.create(organizationId(req), actorId(req), body, meta(req));
    sendSuccess(res, { message: "Credit memo created", data }, 201);
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as UpdateCreditMemoInput;
    const data = await this.service.update(organizationId(req), actorId(req), params.id, body, meta(req));
    sendSuccess(res, { message: "Credit memo updated", data });
  });

  post = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.post(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Credit memo posted", data });
  });

  applyToInvoice = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as ApplyCreditMemoInput;
    const data = await this.service.applyToInvoice(organizationId(req), actorId(req), params.id, body, meta(req));
    sendSuccess(res, { message: "Credit memo applied to invoice", data });
  });

  voidMemo = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.voidMemo(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Credit memo voided", data });
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.remove(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Credit memo deleted", data });
  });

  restore = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.restore(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Credit memo restored", data });
  });

  listAudit = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const query = req.validated?.query as ListQuery;
    const data = await this.service.listAudit(organizationId(req), params.id, query.limit, query.order, query.cursor);
    sendSuccess(res, { message: "Credit memo audit trail", data });
  });
}
