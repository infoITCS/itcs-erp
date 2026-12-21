import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { BaseController } from "../../common/http/base-controller";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import type { NotificationsService } from "./service";

export class NotificationsController extends BaseController<NotificationsService> {
  list = asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.auth?.organizationId;
    if (!organizationId) throw new UnauthorizedError();
    const data = await this.service.list(organizationId, req.auth?.userId);
    sendSuccess(res, { message: "ERP notifications", data });
  });
}
