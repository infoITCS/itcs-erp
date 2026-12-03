import type { Prisma } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { pricingCursorWhere, type PricingCursor } from "./page";
import type { PricingListFilters, PricingWriteData } from "./types";

export class PricingRepository extends BaseRepository {
  async list(
    organizationId: string,
    filters: PricingListFilters,
    limit: number,
    order: "asc" | "desc",
    cursor: PricingCursor | null,
  ) {
    const and: Prisma.PricingCalculationWhereInput[] = [];
    if (filters.q) {
      and.push({
        OR: [
          { name: { contains: filters.q, mode: "insensitive" } },
          { notes: { contains: filters.q, mode: "insensitive" } },
        ],
      });
    }
    if (cursor) {
      and.push(pricingCursorWhere(cursor, order) as Prisma.PricingCalculationWhereInput);
    }

    return this.db.pricingCalculation.findMany({
      where: {
        organizationId,
        deletedAt: filters.includeDeleted ? undefined : null,
        customerId: filters.customerId,
        ownerUserId: filters.ownerUserId,
        ...(and.length > 0 ? { AND: and } : {}),
      },
      orderBy: [{ createdAt: order }, { id: order }],
      take: limit + 1,
    });
  }

  async findById(organizationId: string, id: string) {
    return this.db.pricingCalculation.findFirst({ where: { id, organizationId } });
  }

  async create(organizationId: string, actorId: string, input: PricingWriteData) {
    const data: Prisma.PricingCalculationUncheckedCreateInput = {
      organizationId,
      name: input.name,
      customerId: input.customerId ?? null,
      contactId: input.contactId ?? null,
      opportunityId: input.opportunityId ?? null,
      ownerUserId: input.ownerUserId ?? actorId,
      currencyCode: input.currencyCode ?? "PKR",
      settings: input.settings as Prisma.InputJsonValue,
      lines: input.lines as Prisma.InputJsonValue,
      summary: input.summary as Prisma.InputJsonValue,
      notes: input.notes ?? null,
      quoteId: input.quoteId ?? null,
      createdById: actorId,
      updatedById: actorId,
    };
    return this.db.pricingCalculation.create({ data });
  }

  async update(organizationId: string, actorId: string, id: string, input: Partial<PricingWriteData>) {
    const data: Prisma.PricingCalculationUncheckedUpdateInput = { updatedById: actorId };
    if (input.name !== undefined) data.name = input.name;
    if (input.customerId !== undefined) data.customerId = input.customerId;
    if (input.contactId !== undefined) data.contactId = input.contactId;
    if (input.opportunityId !== undefined) data.opportunityId = input.opportunityId;
    if (input.ownerUserId !== undefined) data.ownerUserId = input.ownerUserId;
    if (input.currencyCode !== undefined) data.currencyCode = input.currencyCode;
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.settings !== undefined) data.settings = input.settings as Prisma.InputJsonValue;
    if (input.lines !== undefined) data.lines = input.lines as Prisma.InputJsonValue;
    if (input.summary !== undefined) data.summary = input.summary as Prisma.InputJsonValue;
    if (input.quoteId !== undefined) data.quoteId = input.quoteId;

    return this.db.pricingCalculation.update({ where: { id, organizationId }, data });
  }

  async softDelete(id: string, actorId: string) {
    return this.db.pricingCalculation.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
  }

  async findCustomerRefs(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db.customer.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, customerNumber: true, displayName: true },
    });
  }

  async findUserRefs(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db.user.findMany({
      where: { id: { in: ids }, memberships: { some: { organizationId } } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }
}
