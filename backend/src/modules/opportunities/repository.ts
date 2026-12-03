import { DocumentType, Prisma, type CustomerLeadSource, type OpportunityStage, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { ConflictError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { createdAtRange } from "../../common/pagination/list-query";
import { buildOpportunityListWhere, type OpportunityListFilter } from "./list-filter";
import { decodeOpportunityCursor, opportunityCursorWhere, type OpportunitySort } from "./page";
import {
  OPEN_STAGES,
  type OpportunityCloseForecast,
  type OpportunityLostReasonSummary,
  type OpportunityPipelineSummary,
  type OpportunityStageSummary,
} from "./types";
import type {
  CreateProductInterestInput,
  UpdateProductInterestInput,
} from "./validation";

const opportunitySelect = {
  id: true,
  organizationId: true,
  opportunityNumber: true,
  title: true,
  description: true,
  stage: true,
  customerId: true,
  contactId: true,
  resellerId: true,
  leadId: true,
  tenderId: true,
  ownerUserId: true,
  leadSource: true,
  estimatedValue: true,
  currencyCode: true,
  exchangeRateToBase: true,
  estimatedValueBase: true,
  baseCurrencyCode: true,
  probabilityPercent: true,
  expectedCloseDate: true,
  nextAction: true,
  nextActionDueAt: true,
  lostReason: true,
  lostReasonDetail: true,
  competitorName: true,
  wonAt: true,
  lostAt: true,
  closedAt: true,
  reopenedAt: true,
  prospectDisplayName: true,
  prospectLegalName: true,
  prospectEmail: true,
  prospectPhone: true,
  prospectCountryCode: true,
  notes: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, customerNumber: true, displayName: true, status: true, email: true } },
  contact: { select: { id: true, displayName: true, email: true } },
  reseller: { select: { id: true, displayName: true } },
  lead: { select: { id: true, leadNumber: true, displayName: true, status: true, source: true } },
  tender: { select: { id: true, tenderNumber: true, title: true, status: true } },
  owner: { select: { id: true, firstName: true, lastName: true, email: true } },
} satisfies Prisma.OpportunitySelect;

const interestSelect = {
  id: true,
  organizationId: true,
  opportunityId: true,
  productId: true,
  quantity: true,
  estimatedUnitAmount: true,
  productCode: true,
  productName: true,
  notes: true,
  sortOrder: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OpportunityProductInterestSelect;

export class OpportunitiesRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(
    filter: OpportunityListFilter,
    limit: number,
    sort: OpportunitySort,
    order: "asc" | "desc",
    cursor?: string,
  ) {
    const decoded = cursor ? decodeOpportunityCursor(cursor) : null;
    const where = buildOpportunityListWhere(filter);
    return this.db.opportunity.findMany({
      where: decoded && decoded.sort === sort ? { AND: [where, opportunityCursorWhere(decoded, order)] } : where,
      orderBy: [{ [sort]: order }, { id: order }],
      take: limit + 1,
      select: opportunitySelect,
    });
  }

  private pipelineWhere(filter: OpportunityListFilter): Prisma.Sql {
    const conditions: Prisma.Sql[] = [Prisma.sql`"organization_id" = ${filter.organizationId}::uuid`];
    if (!filter.includeDeleted) conditions.push(Prisma.sql`"deleted_at" IS NULL`);
    if (filter.stage) conditions.push(Prisma.sql`"stage" = ${filter.stage}::opportunity_stage`);
    if (filter.customerId) conditions.push(Prisma.sql`"customer_id" = ${filter.customerId}::uuid`);
    if (filter.resellerId) conditions.push(Prisma.sql`"reseller_id" = ${filter.resellerId}::uuid`);
    if (filter.ownerUserId) conditions.push(Prisma.sql`"owner_user_id" = ${filter.ownerUserId}::uuid`);
    if (filter.leadSource) conditions.push(Prisma.sql`"lead_source" = ${filter.leadSource}::customer_lead_source`);

    const createdAt = createdAtRange(filter.from, filter.to);
    if (createdAt?.gte) conditions.push(Prisma.sql`"created_at" >= ${createdAt.gte}`);
    if (createdAt?.lte) conditions.push(Prisma.sql`"created_at" <= ${createdAt.lte}`);

    const search = filter.q?.trim();
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(Prisma.sql`("title" ILIKE ${pattern} OR "opportunity_number" ILIKE ${pattern} OR "prospect_display_name" ILIKE ${pattern} OR "prospect_email" ILIKE ${pattern})`);
    }

    return Prisma.join(conditions, " AND ");
  }

  async pipelineSummary(filter: OpportunityListFilter): Promise<OpportunityPipelineSummary> {
    const where = this.pipelineWhere(filter);
    type StageRow = { stage: string; count: number; value: string; weighted_value: string };
    type ForecastRow = { month: string; count: number; value: string };
    type ReasonRow = { reason: string; count: number; value: string };

    const [organization, stageRows, forecastRows, reasonRows] = await Promise.all([
      this.db.organization.findUnique({
        where: { id: filter.organizationId },
        select: { baseCurrencyCode: true },
      }),
      this.db.$queryRaw<StageRow[]>(Prisma.sql`
        SELECT
          "stage"::text AS stage,
          COUNT(*)::int AS count,
          COALESCE(SUM(COALESCE("estimated_value_base", "estimated_value")), 0)::text AS value,
          COALESCE(SUM(COALESCE("estimated_value_base", "estimated_value") * "probability_percent" / 100.0), 0)::text AS weighted_value
        FROM "opportunities"
        WHERE ${where}
        GROUP BY "stage"
      `),
      this.db.$queryRaw<ForecastRow[]>(Prisma.sql`
        SELECT
          TO_CHAR("expected_close_date", 'YYYY-MM') AS month,
          COUNT(*)::int AS count,
          COALESCE(SUM(COALESCE("estimated_value_base", "estimated_value")), 0)::text AS value
        FROM "opportunities"
        WHERE ${where}
          AND "expected_close_date" IS NOT NULL
          AND "stage"::text IN ('NEW', 'QUALIFICATION', 'NEEDS_ANALYSIS', 'PROPOSAL', 'NEGOTIATION')
        GROUP BY 1
        ORDER BY 1
      `),
      this.db.$queryRaw<ReasonRow[]>(Prisma.sql`
        SELECT
          "lost_reason"::text AS reason,
          COUNT(*)::int AS count,
          COALESCE(SUM(COALESCE("estimated_value_base", "estimated_value")), 0)::text AS value
        FROM "opportunities"
        WHERE ${where}
          AND "lost_reason" IS NOT NULL
        GROUP BY "lost_reason"
        ORDER BY COUNT(*) DESC
      `),
    ]);

    const stages: OpportunityStageSummary[] = stageRows.map((row) => ({
      stage: row.stage as OpportunityStageSummary["stage"],
      count: Number(row.count),
      value: row.value,
      weightedValue: row.weighted_value,
    }));
    const open = stages.filter((row) => (OPEN_STAGES as readonly string[]).includes(row.stage));
    const won = stages.filter((row) => row.stage === "WON");
    const lost = stages.filter((row) => row.stage === "LOST");
    const sum = (rows: OpportunityStageSummary[], key: "value" | "weightedValue") =>
      rows.reduce((total, row) => total.plus(row[key]), new Prisma.Decimal(0)).toString();

    return {
      currency: organization?.baseCurrencyCode ?? "USD",
      totals: {
        openDeals: open.reduce((total, row) => total + row.count, 0),
        openValue: sum(open, "value"),
        weightedValue: sum(open, "weightedValue"),
        wonDeals: won.reduce((total, row) => total + row.count, 0),
        wonValue: sum(won, "value"),
        lostDeals: lost.reduce((total, row) => total + row.count, 0),
        lostValue: sum(lost, "value"),
      },
      stages,
      forecast: forecastRows.map((row) => ({ month: row.month, count: Number(row.count), value: row.value })) as OpportunityCloseForecast[],
      lostReasons: reasonRows.map((row) => ({
        reason: row.reason as OpportunityLostReasonSummary["reason"],
        count: Number(row.count),
        value: row.value,
      })),
    };
  }

  async findById(organizationId: string, id: string, includeDeleted = false) {
    return this.db.opportunity.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: opportunitySelect,
    });
  }

  async findByTenderId(organizationId: string, tenderId: string, includeDeleted = false) {
    return this.db.opportunity.findFirst({
      where: { organizationId, tenderId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: opportunitySelect,
    });
  }

  async findOrganization(organizationId: string) {
    return this.db.organization.findUnique({
      where: { id: organizationId },
      select: { baseCurrencyCode: true },
    });
  }

  async currencyIsActive(code: string): Promise<boolean> {
    const currency = await this.db.currency.findUnique({ where: { code }, select: { isActive: true } });
    return currency?.isActive === true;
  }

  /**
   * Latest active rate on or before the UTC calendar day of `asOf`.
   * `rate` is quote-currency units per 1 unit of the base currency, matching ExchangeRate.
   * This is only for writing a new snapshot. Reads return the stored snapshot and do not call this.
   */
  async findExchangeRateValue(
    organizationId: string,
    baseCurrencyCode: string,
    quoteCurrencyCode: string,
    asOf: Date = utcDateOnly(new Date()),
  ): Promise<string | null> {
    const row = await this.db.exchangeRate.findFirst({
      where: { organizationId, baseCurrencyCode, quoteCurrencyCode, isActive: true, effectiveDate: { lte: asOf } },
      orderBy: { effectiveDate: "desc" },
      select: { rate: true },
    });
    return row ? row.rate.toString() : null;
  }

  async listOwnerOptions(organizationId: string) {
    return this.db.user.findMany({
      where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async listResellerOptions(organizationId: string) {
    return this.db.reseller.findMany({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true },
    });
  }

  async findActiveOrgUser(organizationId: string, userId: string) {
    return this.db.user.findFirst({
      where: { id: userId, status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async findCustomerForLink(organizationId: string, customerId: string) {
    return this.db.customer.findFirst({
      where: { id: customerId, organizationId, deletedAt: null },
      select: { id: true, status: true, displayName: true, customerNumber: true, email: true },
    });
  }

  async findContactForOpportunity(organizationId: string, contactId: string) {
    return this.db.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      select: { id: true, customerId: true, displayName: true },
    });
  }

  async findResellerForOpportunity(organizationId: string, resellerId: string) {
    return this.db.reseller.findFirst({
      where: { id: resellerId, organizationId, deletedAt: null },
      select: { id: true, displayName: true },
    });
  }

  async findProductSnapshot(organizationId: string, productId: string) {
    return this.db.product.findFirst({
      where: { id: productId, organizationId, deletedAt: null, status: "ACTIVE" },
      select: { id: true, code: true, name: true },
    });
  }

  async create(organizationId: string, actorId: string, input: OpportunityCreateData) {
    const id = await this.transaction((tx) => this.createIn(tx, organizationId, actorId, input));
    return this.findById(organizationId, id);
  }

  /** Creates an opportunity on the caller's transaction. Used by lead and tender conversion. */
  async createIn(
    tx: Prisma.TransactionClient,
    organizationId: string,
    actorId: string,
    input: OpportunityCreateData,
  ): Promise<string> {
    const opportunityNumber = await allocateDocumentNumberIn(tx, organizationId, "OPPORTUNITY");
    const created = await tx.opportunity.create({
      data: {
        organizationId,
        opportunityNumber,
        title: input.title,
        description: input.description ?? null,
        stage: (input.stage as OpportunityStage | undefined) ?? "NEW",
        customerId: input.customerId ?? null,
        contactId: input.contactId ?? null,
        resellerId: input.resellerId ?? null,
        leadId: input.leadId ?? null,
        tenderId: input.tenderId ?? null,
        ownerUserId: input.ownerUserId,
        leadSource: (input.leadSource as CustomerLeadSource | undefined) ?? null,
        estimatedValue: input.estimatedValue,
        currencyCode: input.currencyCode,
        exchangeRateToBase: input.exchangeRateToBase,
        estimatedValueBase: input.estimatedValueBase,
        baseCurrencyCode: input.baseCurrencyCode,
        probabilityPercent: input.probabilityPercent,
        wonAt: input.wonAt ?? null,
        closedAt: input.closedAt ?? null,
        expectedCloseDate: input.expectedCloseDate ? dateOnly(input.expectedCloseDate) : null,
        nextAction: input.nextAction ?? null,
        nextActionDueAt: input.nextActionDueAt ? new Date(input.nextActionDueAt) : null,
        competitorName: input.competitorName ?? null,
        prospectDisplayName: input.prospectDisplayName ?? null,
        prospectLegalName: input.prospectLegalName ?? null,
        prospectEmail: input.prospectEmail ?? null,
        prospectPhone: input.prospectPhone ?? null,
        prospectCountryCode: input.prospectCountryCode ?? null,
        notes: input.notes ?? null,
        createdById: actorId,
        updatedById: actorId,
      },
      select: { id: true },
    });
    return created.id;
  }

  async update(organizationId: string, id: string, actorId: string, input: OpportunityUpdateData) {
    const existing = await this.findById(organizationId, id);
    if (!existing) {
      return null;
    }
    await this.db.opportunity.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
        ...(input.contactId !== undefined ? { contactId: input.contactId } : {}),
        ...(input.resellerId !== undefined ? { resellerId: input.resellerId } : {}),
        ...(input.ownerUserId !== undefined ? { ownerUserId: input.ownerUserId } : {}),
        ...(input.leadSource !== undefined ? { leadSource: input.leadSource as CustomerLeadSource | null } : {}),
        ...(input.estimatedValue !== undefined ? { estimatedValue: input.estimatedValue } : {}),
        ...(input.currencyCode !== undefined ? { currencyCode: input.currencyCode } : {}),
        ...(input.exchangeRateToBase !== undefined ? { exchangeRateToBase: input.exchangeRateToBase } : {}),
        ...(input.estimatedValueBase !== undefined ? { estimatedValueBase: input.estimatedValueBase } : {}),
        ...(input.baseCurrencyCode !== undefined ? { baseCurrencyCode: input.baseCurrencyCode } : {}),
        ...(input.probabilityPercent !== undefined ? { probabilityPercent: input.probabilityPercent } : {}),
        ...(input.expectedCloseDate !== undefined
          ? { expectedCloseDate: input.expectedCloseDate ? dateOnly(input.expectedCloseDate) : null }
          : {}),
        ...(input.nextAction !== undefined ? { nextAction: input.nextAction ?? null } : {}),
        ...(input.nextActionDueAt !== undefined
          ? { nextActionDueAt: input.nextActionDueAt ? new Date(input.nextActionDueAt) : null }
          : {}),
        ...(input.competitorName !== undefined ? { competitorName: input.competitorName ?? null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes ?? null } : {}),
        ...(input.prospectDisplayName !== undefined ? { prospectDisplayName: input.prospectDisplayName ?? null } : {}),
        ...(input.prospectLegalName !== undefined ? { prospectLegalName: input.prospectLegalName ?? null } : {}),
        ...(input.prospectEmail !== undefined ? { prospectEmail: input.prospectEmail ?? null } : {}),
        ...(input.prospectPhone !== undefined ? { prospectPhone: input.prospectPhone ?? null } : {}),
        ...(input.prospectCountryCode !== undefined ? { prospectCountryCode: input.prospectCountryCode ?? null } : {}),
        updatedById: actorId,
      },
    });
    return this.findById(organizationId, id);
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const result = await this.db.opportunity.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restore(organizationId: string, id: string, actorId: string) {
    const result = await this.db.opportunity.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1;
  }

  async changeStage(
    organizationId: string,
    id: string,
    actorId: string,
    data: { stage: string; probabilityPercent: number; expectedCloseDate?: string },
  ) {
    const result = await this.db.opportunity.updateMany({
      where: {
        id,
        organizationId,
        deletedAt: null,
        stage: { in: [...OPEN_STAGES] },
      },
      data: {
        stage: data.stage as Prisma.OpportunityUpdateInput["stage"],
        probabilityPercent: data.probabilityPercent,
        ...(data.expectedCloseDate !== undefined ? { expectedCloseDate: dateOnly(data.expectedCloseDate) } : {}),
        updatedById: actorId,
      },
    });
    return result.count === 1 ? this.findById(organizationId, id) : null;
  }

  async markWon(
    organizationId: string,
    id: string,
    actorId: string,
    probabilityPercent: number,
    projectInput: WonProjectData,
  ) {
    const result = await this.transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.opportunity.updateMany({
        where: {
          id,
          organizationId,
          deletedAt: null,
          stage: { in: [...OPEN_STAGES] },
        },
        data: {
          stage: "WON",
          probabilityPercent,
          wonAt: now,
          lostAt: null,
          closedAt: now,
          lostReason: null,
          lostReasonDetail: null,
          updatedById: actorId,
        },
      });
      if (updated.count !== 1) {
        return null;
      }

      const linkedProject = await tx.project.findFirst({
        where: { organizationId, opportunityId: id },
        select: { id: true, projectNumber: true },
      });
      if (linkedProject) {
        return { createdProject: null, project: linkedProject };
      }

      const projectNumber = await allocateDocumentNumberIn(tx, organizationId, DocumentType.PROJECT);
      const createdProject = await tx.project.create({
        data: {
          organizationId,
          projectNumber,
          name: projectInput.name,
          description: projectInput.description,
          status: "PLANNED",
          customerId: projectInput.customerId,
          contactId: projectInput.contactId,
          ownerUserId: projectInput.ownerUserId,
          leadId: projectInput.leadId,
          opportunityId: id,
          currencyCode: projectInput.currencyCode,
          startDate: utcDateOnly(now),
          notes: buildWonProjectNotes(projectInput),
          createdById: actorId,
          updatedById: actorId,
        },
        select: { id: true, projectNumber: true },
      });
      return { createdProject, project: createdProject };
    });
    if (!result) {
      return null;
    }
    const opportunity = await this.findById(organizationId, id);
    return opportunity ? { ...result, opportunity } : null;
  }

  async markLost(
    organizationId: string,
    id: string,
    actorId: string,
    data: { probabilityPercent: number; lostReason: string; lostReasonDetail?: string; competitorName?: string },
  ) {
    const now = new Date();
    const result = await this.db.opportunity.updateMany({
      where: {
        id,
        organizationId,
        deletedAt: null,
        stage: { in: [...OPEN_STAGES] },
      },
      data: {
        stage: "LOST",
        probabilityPercent: data.probabilityPercent,
        lostReason: data.lostReason as Prisma.OpportunityUpdateInput["lostReason"],
        lostReasonDetail: data.lostReasonDetail ?? null,
        ...(data.competitorName !== undefined ? { competitorName: data.competitorName ?? null } : {}),
        wonAt: null,
        lostAt: now,
        closedAt: now,
        updatedById: actorId,
      },
    });
    return result.count === 1 ? this.findById(organizationId, id) : null;
  }

  async reopen(organizationId: string, id: string, actorId: string, stage: string, probabilityPercent: number) {
    const result = await this.db.opportunity.updateMany({
      where: {
        id,
        organizationId,
        deletedAt: null,
        stage: { in: ["WON", "LOST"] },
      },
      data: {
        stage: stage as Prisma.OpportunityUpdateInput["stage"],
        probabilityPercent,
        wonAt: null,
        lostAt: null,
        closedAt: null,
        lostReason: null,
        lostReasonDetail: null,
        reopenedAt: new Date(),
        updatedById: actorId,
      },
    });
    return result.count === 1 ? this.findById(organizationId, id) : null;
  }

  async syncLeadWon(organizationId: string, leadId: string, actorId: string, won: boolean) {
    if (won) {
      await this.db.lead.updateMany({
        where: { id: leadId, organizationId, deletedAt: null },
        data: { status: "WON", wonAt: new Date(), updatedById: actorId },
      });
      return;
    }
    await this.db.lead.updateMany({
      where: { id: leadId, organizationId, deletedAt: null, status: "WON" },
      data: { status: "CONVERTED", wonAt: null, updatedById: actorId },
    });
  }

  async linkExistingCustomer(organizationId: string, id: string, customerId: string, actorId: string) {
    const result = await this.db.opportunity.updateMany({
      where: { id, organizationId, deletedAt: null, customerId: null },
      data: { customerId, updatedById: actorId },
    });
    return result.count === 1 ? this.findById(organizationId, id) : null;
  }

  /**
   * Links a newly created customer to the opportunity.
   * Customer insert, customer-number allocation, and the link commit or roll back together.
   * Prospect snapshot columns are left unchanged.
   */
  async convertWithNewCustomer<T extends { id: string }>(
    organizationId: string,
    id: string,
    actorId: string,
    createCustomer: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.transaction(async (tx) => {
        const customer = await createCustomer(tx);
        const updated = await tx.opportunity.updateMany({
          where: { id, organizationId, deletedAt: null, customerId: null },
          data: { customerId: customer.id, updatedById: actorId },
        });
        if (updated.count !== 1) {
          throw new ConflictError("Opportunity was not found, already deleted, or already linked to a customer");
        }
        return customer;
      });
    } catch (error) {
      if (error instanceof ConflictError) {
        throw error;
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictError(
          "A customer with this email already exists; convert using mode LINK to attach that customer instead",
        );
      }
      throw error;
    }
  }

  async listProductInterests(organizationId: string, opportunityId: string) {
    return this.db.opportunityProductInterest.findMany({
      where: { organizationId, opportunityId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: interestSelect,
    });
  }

  async findProductInterest(organizationId: string, opportunityId: string, interestId: string) {
    return this.db.opportunityProductInterest.findFirst({
      where: { id: interestId, organizationId, opportunityId },
      select: interestSelect,
    });
  }

  async createProductInterest(
    organizationId: string,
    opportunityId: string,
    actorId: string,
    product: { id: string; code: string; name: string },
    input: CreateProductInterestInput,
  ) {
    try {
      return await this.db.opportunityProductInterest.create({
        data: {
          organizationId,
          opportunityId,
          productId: product.id,
          productCode: product.code,
          productName: product.name,
          quantity: input.quantity ?? "1",
          estimatedUnitAmount: input.estimatedUnitAmount ?? null,
          notes: input.notes ?? null,
          sortOrder: input.sortOrder ?? 0,
          createdById: actorId,
        },
        select: interestSelect,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictError("This product is already a product interest on this opportunity");
      }
      throw error;
    }
  }

  async updateProductInterest(
    organizationId: string,
    opportunityId: string,
    interestId: string,
    input: UpdateProductInterestInput,
  ) {
    const existing = await this.findProductInterest(organizationId, opportunityId, interestId);
    if (!existing) {
      return null;
    }
    return this.db.opportunityProductInterest.update({
      where: { id: interestId },
      data: {
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        ...(input.estimatedUnitAmount !== undefined ? { estimatedUnitAmount: input.estimatedUnitAmount } : {}),
        ...(input.notes !== undefined ? { notes: input.notes ?? null } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
      select: interestSelect,
    });
  }

  async deleteProductInterest(organizationId: string, opportunityId: string, interestId: string) {
    const existing = await this.findProductInterest(organizationId, opportunityId, interestId);
    if (!existing) {
      return null;
    }
    await this.db.opportunityProductInterest.delete({ where: { id: interestId } });
    return existing;
  }
}

export interface OpportunityCreateData {
  title: string;
  description?: string;
  stage?: string;
  customerId?: string;
  contactId?: string;
  resellerId?: string;
  leadId?: string;
  tenderId?: string;
  ownerUserId: string;
  leadSource?: string;
  estimatedValue: string;
  currencyCode: string;
  exchangeRateToBase: string;
  estimatedValueBase: string;
  baseCurrencyCode: string;
  probabilityPercent: number;
  wonAt?: Date;
  closedAt?: Date;
  expectedCloseDate?: string;
  nextAction?: string;
  nextActionDueAt?: string;
  competitorName?: string;
  prospectDisplayName?: string;
  prospectLegalName?: string;
  prospectEmail?: string;
  prospectPhone?: string;
  prospectCountryCode?: string;
  notes?: string;
}

export interface OpportunityUpdateData {
  title?: string;
  description?: string | null;
  contactId?: string | null;
  resellerId?: string | null;
  ownerUserId?: string;
  leadSource?: string | null;
  estimatedValue?: string;
  currencyCode?: string;
  exchangeRateToBase?: string;
  estimatedValueBase?: string;
  baseCurrencyCode?: string;
  probabilityPercent?: number;
  expectedCloseDate?: string | null;
  nextAction?: string | null;
  nextActionDueAt?: string | null;
  competitorName?: string | null;
  notes?: string | null;
  prospectDisplayName?: string | null;
  prospectLegalName?: string | null;
  prospectEmail?: string | null;
  prospectPhone?: string | null;
  prospectCountryCode?: string | null;
}

export interface WonProjectData {
  name: string;
  description: string | null;
  customerId: string;
  contactId: string | null;
  leadId: string | null;
  ownerUserId: string;
  currencyCode: string;
  notes: string | null;
  opportunityNumber: string;
}

function buildWonProjectNotes(input: WonProjectData): string {
  const autoNote = `Auto-created from won opportunity ${input.opportunityNumber}.`;
  return input.notes ? `${input.notes}\n\n${autoNote}`.slice(0, 4000) : autoNote;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function utcDateOnly(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
