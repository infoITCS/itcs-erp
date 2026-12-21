import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { SalesPipelineService } from "./service";
import type { SalesPipelineQuery, SalesTargetInput } from "./validation";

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

export class SalesPipelineController {
  constructor(private readonly service: SalesPipelineService) {}

  dashboard = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as SalesPipelineQuery;
    const data = await this.service.dashboard(
      organizationId(req),
      actorId(req),
      query,
      req.auth?.permissions ?? [],
    );
    sendSuccess(res, { message: "Sales pipeline", data });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.service.formOptions(organizationId(req));
    sendSuccess(res, { message: "Sales pipeline options", data });
  });

  upsertTarget = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as SalesTargetInput;
    const data = await this.service.upsertTarget(
      organizationId(req),
      actorId(req),
      body,
      req.auth?.permissions ?? [],
      meta(req),
    );
    sendSuccess(res, { message: "Sales target saved", data });
  });

  deleteTarget = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.deleteTarget(
      organizationId(req),
      actorId(req),
      params.id,
      req.auth?.permissions ?? [],
      meta(req),
    );
    sendSuccess(res, { message: "Sales target removed", data });
  });
}
