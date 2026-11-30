import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { Request } from "express";

export interface IdempotencyRecord {
  requestHash: string;
  response: Prisma.JsonValue;
  statusCode: number;
}

export class IdempotencyService {
  constructor(private readonly db: PrismaClient) {}

  async find(
    organizationId: string,
    scope: string,
    key: string,
  ): Promise<IdempotencyRecord | null> {
    const row = await this.db.idempotencyRecord.findFirst({
      where: {
        organizationId,
        scope,
        key,
        expiresAt: { gt: new Date() },
      },
      select: { requestHash: true, response: true, statusCode: true },
    });
    if (!row) return null;
    return {
      requestHash: row.requestHash,
      response: row.response,
      statusCode: row.statusCode,
    };
  }

  async save(input: {
    organizationId: string;
    scope: string;
    key: string;
    entityType: string;
    entityId: string;
    requestHash: string;
    response: Prisma.JsonValue;
    statusCode: number;
    ttlHours?: number;
  }): Promise<void> {
    const expiresAt = new Date(Date.now() + (input.ttlHours ?? 24) * 60 * 60 * 1000);
    await this.db.idempotencyRecord.upsert({
      where: {
        organizationId_scope_key: {
          organizationId: input.organizationId,
          scope: input.scope,
          key: input.key,
        },
      },
      create: {
        organizationId: input.organizationId,
        scope: input.scope,
        key: input.key,
        entityType: input.entityType,
        entityId: input.entityId,
        requestHash: input.requestHash,
        response: input.response as Prisma.InputJsonValue,
        statusCode: input.statusCode,
        expiresAt,
      },
      update: {
        entityType: input.entityType,
        entityId: input.entityId,
        requestHash: input.requestHash,
        response: input.response as Prisma.InputJsonValue,
        statusCode: input.statusCode,
        expiresAt,
      },
    });
  }
}

export function idempotencyRequestHash(
  req: Request,
  organizationId: string,
  scope: string,
  key: string,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        organizationId,
        userId: req.auth?.userId ?? null,
        scope,
        key,
        body: req.body ?? null,
        query: req.query ?? null,
      }),
    )
    .digest("hex");
}
