import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import type { DeliveriesService } from "./service";
import type { CreateDeliveryInput, DeliveryListQuery } from "./validation";

function organizationId(req: Request): string {
  if (!req.auth?.organizationId) throw new UnauthorizedError();
  return req.auth.organizationId;
}

function actorId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

export class DeliveriesController {
  constructor(private readonly service: DeliveriesService) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as DeliveryListQuery;
    const data = await this.service.list(organizationId(req), query);
    sendSuccess(res, { message: "Delivery notes", data });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.service.formOptions(organizationId(req));
    sendSuccess(res, { message: "Delivery form options", data });
  });

  get = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.get(organizationId(req), params.id);
    sendSuccess(res, { message: "Delivery note", data });
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreateDeliveryInput;
    const data = await this.service.create(organizationId(req), actorId(req), body);
    sendSuccess(res, { message: "Delivery note created", data }, 201);
  });

  dispatch = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.dispatch(organizationId(req), actorId(req), params.id);
    sendSuccess(res, { message: "Delivery note dispatched", data });
  });

  deliver = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.markDelivered(organizationId(req), actorId(req), params.id);
    sendSuccess(res, { message: "Delivery note delivered", data });
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.service.remove(organizationId(req), actorId(req), params.id);
    sendSuccess(res, { message: "Delivery note deleted", data });
  });
}
