import { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { computeCurrencySnapshot } from "../opportunities/currency-snapshot";
import type { AuditWriter } from "../audit-logs/types";
import type { RequestMeta } from "../auth/types";
import { computeDocumentMoney, computeLineMoney, today } from "../../common/sales/totals";
import type {
  VendorQuoteLineRow,
  VendorQuoteLineWriteData,
  VendorQuoteRepository,
} from "./repository";
import {
  assertVendorQuoteTransition,
  VENDOR_QUOTE_MODULE,
  VENDOR_QUOTE_STATUSES,
  VENDOR_QUOTE_STATUS_LABELS,
  VENDOR_QUOTE_STATUS_TRANSITIONS,
  type VendorQuoteStatusValue,
} from "./types";
import type {
  ChangeVendorQuoteStatusInput,
  ConvertVendorQuoteInput,
  CreateVendorQuoteInput,
  UpdateVendorQuoteInput,
  VendorQuoteLineInput,
  VendorQuoteListQuery,
} from "./validation";

function decimalString(value: { toString(): string } | null | undefined): string {
  return value === null || value === undefined ? "0" : value.toString();
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function resolveNullable<T>(incoming: T | null | undefined, current: T | null): T | null {
  return incoming === undefined ? current : incoming;
}

function isoDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function canSeeDeleted(permissions: string[]): boolean {
  return permissions.includes("vendor-quotes:delete");
}

function statusOptions() {
  return VENDOR_QUOTE_STATUSES.map((status) => ({
    value: status,
    label: VENDOR_QUOTE_STATUS_LABELS[status],
  }));
}

function transitionOptions() {
  return Object.fromEntries(
    VENDOR_QUOTE_STATUSES.map((status) => [status, VENDOR_QUOTE_STATUS_TRANSITIONS[status]]),
  ) as Record<VendorQuoteStatusValue, readonly VendorQuoteStatusValue[]>;
}

export class VendorQuoteService {
  constructor(
    private readonly repository: VendorQuoteRepository,
    private readonly audit: AuditWriter,
  ) {}

  async listVendorQuotes(organizationId: string, query: VendorQuoteListQuery, permissions: string[] = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listVendorQuotes(organizationId, query);
  }

  async formOptions(organizationId: string) {
    const options = await this.repository.formOptions(organizationId);
    return {
      ...options,
      statuses: statusOptions(),
      transitions: transitionOptions(),
    };
  }

  async getVendorQuote(organizationId: string, id: string) {
    const quote = await this.repository.findVendorQuote(organizationId, id);
    if (!quote) {
      throw new NotFoundError("Vendor quote not found");
    }
    return quote;
  }

  async createVendorQuote(
    organizationId: string,
    actorId: string,
    input: CreateVendorQuoteInput,
    meta: RequestMeta,
  ) {
    const quoteDate = input.quoteDate ?? today();
    if (input.validUntil && input.validUntil <= quoteDate) {
      throw new ValidationFailedError({ validUntil: ["The validity date must be after the quote date"] });
    }

    const vendor = await this.requireVendor(organizationId, input.vendorId);
    const currencyCode = input.currencyCode ?? vendor.currencyCode ?? (await this.baseCurrency(organizationId));
    await this.requireCurrency(currencyCode);
    const ownerUserId = input.ownerUserId ?? actorId;
    await this.requireOwner(organizationId, ownerUserId);
    if (input.paymentTermId) {
      await this.requirePaymentTerm(organizationId, input.paymentTermId);
    }

    const lines = await this.buildLines(organizationId, input.lines);
    const money = computeDocumentMoney(lines);
    const snapshot = await this.computeSnapshot(organizationId, money.total, currencyCode, quoteDate);
    const quoteNumber = await this.repository.nextQuoteNumber(organizationId);

    const quote = await this.repository.createVendorQuote({
      organizationId,
      actorId,
      quoteNumber,
      vendorId: vendor.id,
      ownerUserId,
      quoteDate,
      validUntil: input.validUntil ?? null,
      vendorReference: input.vendorReference ?? null,
      currencyCode,
      exchangeRateToBase: snapshot.exchangeRateToBase,
      baseCurrencyCode: snapshot.baseCurrencyCode,
      paymentTermId: input.paymentTermId ?? null,
      subtotal: money.subtotal,
      discountTotal: money.discountTotal,
      taxTotal: money.taxTotal,
      total: money.total,
      totalBase: snapshot.estimatedValueBase,
      notes: input.notes ?? null,
      terms: input.terms ?? null,
      lines,
    });
    if (!quote) {
      throw new NotFoundError("Vendor quote not found");
    }

    await this.record(organizationId, actorId, "vendor-quotes.created", quote.id, meta, {
      vendorQuoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      vendorId: quote.vendorId,
      status: quote.status,
      total: quote.total.toString(),
    });
    return quote;
  }

  async updateVendorQuote(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateVendorQuoteInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getVendorQuote(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft vendor quote can be edited"] });
    }

    const vendor = await this.requireVendor(organizationId, input.vendorId ?? existing.vendorId);
    const currencyCode = input.currencyCode ?? existing.currencyCode;
    await this.requireCurrency(currencyCode);
    const ownerUserId = input.ownerUserId ?? existing.ownerUserId;
    await this.requireOwner(organizationId, ownerUserId);

    const quoteDate = input.quoteDate ?? isoDate(existing.quoteDate) ?? today();
    const validUntil = resolveNullable(input.validUntil, isoDate(existing.validUntil));
    if (validUntil && validUntil <= quoteDate) {
      throw new ValidationFailedError({ validUntil: ["The validity date must be after the quote date"] });
    }

    const paymentTermId = resolveNullable(input.paymentTermId, existing.paymentTermId);
    if (paymentTermId) {
      await this.requirePaymentTerm(organizationId, paymentTermId);
    }

    const lines = await this.buildLines(
      organizationId,
      input.lines ?? existing.lines.map((line) => this.lineToInput(line)),
    );
    const money = computeDocumentMoney(lines);
    const snapshot = await this.computeSnapshot(organizationId, money.total, currencyCode, quoteDate);

    const updated = await this.repository.updateVendorQuote(organizationId, id, actorId, {
      organizationId,
      actorId,
      quoteNumber: existing.quoteNumber,
      vendorId: vendor.id,
      sourceVendorQuoteId: existing.sourceVendorQuoteId,
      ownerUserId,
      quoteDate,
      validUntil,
      vendorReference: resolveNullable(input.vendorReference, existing.vendorReference),
      currencyCode,
      exchangeRateToBase: snapshot.exchangeRateToBase,
      baseCurrencyCode: snapshot.baseCurrencyCode,
      paymentTermId,
      subtotal: money.subtotal,
      discountTotal: money.discountTotal,
      taxTotal: money.taxTotal,
      total: money.total,
      totalBase: snapshot.estimatedValueBase,
      notes: resolveNullable(input.notes, existing.notes),
      terms: resolveNullable(input.terms, existing.terms),
      lines,
    });
    if (!updated) {
      throw new NotFoundError("Vendor quote not found");
    }

    await this.record(organizationId, actorId, "vendor-quotes.updated", id, meta, {
      vendorQuoteId: id,
      fields: Object.keys(input),
    });
    return updated;
  }

  async changeVendorQuoteStatus(
    organizationId: string,
    actorId: string,
    id: string,
    input: ChangeVendorQuoteStatusInput,
    meta: RequestMeta,
    permissions?: string[],
  ) {
    if (
      permissions &&
      !permissions.some(
        (permission) => permission === "vendor-quotes:approve" || permission === "vendor-quotes:update",
      )
    ) {
      throw new ForbiddenError();
    }

    const existing = await this.getVendorQuote(organizationId, id);
    assertVendorQuoteTransition(existing.status, input.status);
    const changed = await this.repository.changeStatus(
      organizationId,
      id,
      actorId,
      input.status,
      input.reason,
    );
    if (!changed) {
      throw new NotFoundError("Vendor quote not found");
    }

    await this.record(
      organizationId,
      actorId,
      "vendor-quotes.status.changed",
      id,
      meta,
      {
        vendorQuoteId: id,
        quoteNumber: existing.quoteNumber,
        status: input.status,
        ...(input.reason ? { reason: input.reason } : {}),
      },
      { status: existing.status },
    );
    return this.getVendorQuote(organizationId, id);
  }

  async duplicateVendorQuote(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const source = await this.getVendorQuote(organizationId, id);
    const quoteNumber = await this.repository.nextQuoteNumber(organizationId);
    const duplicated = await this.repository.duplicate(organizationId, source.id, actorId, quoteNumber);
    if (!duplicated) {
      throw new NotFoundError("Vendor quote not found");
    }

    await this.record(organizationId, actorId, "vendor-quotes.duplicated", duplicated.id, meta, {
      vendorQuoteId: duplicated.id,
      quoteNumber: duplicated.quoteNumber,
      sourceVendorQuoteId: source.id,
      status: duplicated.status,
      total: duplicated.total.toString(),
    });
    return duplicated;
  }

  async deleteVendorQuote(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getVendorQuote(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft vendor quote can be deleted"] });
    }
    const deleted = await this.repository.softDeleteVendorQuote(organizationId, id, actorId);
    if (!deleted) {
      throw new NotFoundError("Vendor quote not found");
    }

    await this.record(organizationId, actorId, "vendor-quotes.deleted", id, meta, {
      vendorQuoteId: id,
      quoteNumber: existing.quoteNumber,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreVendorQuote(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restoreVendorQuote(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted vendor quote not found");
    }

    await this.record(organizationId, actorId, "vendor-quotes.restored", id, meta, {
      vendorQuoteId: id,
    });
    return this.getVendorQuote(organizationId, id);
  }

  async convertVendorQuote(
    organizationId: string,
    actorId: string,
    id: string,
    input: ConvertVendorQuoteInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getVendorQuote(organizationId, id);
    assertVendorQuoteTransition(existing.status, "CONVERTED");
    if (existing.convertedPurchaseOrderId) {
      throw new ValidationFailedError({ status: ["This vendor quote has already been converted"] });
    }

    const conversion: NonNullable<ConvertVendorQuoteInput> = input ?? {
      vendorReference: undefined,
      notes: undefined,
      terms: undefined,
    };
    const orderDate = conversion.orderDate ?? today();
    if (conversion.expectedDeliveryDate && conversion.expectedDeliveryDate < orderDate) {
      throw new ValidationFailedError({
        expectedDeliveryDate: ["The expected delivery date cannot be before the order date"],
      });
    }
    const ownerUserId = conversion.ownerUserId ?? existing.ownerUserId;
    await this.requireOwner(organizationId, ownerUserId);

    const purchaseOrderNumber = await this.repository.allocatePurchaseOrderNumber(organizationId);
    const converted = await this.repository.convertToPurchaseOrder(
      organizationId,
      id,
      actorId,
      {
        ownerUserId,
        orderDate,
        expectedDeliveryDate: conversion.expectedDeliveryDate ?? null,
        vendorReference: conversion.vendorReference ?? null,
        notes: conversion.notes ?? null,
        terms: conversion.terms ?? null,
      },
      purchaseOrderNumber,
    );
    if (!converted) {
      throw new ValidationFailedError({ status: ["This vendor quote cannot be converted"] });
    }

    await this.record(organizationId, actorId, "vendor-quotes.converted", id, meta, {
      vendorQuoteId: id,
      quoteNumber: existing.quoteNumber,
      purchaseOrderId: converted.id,
      purchaseOrderNumber: converted.purchaseOrderNumber,
      status: "CONVERTED",
    });
    return {
      ...converted,
      vendorQuote: await this.getVendorQuote(organizationId, id),
      purchaseOrder: converted,
    };
  }

  private async buildLines(
    organizationId: string,
    input: VendorQuoteLineInput[],
  ): Promise<VendorQuoteLineWriteData[]> {
    const productIds = unique(input.flatMap((line) => (line.productId ? [line.productId] : [])));
    const products = await this.repository.findProductsByIds(organizationId, productIds);
    const productMap = new Map(products.map((product) => [product.id, product]));

    const taxIds = unique(
      input.flatMap((line) => [
        ...(line.taxCodeId ? [line.taxCodeId] : []),
        ...(line.productId ? [productMap.get(line.productId)?.taxCodeId].filter(isString) : []),
      ]),
    );
    const taxCodes = await this.repository.findTaxCodesByIds(organizationId, taxIds);
    const taxMap = new Map(taxCodes.map((taxCode) => [taxCode.id, taxCode]));

    return input.map((line, index) => {
      const product = line.productId ? productMap.get(line.productId) : undefined;
      if (line.productId && !product) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: choose a valid product`] });
      }
      const productName = line.productName ?? product?.name;
      if (!productName) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: enter a product name`] });
      }

      const taxCodeId = line.taxCodeId ?? product?.taxCodeId ?? null;
      const taxCode = taxCodeId ? taxMap.get(taxCodeId) : undefined;
      if (taxCodeId && !taxCode) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: choose a valid tax code`] });
      }
      const taxRate = line.taxRate ?? taxCode?.rate.toFixed(4) ?? "0";

      const money = computeLineMoney({
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountPercent: line.discountPercent,
        taxRate,
      });

      return {
        productId: product?.id ?? line.productId ?? null,
        productCode: line.productCode ?? product?.code ?? null,
        productName,
        description: line.description ?? null,
        unitOfMeasure: line.unitOfMeasure ?? product?.unitOfMeasure.code ?? null,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountPercent: line.discountPercent ?? "0",
        taxCodeId,
        taxCode: taxCode?.code ?? null,
        taxRate,
        lineSubtotal: money.lineSubtotal,
        lineDiscount: money.lineDiscount,
        lineTax: money.lineTax,
        lineTotal: money.lineTotal,
        isService: line.isService ?? product?.productType === "SERVICE",
        expenseAccount: line.expenseAccount ?? null,
        sortOrder: index,
      };
    });
  }

  private lineToInput(line: VendorQuoteLineRow): VendorQuoteLineInput {
    return {
      productId: line.productId ?? undefined,
      productCode: line.productCode ?? undefined,
      productName: line.productName,
      description: line.description ?? undefined,
      unitOfMeasure: line.unitOfMeasure ?? undefined,
      quantity: decimalString(line.quantity),
      unitPrice: decimalString(line.unitPrice),
      discountPercent: decimalString(line.discountPercent),
      taxCodeId: line.taxCodeId ?? undefined,
      taxRate: decimalString(line.taxRate),
      expenseAccount: line.expenseAccount ?? undefined,
      isService: line.isService,
    };
  }

  private async computeSnapshot(organizationId: string, total: string, currencyCode: string, asOf: string) {
    const organization = await this.repository.findOrganization(organizationId);
    if (!organization) {
      throw new NotFoundError("Organization not found");
    }
    return computeCurrencySnapshot(total, currencyCode, organization.baseCurrencyCode, (base, quote) =>
      this.repository.findExchangeRateValue(organizationId, base, quote, dateOnly(asOf)),
    );
  }

  private async baseCurrency(organizationId: string) {
    const organization = await this.repository.findOrganization(organizationId);
    if (!organization) {
      throw new NotFoundError("Organization not found");
    }
    return organization.baseCurrencyCode;
  }

  private async requireVendor(organizationId: string, vendorId: string) {
    const vendor = await this.repository.findVendor(organizationId, vendorId);
    if (!vendor || vendor.status !== "ACTIVE") {
      throw new ValidationFailedError({ vendorId: ["Choose an active vendor"] });
    }
    return vendor;
  }

  private async requireCurrency(code: string) {
    if (!(await this.repository.currencyIsActive(code))) {
      throw new ValidationFailedError({ currencyCode: ["Choose an active currency"] });
    }
  }

  private async requirePaymentTerm(organizationId: string, paymentTermId: string) {
    const term = await this.repository.findPaymentTerm(organizationId, paymentTermId);
    if (!term) {
      throw new ValidationFailedError({ paymentTermId: ["Choose an active payment term"] });
    }
  }

  private async requireOwner(organizationId: string, ownerUserId: string) {
    if (!(await this.repository.findActiveOrgUser(organizationId, ownerUserId))) {
      throw new ValidationFailedError({ ownerUserId: ["Choose an active user in this organization"] });
    }
  }

  private record(
    organizationId: string,
    actorId: string,
    action: string,
    entityId: string,
    meta: RequestMeta,
    newValues: Prisma.InputJsonValue,
    oldValues?: Prisma.InputJsonValue,
  ) {
    return this.audit.record({
      organizationId,
      userId: actorId,
      action,
      module: VENDOR_QUOTE_MODULE,
      entityType: "vendor-quote",
      entityId,
      oldValues,
      newValues,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}

function isString(value: string | null | undefined): value is string {
  return typeof value === "string";
}
