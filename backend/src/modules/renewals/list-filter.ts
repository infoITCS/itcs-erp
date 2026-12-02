import { Prisma, type RenewalStatus, type RenewalType } from "@prisma/client";
import { createdAtRange } from "../../common/pagination/list-query";
import type { RenewalStatusValue, RenewalTypeValue } from "./types";

export interface RenewalListFilter {
  organizationId: string;
  q?: string;
  status?: RenewalStatusValue;
  type?: RenewalTypeValue;
  customerId?: string;
  ownerUserId?: string;
  projectId?: string;
  expiring?: boolean;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
}

export function buildRenewalListWhere(filter: RenewalListFilter): Prisma.RenewalWhereInput {
  const search = filter.q?.trim();
  const createdAt = createdAtRange(filter.from, filter.to);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const horizon = new Date(today);
  horizon.setUTCDate(horizon.getUTCDate() + 30);

  return {
    organizationId: filter.organizationId,
    ...(filter.includeDeleted ? {} : { deletedAt: null }),
    ...(filter.status ? { status: filter.status as RenewalStatus } : {}),
    ...(filter.type ? { type: filter.type as RenewalType } : {}),
    ...(filter.customerId ? { customerId: filter.customerId } : {}),
    ...(filter.ownerUserId ? { ownerUserId: filter.ownerUserId } : {}),
    ...(filter.projectId ? { projectId: filter.projectId } : {}),
    ...(filter.expiring
      ? { status: "ACTIVE", expiryDate: { gte: today, lte: horizon } }
      : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { renewalNumber: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}
