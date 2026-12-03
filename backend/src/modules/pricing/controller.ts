import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { PricingService } from "./service";
import type {
  CreatePricingInput,
  DuplicatePricingInput,
  PricingListQuery,
  UpdatePricingInput,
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

export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as PricingListQuery;
    const page = await this.pricingService.list(organizationId(req), query, req.auth?.permissions ?? []);
    sendSuccess(res, { message: "Pricing calculations", data: page });
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreatePricingInput;
    const record = await this.pricingService.create(organizationId(req), actorId(req), body, meta(req));
    sendSuccess(res, { message: "Pricing calculation saved", data: record }, 201);
  });

  get = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const record = await this.pricingService.get(organizationId(req), params.id);
    sendSuccess(res, { message: "Pricing calculation", data: record });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as UpdatePricingInput;
    const record = await this.pricingService.update(
      organizationId(req),
      actorId(req),
      params.id,
      body,
      meta(req),
    );
    sendSuccess(res, { message: "Pricing calculation updated", data: record });
  });

  duplicate = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as DuplicatePricingInput;
    const record = await this.pricingService.duplicate(
      organizationId(req),
      actorId(req),
      params.id,
      body,
      meta(req),
    );
    sendSuccess(res, { message: "Pricing calculation duplicated", data: record }, 201);
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const result = await this.pricingService.remove(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Pricing calculation deleted", data: result });
  });
}
