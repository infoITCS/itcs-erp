import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { DocumentTemplateService } from "./service";
import type { DocumentTemplateInput } from "./validation";

function meta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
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

export class DocumentTemplateController {
  constructor(private readonly service: DocumentTemplateService) {}

  get = asyncHandler(async (req: Request, res: Response) => {
    const template = await this.service.get(organizationId(req));
    sendSuccess(res, { message: "Document template", data: template });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as DocumentTemplateInput;
    const template = await this.service.update(
      organizationId(req),
      actorId(req),
      body,
      meta(req),
    );
    sendSuccess(res, { message: "Document template updated", data: template });
  });
}
