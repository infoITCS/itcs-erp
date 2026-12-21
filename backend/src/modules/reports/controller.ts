import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { BaseController } from "../../common/http/base-controller";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import type { ReportsService } from "./service";

export class ReportsController extends BaseController<ReportsService> {
  salesSummary = asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.auth?.organizationId;
    if (!organizationId) throw new UnauthorizedError();
    const data = await this.service.salesSummary(organizationId);
    sendSuccess(res, { message: "Sales & executive reports summary", data });
  });

  financeSummary = asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.auth?.organizationId;
    if (!organizationId) throw new UnauthorizedError();
    const data = await this.service.financeSummary(organizationId);
    sendSuccess(res, { message: "Finance, tax & AR/AP reports summary", data });
  });

  inventorySummary = asyncHandler(async (req: Request, res: Response) => {
    const organizationId = req.auth?.organizationId;
    if (!organizationId) throw new UnauthorizedError();
    const data = await this.service.inventorySummary(organizationId);
    sendSuccess(res, { message: "Inventory & purchasing reports summary", data });
  });
}
