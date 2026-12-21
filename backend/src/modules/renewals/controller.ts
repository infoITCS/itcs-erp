import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import type { ListQuery } from "../../common/pagination/list-query";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { RenewalsService } from "./service";
import type { RenewalStatusValue } from "./types";
import type {
  ConvertRenewalInvoiceInput,
  CreateRenewalInput,
  RenewalListQuery,
  UpdateRenewalInput,
} from "./validation";

function meta(req: Request): RequestMeta {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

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

export class RenewalsController {
  constructor(private readonly renewalsService: RenewalsService) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as RenewalListQuery;
    const page = await this.renewalsService.list(organizationId(req), query, req.auth?.permissions ?? []);
    sendSuccess(res, { message: "Renewals", data: page });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const options = await this.renewalsService.formOptions(organizationId(req));
    sendSuccess(res, { message: "Renewal form options", data: options });
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreateRenewalInput;
    const renewal = await this.renewalsService.create(organizationId(req), actorId(req), body, meta(req));
    sendSuccess(res, { message: "Renewal created", data: renewal }, 201);
  });

  get = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const renewal = await this.renewalsService.get(organizationId(req), params.id);
    sendSuccess(res, { message: "Renewal", data: renewal });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as UpdateRenewalInput;
    const renewal = await this.renewalsService.update(
      organizationId(req),
      actorId(req),
      params.id,
      body,
      meta(req),
    );
    sendSuccess(res, { message: "Renewal updated", data: renewal });
  });

  changeStatus = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as { status: RenewalStatusValue };
    const renewal = await this.renewalsService.changeStatus(
      organizationId(req),
      actorId(req),
      params.id,
      body.status,
      meta(req),
    );
    sendSuccess(res, { message: "Renewal status updated", data: renewal });
  });

  createInvoice = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = (req.validated?.body ?? {}) as ConvertRenewalInvoiceInput;
    const result = await this.renewalsService.createInvoice(
      organizationId(req),
      actorId(req),
      params.id,
      body,
      meta(req),
    );
    sendSuccess(res, { message: "Draft invoice created from renewal", data: result }, 201);
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const result = await this.renewalsService.remove(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Renewal deleted", data: result });
  });

  listAudit = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const query = req.validated?.query as ListQuery;
    const page = await this.renewalsService.listAudit(organizationId(req), params.id, query.limit, query.cursor);
    sendSuccess(res, { message: "Renewal audit log", data: page });
  });
}
