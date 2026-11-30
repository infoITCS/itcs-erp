import type { Prisma } from "@prisma/client";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ConflictError } from "../errors/app-error";
import { IdempotencyService, idempotencyRequestHash } from "./service";

function responseEntityId(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const data = (body as { data?: unknown }).data;
  if (!data || typeof data !== "object") return null;
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" ? id : null;
}

export function withIdempotency(
  service: IdempotencyService,
  scope: string,
  entityType: string,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    void (async () => {
      const organizationId = req.auth?.organizationId;
      const key = req.header("idempotency-key")?.trim();
      if (!organizationId || !key) {
        next();
        return;
      }

      const requestHash = idempotencyRequestHash(req, organizationId, scope, key);
      const existing = await service.find(organizationId, scope, key);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ConflictError("The idempotency key was already used with a different payload");
        }
        res.status(existing.statusCode).json(existing.response);
        return;
      }

      const originalJson = res.json.bind(res);
      let captured: Prisma.JsonValue | null = null;
      res.json = ((body: unknown) => {
        if (body && typeof body === "object") {
          captured = body as Prisma.JsonValue;
        }
        return originalJson(body);
      }) as Response["json"];

      res.once("finish", () => {
        if (res.statusCode >= 400 || !captured) return;
        const entityId = responseEntityId(captured);
        if (!entityId) return;
        void service
          .save({
            organizationId,
            scope,
            key,
            entityType,
            entityId,
            requestHash,
            response: captured,
            statusCode: res.statusCode,
          })
          .catch(() => undefined);
      });

      next();
    })().catch(next);
  };
}
