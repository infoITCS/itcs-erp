import { Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { OPEN_STAGES } from "../opportunities/types";
import type { PipelinePeriodType } from "./types";
import type { SalesTargetInput } from "./validation";

const renewalPipelineSelect = {
  id: true,
  renewalNumber: true,
  title: true,
  status: true,
  type: true,
  billingCycle: true,
  customerId: true,
  productId: true,
  ownerUserId: true,
  currencyCode: true,
  totalValue: true,
  expiryDate: true,
  noticeDays: true,
  autoRenew: true,
  invoiceId: true,
  projectId: true,
} satisfies Prisma.RenewalSelect;

const opportunityPipelineSelect = {
  id: true,
  opportunityNumber: true,
  title: true,
  stage: true,
  customerId: true,
  ownerUserId: true,
  estimatedValue: true,
  currencyCode: true,
  estimatedValueBase: true,
  baseCurrencyCode: true,
  probabilityPercent: true,
  expectedCloseDate: true,
  nextAction: true,
  nextActionDueAt: true,
  prospectDisplayName: true,
} satisfies Prisma.OpportunitySelect;

export type RenewalPipelineRow = Prisma.RenewalGetPayload<{ select: typeof renewalPipelineSelect }>;
export type OpportunityPipelineRow = Prisma.OpportunityGetPayload<{
  select: typeof opportunityPipelineSelect;
}>;

export interface InvoiceActualRow {
  ownerUserId: string;
  issueDate: Date;
  totalBase: Prisma.Decimal | null;
  total: Prisma.Decimal;
}

export interface PaymentActualRow {
  receivedDate: Date;
  amount: Prisma.Decimal;
  invoice: {
    ownerUserId: string;
    exchangeRateToBase: Prisma.Decimal | null;
  };
}

export class SalesPipelineRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async findOrganizationBaseCurrency(organizationId: string) {
    return this.db.organization.findUnique({
      where: { id: organizationId },
      select: { baseCurrencyCode: true },
    });
  }

  async listOwners(organizationId: string) {
    return this.db.user.findMany({
      where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async findActiveOwner(organizationId: string, ownerUserId: string) {
    return this.db.user.findFirst({
      where: {
        id: ownerUserId,
        status: "ACTIVE",
        memberships: { some: { organizationId, status: "ACTIVE" } },
      },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async findCustomerNames(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db.customer.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, displayName: true },
    });
  }

  async findOpportunityProducts(organizationId: string, opportunityIds: string[]) {
    if (opportunityIds.length === 0) {
      return [];
    }
    return this.db.opportunityProductInterest.findMany({
      where: { organizationId, opportunityId: { in: opportunityIds } },
      orderBy: [{ opportunityId: "asc" }, { sortOrder: "asc" }],
      select: { opportunityId: true, productId: true, productName: true },
    });
  }

  async findProductNames(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db.product.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, name: true },
    });
  }

  async listLatestExchangeRates(organizationId: string) {
    const rows = await this.db.exchangeRate.findMany({
      where: { organizationId, isActive: true },
      orderBy: { effectiveDate: "desc" },
      select: { baseCurrencyCode: true, quoteCurrencyCode: true, rate: true },
    });
    const rates = new Map<string, string>();
    for (const row of rows) {
      const key = `${row.baseCurrencyCode}:${row.quoteCurrencyCode}`;
      if (!rates.has(key)) {
        rates.set(key, row.rate.toString());
      }
    }
    return rates;
  }

  async listRenewals(organizationId: string, from: Date, to: Date, ownerUserId?: string) {
    return this.db.renewal.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: { in: ["DRAFT", "ACTIVE"] },
        expiryDate: { gte: from, lt: to },
        ...(ownerUserId ? { ownerUserId } : {}),
      },
      orderBy: [{ expiryDate: "asc" }, { id: "asc" }],
      select: renewalPipelineSelect,
    });
  }

  async listOpportunities(organizationId: string, from: Date, to: Date, ownerUserId?: string) {
    return this.db.opportunity.findMany({
      where: {
        organizationId,
        deletedAt: null,
        stage: { in: [...OPEN_STAGES] },
        expectedCloseDate: { gte: from, lt: to },
        ...(ownerUserId ? { ownerUserId } : {}),
      },
      orderBy: [{ expectedCloseDate: "asc" }, { id: "asc" }],
      select: opportunityPipelineSelect,
    });
  }

  async listInvoiceActuals(
    organizationId: string,
    from: Date,
    to: Date,
    ownerUserId?: string,
  ): Promise<InvoiceActualRow[]> {
    return this.db.invoice.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: { in: ["SENT", "PARTIALLY_PAID", "PAID", "OVERDUE"] },
        issueDate: { gte: from, lt: to },
        ...(ownerUserId ? { ownerUserId } : {}),
      },
      orderBy: [{ issueDate: "asc" }, { id: "asc" }],
      select: { ownerUserId: true, issueDate: true, totalBase: true, total: true },
    });
  }

  async listPaymentActuals(
    organizationId: string,
    from: Date,
    to: Date,
    ownerUserId?: string,
  ): Promise<PaymentActualRow[]> {
    return this.db.payment.findMany({
      where: {
        organizationId,
        deletedAt: null,
        receivedDate: { gte: from, lt: to },
        invoice: {
          deletedAt: null,
          ...(ownerUserId ? { ownerUserId } : {}),
        },
      },
      orderBy: [{ receivedDate: "asc" }, { id: "asc" }],
      select: {
        receivedDate: true,
        amount: true,
        invoice: { select: { ownerUserId: true, exchangeRateToBase: true } },
      },
    });
  }

  async listTargets(
    organizationId: string,
    periodType: PipelinePeriodType,
    periodYear: number,
    periodNumber: number,
    ownerUserId?: string,
  ) {
    return this.db.salesTarget.findMany({
      where: {
        organizationId,
        periodType,
        periodYear,
        periodNumber,
        ...(ownerUserId ? { ownerUserId } : {}),
      },
      orderBy: [{ ownerUserId: "asc" }],
      select: {
        id: true,
        ownerUserId: true,
        periodType: true,
        periodYear: true,
        periodNumber: true,
        targetAmount: true,
        currencyCode: true,
        updatedAt: true,
      },
    });
  }

  async upsertTarget(
    organizationId: string,
    actorId: string,
    input: SalesTargetInput & { currencyCode: string },
  ) {
    return this.db.salesTarget.upsert({
      where: {
        organizationId_ownerUserId_periodType_periodYear_periodNumber: {
          organizationId,
          ownerUserId: input.ownerUserId,
          periodType: input.periodType,
          periodYear: input.periodYear,
          periodNumber: input.periodNumber,
        },
      },
      create: {
        organizationId,
        ownerUserId: input.ownerUserId,
        periodType: input.periodType,
        periodYear: input.periodYear,
        periodNumber: input.periodNumber,
        targetAmount: input.targetAmount,
        currencyCode: input.currencyCode,
        createdById: actorId,
        updatedById: actorId,
      },
      update: {
        targetAmount: input.targetAmount,
        currencyCode: input.currencyCode,
        updatedById: actorId,
      },
      select: {
        id: true,
        ownerUserId: true,
        periodType: true,
        periodYear: true,
        periodNumber: true,
        targetAmount: true,
        currencyCode: true,
        updatedAt: true,
      },
    });
  }

  async deleteTarget(organizationId: string, id: string) {
    return this.db.salesTarget.deleteMany({ where: { id, organizationId } });
  }
}
