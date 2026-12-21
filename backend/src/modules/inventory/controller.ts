import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { InventoryService } from "./service";
import type {
  InventoryOperationsService,
  createCountSheetSchema,
  createDirectMovementSchema,
  createPickingListSchema,
  opsListQuerySchema,
  updatePickingStatusSchema,
} from "./operations";
import type { z } from "zod";
import type { CreateAdjustmentInput, MovementQuery, StockQuery } from "./validation";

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

export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly ops: InventoryOperationsService,
  ) {}

  stock = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as StockQuery;
    const page = await this.inventoryService.stock(organizationId(req), query);
    sendSuccess(res, { message: "Inventory stock", data: page });
  });

  movements = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as MovementQuery;
    const page = await this.inventoryService.movements(organizationId(req), query);
    sendSuccess(res, { message: "Inventory movements", data: page });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const options = await this.inventoryService.formOptions(organizationId(req));
    sendSuccess(res, { message: "Inventory form options", data: options });
  });

  adjust = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreateAdjustmentInput;
    const result = await this.inventoryService.adjust(organizationId(req), actorId(req), body, meta(req));
    sendSuccess(res, { message: "Inventory adjusted", data: result }, 201);
  });

  entries = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as z.infer<typeof opsListQuerySchema>;
    const data = await this.ops.listEntries(organizationId(req), query);
    sendSuccess(res, { message: "Inventory entries", data });
  });

  createEntry = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof createDirectMovementSchema>;
    const data = await this.ops.recordDirectMovement(organizationId(req), actorId(req), "ENTRY", body);
    sendSuccess(res, { message: "Inventory entry recorded", data }, 201);
  });

  withdrawals = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as z.infer<typeof opsListQuerySchema>;
    const data = await this.ops.listWithdrawals(organizationId(req), query);
    sendSuccess(res, { message: "Inventory withdrawals", data });
  });

  createWithdrawal = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof createDirectMovementSchema>;
    const data = await this.ops.recordDirectMovement(organizationId(req), actorId(req), "WITHDRAWAL", body);
    sendSuccess(res, { message: "Inventory withdrawal recorded", data }, 201);
  });

  pickingLists = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as z.infer<typeof opsListQuerySchema>;
    const data = await this.ops.listPickingLists(organizationId(req), query);
    sendSuccess(res, { message: "Picking lists", data });
  });

  createPickingList = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof createPickingListSchema>;
    const data = await this.ops.createPickingList(organizationId(req), actorId(req), body);
    sendSuccess(res, { message: "Picking list created", data }, 201);
  });

  updatePickingStatus = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as z.infer<typeof updatePickingStatusSchema>;
    const data = await this.ops.updatePickingStatus(organizationId(req), actorId(req), params.id, body.status);
    sendSuccess(res, { message: "Picking list updated", data });
  });

  countSheets = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as z.infer<typeof opsListQuerySchema>;
    const data = await this.ops.listCountSheets(organizationId(req), query);
    sendSuccess(res, { message: "Inventory count sheets", data });
  });

  createCountSheet = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as z.infer<typeof createCountSheetSchema>;
    const data = await this.ops.createCountSheet(organizationId(req), actorId(req), body);
    sendSuccess(res, { message: "Inventory count sheet created", data }, 201);
  });

  postCountSheet = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const data = await this.ops.postCountSheet(organizationId(req), actorId(req), params.id);
    sendSuccess(res, { message: "Inventory count sheet posted", data });
  });
}
