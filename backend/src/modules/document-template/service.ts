import type { Prisma } from "@prisma/client";
import { NotFoundError } from "../../common/errors/app-error";
import type { AuditWriter } from "../audit-logs/types";
import type { RequestMeta } from "../auth/types";
import type { DocumentTemplateRepository } from "./repository";
import type { DocumentTemplateInput } from "./validation";

function summarize(template: Prisma.JsonValue | null): Prisma.InputJsonValue {
  if (!template || typeof template !== "object" || Array.isArray(template)) {
    return { configured: false };
  }

  const record = template as Record<string, unknown>;
  const entries = Object.entries(record).filter(([key]) => key !== "logoUrl");
  return {
    ...Object.fromEntries(entries),
    hasCustomLogo: Boolean(record.logoUrl),
  } as Prisma.InputJsonValue;
}

export class DocumentTemplateService {
  constructor(
    private readonly repository: DocumentTemplateRepository,
    private readonly audit: AuditWriter,
  ) {}

  async get(organizationId: string): Promise<Prisma.JsonValue | null> {
    const row = await this.repository.findForOrganization(organizationId);
    if (!row) {
      throw new NotFoundError("Organization not found");
    }
    return row.documentTemplate ?? null;
  }

  async update(
    organizationId: string,
    actorId: string,
    input: DocumentTemplateInput,
    meta: RequestMeta,
  ): Promise<Prisma.JsonValue | null> {
    const existing = await this.repository.findForOrganization(organizationId);
    if (!existing) {
      throw new NotFoundError("Organization not found");
    }

    const updated = await this.repository.save(
      organizationId,
      input as unknown as Prisma.InputJsonValue,
    );

    await this.audit.record({
      organizationId,
      userId: actorId,
      action: "organizations.document_template.updated",
      module: "organizations",
      entityType: "organization",
      entityId: organizationId,
      oldValues: summarize(existing.documentTemplate),
      newValues: summarize(updated.documentTemplate),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated.documentTemplate ?? null;
  }
}
