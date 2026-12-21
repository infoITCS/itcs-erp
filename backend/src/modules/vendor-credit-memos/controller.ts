import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import type { ListQuery } from "../../common/pagination/list-query";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import type { RequestMeta } from "../auth/types";
import type { VendorCreditMemosService } from "./service";
import type {
  ApplyVendorCreditMemoInput,
  CreateVendorCreditMemoInput,
  UpdateVendorCreditMemoInput,
  VendorCreditMemoListQuery,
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

export class VendorCreditMemosController {
  constructor(private readonly service: VendorCreditMemosService) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as VendorCreditMemoListQuery;
    const data = await this.service.list(organizationId(req), query);
    sendSuccess(res, { message: "Vendor credit memos", data });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.service.formOptions(organizationId(req));
    sendSuccess(res, { message: "Vendor credit memo form options", data });
  });

  get = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.get(organizationId(req), params.id);
    sendSuccess(res, { message: "Vendor credit memo", data });
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreateVendorCreditMemoInput;
    const data = await this.service.create(organizationId(req), actorId(req), body, meta(req));
    sendSuccess(res, { message: "Vendor credit memo created", data }, 201);
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as UpdateVendorCreditMemoInput;
    const data = await this.service.update(organizationId(req), actorId(req), params.id, body, meta(req));
    sendSuccess(res, { message: "Vendor credit memo updated", data });
  });

  post = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.post(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Vendor credit memo posted", data });
  });

  applyToBill = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as ApplyVendorCreditMemoInput;
    const data = await this.service.applyToBill(organizationId(req), actorId(req), params.id, body, meta(req));
    sendSuccess(res, { message: "Vendor credit memo applied to bill", data });
  });

  voidMemo = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.voidMemo(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Vendor credit memo voided", data });
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.remove(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Vendor credit memo deleted", data });
  });

  restore = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.restore(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Vendor credit memo restored", data });
  });

  listAudit = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const query = req.validated?.query as ListQuery;
    const data = await this.service.listAudit(organizationId(req), params.id, query.limit, query.order, query.cursor);
    sendSuccess(res, { message: "Vendor credit memo audit trail", data });
  });
}
