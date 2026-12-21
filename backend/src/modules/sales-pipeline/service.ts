import { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import type { RequestMeta } from "../auth/types";
import type { AuditLogsService } from "../audit-logs/service";
import { daysBetween, isoDate, parseAnchor, resolvePipelinePeriod, todayIsoDate } from "./period";
import type { SalesPipelineRepository } from "./repository";
import { amountToBase, buildSalesPipelineSummary } from "./summary";
import {
  PIPELINE_PERIOD_TYPES,
  type PipelineDashboard,
  type PipelineItem,
  type PipelineOwnerOption,
  type PipelineTargetInput,
} from "./types";
import type { SalesPipelineQuery, SalesTargetInput } from "./validation";

const SALES_PIPELINE_MODULE = "sales-pipeline";
const RENEWAL_ACTIVE_CONFIDENCE = 90;
const RENEWAL_DRAFT_CONFIDENCE = 50;

function ownerLabel(owner: PipelineOwnerOption | undefined): string {
  if (!owner) {
    return "Unassigned";
  }
  const name = `${owner.firstName} ${owner.lastName}`.trim();
  return name || owner.email;
}

function amountBase(value: string): string {
  return new Prisma.Decimal(value).toFixed(4);
}

function weighted(valueBase: string, probabilityPercent: number): string {
  return new Prisma.Decimal(valueBase).mul(probabilityPercent).div(100).toFixed(4);
}

function toDateOnly(value: Date): string {
  return isoDate(value);
}

export class SalesPipelineService {
  constructor(
    private readonly repository: SalesPipelineRepository,
    private readonly audit: AuditLogsService,
  ) {}

  async dashboard(
    organizationId: string,
    actorId: string,
    query: SalesPipelineQuery,
    permissions: string[],
  ): Promise<PipelineDashboard> {
    const canManage = permissions.includes("sales-pipeline:manage");
    const ownerUserId = canManage ? query.ownerUserId : actorId;
    const period = resolvePipelinePeriod(query.period, query.anchor);
    const from = parseAnchor(period.from);
    const to = parseAnchor(period.to);

    const [organization, owners, rates, renewals, opportunities, invoices, payments, targets] =
      await Promise.all([
        this.repository.findOrganizationBaseCurrency(organizationId),
        this.repository.listOwners(organizationId),
        this.repository.listLatestExchangeRates(organizationId),
        this.repository.listRenewals(organizationId, from, to, ownerUserId),
        this.repository.listOpportunities(organizationId, from, to, ownerUserId),
        this.repository.listInvoiceActuals(organizationId, from, to, ownerUserId),
        this.repository.listPaymentActuals(organizationId, from, to, ownerUserId),
        this.repository.listTargets(organizationId, period.periodType, period.year, period.number, ownerUserId),
      ]);

    if (!organization) {
      throw new NotFoundError("Organization not found");
    }

    const ownerById = new Map(owners.map((owner) => [owner.id, owner]));
    const customerIds = Array.from(
      new Set(
        [
          ...renewals.map((renewal) => renewal.customerId),
          ...opportunities.map((opportunity) => opportunity.customerId),
        ].filter((id): id is string => Boolean(id)),
      ),
    );
    const productIds = Array.from(
      new Set(renewals.map((renewal) => renewal.productId).filter((id): id is string => Boolean(id))),
    );
    const [customers, products, opportunityProducts] = await Promise.all([
      this.repository.findCustomerNames(organizationId, customerIds),
      this.repository.findProductNames(organizationId, productIds),
      this.repository.findOpportunityProducts(
        organizationId,
        opportunities.map((opportunity) => opportunity.id),
      ),
    ]);
    const customerById = new Map(customers.map((customer) => [customer.id, customer.displayName]));
    const productById = new Map(products.map((product) => [product.id, product.name]));
    const opportunityProductById = new Map(
      opportunityProducts.map((product) => [product.opportunityId, product]),
    );

    const today = todayIsoDate();
    const items: PipelineItem[] = [];

    for (const renewal of renewals) {
      const owner = ownerById.get(renewal.ownerUserId);
      const expectedDate = toDateOnly(renewal.expiryDate);
      const daysUntil = daysBetween(today, expectedDate);
      const probabilityPercent =
        renewal.status === "ACTIVE" ? RENEWAL_ACTIVE_CONFIDENCE : RENEWAL_DRAFT_CONFIDENCE;
      const conversion = amountToBase({
        amount: renewal.totalValue.toString(),
        currencyCode: renewal.currencyCode,
        baseCurrencyCode: organization.baseCurrencyCode,
        rates,
      });
      items.push({
        id: renewal.id,
        source: "RENEWAL",
        reference: renewal.renewalNumber,
        title: renewal.title,
        customerId: renewal.customerId,
        customerName: customerById.get(renewal.customerId) ?? "Customer",
        productId: renewal.productId,
        productName: renewal.productId ? productById.get(renewal.productId) ?? null : null,
        ownerUserId: renewal.ownerUserId,
        ownerName: ownerLabel(owner),
        ownerEmail: owner?.email ?? "",
        status: renewal.status,
        type: renewal.type,
        billingCycle: renewal.billingCycle,
        currencyCode: renewal.currencyCode,
        value: renewal.totalValue.toFixed(4),
        valueBase: conversion.valueBase,
        probabilityPercent,
        weightedValueBase: weighted(conversion.valueBase, probabilityPercent),
        expectedDate,
        daysUntil,
        noticeDays: renewal.noticeDays,
        autoRenew: renewal.autoRenew,
        nextAction: null,
        nextActionDueAt: null,
        invoiceId: renewal.invoiceId,
        projectId: renewal.projectId,
        reminderDue: daysUntil <= renewal.noticeDays,
        conversionMissing: conversion.conversionMissing,
      });
    }

    for (const opportunity of opportunities) {
      if (!opportunity.expectedCloseDate) {
        continue;
      }
      const owner = ownerById.get(opportunity.ownerUserId);
      const expectedDate = toDateOnly(opportunity.expectedCloseDate);
      const daysUntil = daysBetween(today, expectedDate);
      const converted = opportunity.estimatedValueBase
        ? { valueBase: amountBase(opportunity.estimatedValueBase.toString()), conversionMissing: false }
        : amountToBase({
            amount: opportunity.estimatedValue.toString(),
            currencyCode: opportunity.currencyCode,
            baseCurrencyCode: organization.baseCurrencyCode,
            rates,
          });
      const product = opportunityProductById.get(opportunity.id);
      items.push({
        id: opportunity.id,
        source: "OPPORTUNITY",
        reference: opportunity.opportunityNumber,
        title: opportunity.title,
        customerId: opportunity.customerId,
        customerName:
          (opportunity.customerId ? customerById.get(opportunity.customerId) : null) ??
          opportunity.prospectDisplayName ??
          "Prospect",
        productId: product?.productId ?? null,
        productName: product?.productName ?? null,
        ownerUserId: opportunity.ownerUserId,
        ownerName: ownerLabel(owner),
        ownerEmail: owner?.email ?? "",
        status: opportunity.stage,
        type: null,
        billingCycle: null,
        currencyCode: opportunity.currencyCode,
        value: opportunity.estimatedValue.toFixed(4),
        valueBase: converted.valueBase,
        probabilityPercent: opportunity.probabilityPercent,
        weightedValueBase: weighted(converted.valueBase, opportunity.probabilityPercent),
        expectedDate,
        daysUntil,
        noticeDays: null,
        autoRenew: null,
        nextAction: opportunity.nextAction,
        nextActionDueAt: opportunity.nextActionDueAt ? opportunity.nextActionDueAt.toISOString() : null,
        invoiceId: null,
        projectId: null,
        reminderDue: false,
        conversionMissing: converted.conversionMissing,
      });
    }

    const search = query.q?.toLowerCase();
    const filteredItems = items
      .filter((item) => query.source === "ALL" || item.source === query.source)
      .filter((item) => !query.customerId || item.customerId === query.customerId)
      .filter((item) => {
        if (!search) {
          return true;
        }
        return [item.reference, item.title, item.customerName, item.productName, item.ownerName]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.toLowerCase().includes(search));
      })
      .sort((a, b) => a.expectedDate.localeCompare(b.expectedDate) || a.title.localeCompare(b.title));

    const actualMap = new Map<string, { ownerUserId: string; month: string; invoiced: Prisma.Decimal; paid: Prisma.Decimal }>();
    const addActual = (
      owner: string,
      month: string,
      invoiced: Prisma.Decimal,
      paid: Prisma.Decimal,
    ) => {
      const key = `${owner}:${month}`;
      const current = actualMap.get(key) ?? {
        ownerUserId: owner,
        month,
        invoiced: new Prisma.Decimal(0),
        paid: new Prisma.Decimal(0),
      };
      current.invoiced = current.invoiced.add(invoiced);
      current.paid = current.paid.add(paid);
      actualMap.set(key, current);
    };

    for (const invoice of invoices) {
      addActual(
        invoice.ownerUserId,
        toDateOnly(invoice.issueDate).slice(0, 7),
        invoice.totalBase ?? invoice.total,
        new Prisma.Decimal(0),
      );
    }
    for (const payment of payments) {
      const paidBase = payment.invoice.exchangeRateToBase
        ? payment.amount.mul(payment.invoice.exchangeRateToBase)
        : payment.amount;
      addActual(
        payment.invoice.ownerUserId,
        toDateOnly(payment.receivedDate).slice(0, 7),
        new Prisma.Decimal(0),
        paidBase,
      );
    }

    const targetInputs: PipelineTargetInput[] = targets.map((target) => ({
      ownerUserId: target.ownerUserId,
      targetAmount: target.targetAmount.toString(),
    }));
    const actualInputs = Array.from(actualMap.values()).map((actual) => ({
      ownerUserId: actual.ownerUserId,
      month: actual.month,
      invoicedBase: actual.invoiced.toFixed(4),
      paidBase: actual.paid.toFixed(4),
    }));

    const summary = buildSalesPipelineSummary({
      period,
      baseCurrencyCode: organization.baseCurrencyCode,
      items: filteredItems,
      targets: targetInputs,
      actuals: actualInputs,
      owners,
    });
    summary.items = summary.items.slice(0, query.itemLimit);

    return {
      summary,
      targets: targets.map((target) => ({
        id: target.id,
        ownerUserId: target.ownerUserId,
        periodType: target.periodType,
        periodYear: target.periodYear,
        periodNumber: target.periodNumber,
        targetAmount: target.targetAmount.toString(),
        currencyCode: target.currencyCode,
        updatedAt: target.updatedAt.toISOString(),
      })),
    };
  }

  async formOptions(organizationId: string) {
    const owners = await this.repository.listOwners(organizationId);
    return {
      owners,
      periodTypes: PIPELINE_PERIOD_TYPES,
    };
  }

  async upsertTarget(
    organizationId: string,
    actorId: string,
    input: SalesTargetInput,
    permissions: string[],
    meta: RequestMeta,
  ) {
    if (!permissions.includes("sales-pipeline:manage")) {
      throw new ForbiddenError();
    }
    const owner = await this.repository.findActiveOwner(organizationId, input.ownerUserId);
    if (!owner) {
      throw new ValidationFailedError({
        ownerUserId: ["Choose an active user in this organization"],
      });
    }
    const organization = await this.repository.findOrganizationBaseCurrency(organizationId);
    if (!organization) {
      throw new NotFoundError("Organization not found");
    }

    const target = await this.repository.upsertTarget(organizationId, actorId, {
      ...input,
      currencyCode: organization.baseCurrencyCode,
    });

    await this.audit.record({
      organizationId,
      userId: actorId,
      action: "sales-pipeline.target_updated",
      module: SALES_PIPELINE_MODULE,
      entityType: "sales_target",
      entityId: target.id,
      newValues: {
        ownerUserId: target.ownerUserId,
        periodType: target.periodType,
        periodYear: target.periodYear,
        periodNumber: target.periodNumber,
        targetAmount: target.targetAmount.toString(),
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      id: target.id,
      ownerUserId: target.ownerUserId,
      periodType: target.periodType,
      periodYear: target.periodYear,
      periodNumber: target.periodNumber,
      targetAmount: target.targetAmount.toString(),
      currencyCode: target.currencyCode,
      updatedAt: target.updatedAt.toISOString(),
    };
  }

  async deleteTarget(
    organizationId: string,
    actorId: string,
    id: string,
    permissions: string[],
    meta: RequestMeta,
  ) {
    if (!permissions.includes("sales-pipeline:manage")) {
      throw new ForbiddenError();
    }
    const result = await this.repository.deleteTarget(organizationId, id);
    if (result.count === 0) {
      throw new NotFoundError("Sales target not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      action: "sales-pipeline.target_deleted",
      module: SALES_PIPELINE_MODULE,
      entityType: "sales_target",
      entityId: id,
      newValues: { id },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { id };
  }
}
