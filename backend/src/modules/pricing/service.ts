import type { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError } from "../../common/errors/app-error";
import type { AuditLogsService } from "../audit-logs/service";
import type { RequestMeta } from "../auth/types";
import { decodePricingCursor, toPricingPage } from "./page";
import type { PricingRepository } from "./repository";
import { PRICING_MODULE, type PricingWriteData } from "./types";
import type { CreatePricingInput, DuplicatePricingInput, PricingListQuery, UpdatePricingInput } from "./validation";

type PricingRow = {
  id: string;
  customerId: string | null;
  ownerUserId: string;
  createdAt: Date;
};

export class PricingService {
  constructor(
    private readonly repository: PricingRepository,
    private readonly audit: AuditLogsService,
  ) {}

  async list(organizationId: string, query: PricingListQuery, permissions: string[]) {
    if (query.includeDeleted && !permissions.includes("quotes:delete")) {
      throw new ForbiddenError();
    }
    const cursor = query.cursor ? decodePricingCursor(query.cursor) : null;
    const rows = await this.repository.list(
      organizationId,
      {
        q: query.q,
        customerId: query.customerId,
        ownerUserId: query.ownerUserId,
        includeDeleted: query.includeDeleted,
      },
      query.limit,
      query.order,
      cursor,
    );
    const page = toPricingPage(rows, query.limit);
    return { items: await this.enrich(organizationId, page.items), pageInfo: page.pageInfo };
  }

  async get(organizationId: string, id: string) {
    const record = await this.repository.findById(organizationId, id);
    if (!record) {
      throw new NotFoundError("Pricing calculation not found");
    }
    const [enriched] = await this.enrich(organizationId, [record]);
    return enriched;
  }

  async create(organizationId: string, actorId: string, input: CreatePricingInput, meta: RequestMeta) {
    const created = await this.repository.create(organizationId, actorId, {
      ...input,
      ownerUserId: input.ownerUserId ?? actorId,
    });
    await this.record(organizationId, actorId, "pricing.created", created.id, meta, {
      name: created.name,
      lineCount: Array.isArray(created.lines) ? created.lines.length : 0,
    });
    return this.get(organizationId, created.id);
  }

  async update(organizationId: string, actorId: string, id: string, input: UpdatePricingInput, meta: RequestMeta) {
    await this.get(organizationId, id);
    await this.repository.update(organizationId, actorId, id, input as Partial<PricingWriteData>);
    await this.record(organizationId, actorId, "pricing.updated", id, meta, {
      name: input.name ?? null,
      lineCount: input.lines ? input.lines.length : null,
    });
    return this.get(organizationId, id);
  }

  async duplicate(
    organizationId: string,
    actorId: string,
    id: string,
    input: DuplicatePricingInput,
    meta: RequestMeta,
  ) {
    const existing = await this.get(organizationId, id);
    const created = await this.repository.create(organizationId, actorId, {
      name: input?.name ?? `${existing.name} (Copy)`,
      customerId: existing.customerId,
      contactId: existing.contactId,
      opportunityId: existing.opportunityId,
      ownerUserId: existing.ownerUserId,
      currencyCode: existing.currencyCode,
      notes: existing.notes,
      settings: existing.settings as unknown as Record<string, unknown>,
      lines: existing.lines as unknown as Record<string, unknown>[],
      summary: existing.summary as unknown as Record<string, unknown>,
      quoteId: null,
    });
    await this.record(organizationId, actorId, "pricing.duplicated", created.id, meta, {
      sourceId: id,
      name: created.name,
    });
    return this.get(organizationId, created.id);
  }

  async remove(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.get(organizationId, id);
    await this.repository.softDelete(id, actorId);
    await this.record(organizationId, actorId, "pricing.deleted", id, meta, {
      name: existing.name,
    });
    return { id };
  }

  private async enrich<T extends PricingRow>(organizationId: string, rows: T[]) {
    const customerIds = [...new Set(rows.map((row) => row.customerId).filter((value): value is string => Boolean(value)))];
    const ownerIds = [...new Set(rows.map((row) => row.ownerUserId))];
    const [customers, owners] = await Promise.all([
      this.repository.findCustomerRefs(organizationId, customerIds),
      this.repository.findUserRefs(organizationId, ownerIds),
    ]);
    const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
    const ownerMap = new Map(
      owners.map((owner) => [
        owner.id,
        { id: owner.id, name: `${owner.firstName} ${owner.lastName}`.trim(), email: owner.email },
      ]),
    );

    return rows.map((row) => ({
      ...row,
      customer: row.customerId ? customerMap.get(row.customerId) ?? null : null,
      owner: ownerMap.get(row.ownerUserId) ?? null,
    }));
  }

  private record(
    organizationId: string,
    actorId: string,
    action: string,
    entityId: string,
    meta: RequestMeta,
    newValues: Prisma.InputJsonValue,
  ) {
    return this.audit.record({
      organizationId,
      userId: actorId,
      action,
      module: PRICING_MODULE,
      entityType: "pricing-calculation",
      entityId,
      newValues,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}
