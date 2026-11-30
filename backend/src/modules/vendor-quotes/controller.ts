import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { VendorQuoteService } from "./service";
import type {
  ChangeVendorQuoteStatusInput,
  ConvertVendorQuoteInput,
  CreateVendorQuoteInput,
  UpdateVendorQuoteInput,
  VendorQuoteListQuery,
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

export class VendorQuoteController {
  constructor(private readonly vendorQuoteService: VendorQuoteService) {}

  listVendorQuotes = asyncHandler(async (req: Request, res: Response) => {
    const page = await this.vendorQuoteService.listVendorQuotes(
      organizationId(req),
      req.validated?.query as VendorQuoteListQuery,
      permissions(req),
    );
    sendSuccess(res, { message: "Vendor quotes", data: page });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const options = await this.vendorQuoteService.formOptions(organizationId(req));
    sendSuccess(res, { message: "Vendor quote form options", data: options });
  });

  createVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const quote = await this.vendorQuoteService.createVendorQuote(
      organizationId(req),
      actorId(req),
      req.validated?.body as CreateVendorQuoteInput,
      meta(req),
    );
    sendSuccess(res, { message: "Vendor quote created", data: quote }, 201);
  });

  getVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const quote = await this.vendorQuoteService.getVendorQuote(organizationId(req), id(req));
    sendSuccess(res, { message: "Vendor quote", data: quote });
  });

  updateVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const quote = await this.vendorQuoteService.updateVendorQuote(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as UpdateVendorQuoteInput,
      meta(req),
    );
    sendSuccess(res, { message: "Vendor quote updated", data: quote });
  });

  changeVendorQuoteStatus = asyncHandler(async (req: Request, res: Response) => {
    const quote = await this.vendorQuoteService.changeVendorQuoteStatus(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as ChangeVendorQuoteStatusInput,
      meta(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Vendor quote status updated", data: quote });
  });

  duplicateVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const quote = await this.vendorQuoteService.duplicateVendorQuote(
      organizationId(req),
      actorId(req),
      id(req),
      meta(req),
    );
    sendSuccess(res, { message: "Vendor quote duplicated", data: quote }, 201);
  });

  deleteVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.vendorQuoteService.deleteVendorQuote(
      organizationId(req),
      actorId(req),
      id(req),
      meta(req),
    );
    sendSuccess(res, { message: "Vendor quote deleted", data: result });
  });

  restoreVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const quote = await this.vendorQuoteService.restoreVendorQuote(
      organizationId(req),
      actorId(req),
      id(req),
      meta(req),
    );
    sendSuccess(res, { message: "Vendor quote restored", data: quote });
  });

  convertVendorQuote = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.vendorQuoteService.convertVendorQuote(
      organizationId(req),
      actorId(req),
      id(req),
      req.validated?.body as ConvertVendorQuoteInput,
      meta(req),
    );
    sendSuccess(res, { message: "Vendor quote converted to purchase order", data: result }, 201);
  });
}
