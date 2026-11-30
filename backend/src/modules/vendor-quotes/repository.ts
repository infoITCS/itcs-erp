import { Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { allocateDocumentNumber } from "../../common/numbering/allocate";
import { createdAtRange } from "../../common/pagination/list-query";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";
import type { VendorQuoteStatusValue } from "./types";
import type { VendorQuoteListQuery } from "./validation";

const lineSelect = {
  id: true,
  productId: true,
  productCode: true,
  productName: true,
  description: true,
  unitOfMeasure: true,
  quantity: true,
  unitPrice: true,
  discountPercent: true,
  taxCodeId: true,
  taxCode: true,
  taxRate: true,
  lineSubtotal: true,
  lineDiscount: true,
  lineTax: true,
  lineTotal: true,
  isService: true,
  expenseAccount: true,
  sortOrder: true,
  product: { select: { id: true, code: true, name: true, productType: true } },
  taxCodeRef: { select: { id: true, code: true, rate: true } },
} satisfies Prisma.VendorQuoteLineSelect;

const quoteListSelect = {
  id: true,
  organizationId: true,
  quoteNumber: true,
  vendorId: true,
  sourceVendorQuoteId: true,
  convertedPurchaseOrderId: true,
  ownerUserId: true,
  status: true,
  quoteDate: true,
  validUntil: true,
  vendorReference: true,
  currencyCode: true,
  exchangeRateToBase: true,
  baseCurrencyCode: true,
  paymentTermId: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  totalBase: true,
  notes: true,
  terms: true,
  sentAt: true,
  acceptedAt: true,
  rejectedAt: true,
  cancelledAt: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  vendor: { select: { id: true, vendorNumber: true, displayName: true, status: true } },
  owner: { select: { id: true, firstName: true, lastName: true, email: true } },
  sourceQuote: { select: { id: true, quoteNumber: true, status: true, total: true } },
  convertedPurchaseOrder: { select: { id: true, purchaseOrderNumber: true, status: true } },
  paymentTerm: { select: { id: true, code: true, name: true, dueDays: true } },
  _count: { select: { lines: true, duplicates: true } },
} satisfies Prisma.VendorQuoteSelect;

const quoteDetailSelect = {
  ...quoteListSelect,
  createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  updatedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
  lines: { orderBy: { sortOrder: "asc" }, select: lineSelect },
} satisfies Prisma.VendorQuoteSelect;

export type VendorQuoteLineRow = Prisma.VendorQuoteLineGetPayload<{ select: typeof lineSelect }>;
export type VendorQuoteRow = Prisma.VendorQuoteGetPayload<{ select: typeof quoteDetailSelect }>;
export type VendorQuoteListRow = Prisma.VendorQuoteGetPayload<{ select: typeof quoteListSelect }>;

export interface VendorQuoteLineWriteData {
  productId: string | null;
  productCode: string | null;
  productName: string;
  description: string | null;
  unitOfMeasure: string | null;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxCodeId: string | null;
  taxCode: string | null;
  taxRate: string;
  lineSubtotal: string;
  lineDiscount: string;
  lineTax: string;
  lineTotal: string;
  isService: boolean;
  expenseAccount: string | null;
  sortOrder: number;
}

export interface VendorQuoteWriteData {
  organizationId: string;
  actorId: string;
  quoteNumber: string;
  vendorId: string;
  sourceVendorQuoteId?: string | null;
  ownerUserId: string;
  quoteDate: string;
  validUntil?: string | null;
  vendorReference?: string | null;
  currencyCode: string;
  exchangeRateToBase?: string | null;
  baseCurrencyCode?: string | null;
  paymentTermId?: string | null;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase?: string | null;
  notes?: string | null;
  terms?: string | null;
  lines: VendorQuoteLineWriteData[];
}

export interface VendorQuoteConversionData {
  ownerUserId?: string;
  orderDate?: string;
  expectedDeliveryDate?: string | null;
  vendorReference?: string | null;
  notes?: string | null;
  terms?: string | null;
}

export interface VendorQuoteConversionResult {
  id: string;
  purchaseOrderNumber: string;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isoDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export class VendorQuoteRepository extends BaseRepository {
  constructor(client: PrismaClient) {
    super(client);
  }

  async listVendorQuotes(organizationId: string, query: VendorQuoteListQuery) {
    const decoded = query.cursor ? decodeCursor(query.cursor) : null;
    const range = createdAtRange(query.from, query.to);
    const rows = (await this.db.vendorQuote.findMany({
      where: {
        organizationId,
        ...(query.includeDeleted ? {} : { deletedAt: null }),
        ...(query.status ? { status: query.status } : {}),
        ...(query.vendorId ? { vendorId: query.vendorId } : {}),
        ...(range ? { createdAt: range } : {}),
        ...(decoded || query.q
          ? {
              AND: [
                ...(decoded ? [cursorFilter(decoded, query.order)] : []),
                ...(query.q
                  ? [
                      {
                        OR: [
                          { quoteNumber: { contains: query.q, mode: "insensitive" as const } },
                          { vendorReference: { contains: query.q, mode: "insensitive" as const } },
                          { vendor: { displayName: { contains: query.q, mode: "insensitive" as const } } },
                        ],
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      take: query.limit + 1,
      select: quoteListSelect,
    })) as VendorQuoteListRow[];
    return toCursorPage(rows, query.limit);
  }

  async findVendorQuote(
    organizationId: string,
    id: string,
    includeDeleted = false,
    client: PrismaClient | Prisma.TransactionClient = this.db,
  ) {
    return (await client.vendorQuote.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: quoteDetailSelect,
    })) as VendorQuoteRow | null;
  }

  async formOptions(organizationId: string) {
    const [vendors, products, currencies, paymentTerms, taxCodes, owners, quotes] = await Promise.all([
      this.db.vendor.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { displayName: "asc" },
        take: 500,
        select: { id: true, vendorNumber: true, displayName: true, currencyCode: true, paymentTermId: true },
      }),
      this.db.product.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { name: "asc" },
        take: 500,
        select: {
          id: true,
          code: true,
          name: true,
          productType: true,
          taxCodeId: true,
          unitOfMeasure: { select: { code: true } },
          taxCode: { select: { id: true, code: true, rate: true } },
        },
      }),
      this.db.currency.findMany({
        where: { isActive: true },
        orderBy: { code: "asc" },
        select: { code: true, name: true, symbol: true },
      }),
      this.db.paymentTerm.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, code: true, name: true, dueDays: true },
      }),
      this.db.taxCode.findMany({
        where: { organizationId, isActive: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, rate: true },
      }),
      this.db.user.findMany({
        where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        select: { id: true, firstName: true, lastName: true, email: true },
      }),
      this.db.vendorQuote.findMany({
        where: { organizationId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: { id: true, quoteNumber: true, vendorId: true, status: true, total: true },
      }),
    ]);

    return {
      vendors,
      products: products.map((product) => ({
        id: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        taxCodeId: product.taxCodeId,
        unitOfMeasure: product.unitOfMeasure.code,
        taxCode: product.taxCode?.code ?? null,
        taxRate: product.taxCode?.rate.toFixed(4) ?? "0.0000",
      })),
      currencies,
      paymentTerms,
      taxCodes,
      owners,
      quotes,
    };
  }

  async nextQuoteNumber(organizationId: string) {
    return allocateDocumentNumber(this.db, organizationId, "VENDOR_QUOTE");
  }

  async allocatePurchaseOrderNumber(organizationId: string) {
    return allocateDocumentNumber(this.db, organizationId, "PURCHASE_ORDER");
  }

  async findVendor(organizationId: string, vendorId: string) {
    return this.db.vendor.findFirst({
      where: { id: vendorId, organizationId, deletedAt: null },
      select: {
        id: true,
        vendorNumber: true,
        displayName: true,
        status: true,
        currencyCode: true,
        paymentTermId: true,
      },
    });
  }

  async findProductsByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db.product.findMany({
      where: { id: { in: ids }, organizationId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        productType: true,
        taxCodeId: true,
        unitOfMeasure: { select: { code: true } },
        taxCode: { select: { id: true, code: true, rate: true } },
      },
    });
  }

  async findTaxCodesByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return this.db.taxCode.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, code: true, rate: true },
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

  async findExchangeRateValue(
    organizationId: string,
    baseCurrencyCode: string,
    quoteCurrencyCode: string,
    asOf: Date = new Date(),
  ): Promise<string | null> {
    const row = await this.db.exchangeRate.findFirst({
      where: {
        organizationId,
        baseCurrencyCode,
        quoteCurrencyCode,
        isActive: true,
        effectiveDate: { lte: asOf },
      },
      orderBy: { effectiveDate: "desc" },
      select: { rate: true },
    });
    return row ? row.rate.toString() : null;
  }

  async findPaymentTerm(organizationId: string, paymentTermId: string) {
    return this.db.paymentTerm.findFirst({
      where: { id: paymentTermId, organizationId, isActive: true },
      select: { id: true, code: true, name: true, dueDays: true },
    });
  }

  async findActiveOrgUser(organizationId: string, userId: string) {
    return this.db.user.findFirst({
      where: { id: userId, status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async createVendorQuote(data: VendorQuoteWriteData) {
    const created = await this.db.vendorQuote.create({
      data: {
        organizationId: data.organizationId,
        quoteNumber: data.quoteNumber,
        vendorId: data.vendorId,
        sourceVendorQuoteId: data.sourceVendorQuoteId ?? null,
        ownerUserId: data.ownerUserId,
        status: "DRAFT",
        quoteDate: dateOnly(data.quoteDate),
        validUntil: data.validUntil ? dateOnly(data.validUntil) : null,
        vendorReference: data.vendorReference ?? null,
        currencyCode: data.currencyCode,
        exchangeRateToBase: data.exchangeRateToBase ?? null,
        baseCurrencyCode: data.baseCurrencyCode ?? null,
        paymentTermId: data.paymentTermId ?? null,
        subtotal: data.subtotal,
        discountTotal: data.discountTotal,
        taxTotal: data.taxTotal,
        total: data.total,
        totalBase: data.totalBase ?? null,
        notes: data.notes ?? null,
        terms: data.terms ?? null,
        createdById: data.actorId,
        updatedById: data.actorId,
        lines: { create: data.lines.map((line) => ({ ...line, organizationId: data.organizationId })) },
      },
      select: { id: true },
    });
    return this.findVendorQuote(data.organizationId, created.id);
  }

  async updateVendorQuote(
    organizationId: string,
    id: string,
    actorId: string,
    data: VendorQuoteWriteData,
  ) {
    const updated = await this.transaction(async (tx) => {
      const existing = await tx.vendorQuote.findFirst({
        where: { id, organizationId, deletedAt: null, status: "DRAFT" },
        select: { id: true },
      });
      if (!existing) {
        return false;
      }
      await tx.vendorQuoteLine.deleteMany({ where: { vendorQuoteId: id, organizationId } });
      await tx.vendorQuote.update({
        where: { id },
        data: {
          vendorId: data.vendorId,
          sourceVendorQuoteId: data.sourceVendorQuoteId ?? null,
          ownerUserId: data.ownerUserId,
          quoteDate: dateOnly(data.quoteDate),
          validUntil: data.validUntil ? dateOnly(data.validUntil) : null,
          vendorReference: data.vendorReference ?? null,
          currencyCode: data.currencyCode,
          exchangeRateToBase: data.exchangeRateToBase ?? null,
          baseCurrencyCode: data.baseCurrencyCode ?? null,
          paymentTermId: data.paymentTermId ?? null,
          subtotal: data.subtotal,
          discountTotal: data.discountTotal,
          taxTotal: data.taxTotal,
          total: data.total,
          totalBase: data.totalBase ?? null,
          notes: data.notes ?? null,
          terms: data.terms ?? null,
          updatedById: actorId,
          lines: { create: data.lines.map((line) => ({ ...line, organizationId })) },
        },
      });
      return true;
    });
    return updated ? this.findVendorQuote(organizationId, id) : null;
  }

  async changeStatus(
    organizationId: string,
    id: string,
    actorId: string,
    status: VendorQuoteStatusValue,
    _reason?: string,
  ) {
    const now = new Date();
    const result = await this.db.vendorQuote.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        status,
        updatedById: actorId,
        ...(status === "SENT" ? { sentAt: now } : {}),
        ...(status === "ACCEPTED" ? { acceptedAt: now } : {}),
        ...(status === "REJECTED" ? { rejectedAt: now } : {}),
        ...(status === "CANCELLED" ? { cancelledAt: now } : {}),
      },
    });
    return result.count === 1;
  }

  async duplicate(organizationId: string, id: string, actorId: string, quoteNumber: string) {
    return this.transaction(async (tx) => {
      const source = await this.findVendorQuote(organizationId, id, false, tx);
      if (!source) {
        return null;
      }
      const created = await tx.vendorQuote.create({
        data: {
          organizationId,
          quoteNumber,
          vendorId: source.vendorId,
          sourceVendorQuoteId: source.id,
          ownerUserId: source.ownerUserId,
          status: "DRAFT",
          quoteDate: source.quoteDate,
          validUntil: source.validUntil,
          vendorReference: source.vendorReference,
          currencyCode: source.currencyCode,
          exchangeRateToBase: source.exchangeRateToBase,
          baseCurrencyCode: source.baseCurrencyCode,
          paymentTermId: source.paymentTermId,
          subtotal: source.subtotal,
          discountTotal: source.discountTotal,
          taxTotal: source.taxTotal,
          total: source.total,
          totalBase: source.totalBase,
          notes: source.notes,
          terms: source.terms,
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: source.lines.map((line) => ({
              organizationId,
              productId: line.productId,
              productCode: line.productCode,
              productName: line.productName,
              description: line.description,
              unitOfMeasure: line.unitOfMeasure,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              discountPercent: line.discountPercent,
              taxCodeId: line.taxCodeId,
              taxCode: line.taxCode,
              taxRate: line.taxRate,
              lineSubtotal: line.lineSubtotal,
              lineDiscount: line.lineDiscount,
              lineTax: line.lineTax,
              lineTotal: line.lineTotal,
              isService: line.isService,
              expenseAccount: line.expenseAccount,
              sortOrder: line.sortOrder,
            })),
          },
        },
        select: { id: true },
      });
      return this.findVendorQuote(organizationId, created.id, false, tx);
    });
  }

  async softDeleteVendorQuote(organizationId: string, id: string, actorId: string) {
    const result = await this.db.vendorQuote.updateMany({
      where: { id, organizationId, deletedAt: null, status: "DRAFT" },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    return this.softDeleteVendorQuote(organizationId, id, actorId);
  }

  async restoreVendorQuote(organizationId: string, id: string, actorId: string) {
    const result = await this.db.vendorQuote.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1;
  }

  async restore(organizationId: string, id: string, actorId: string) {
    return this.restoreVendorQuote(organizationId, id, actorId);
  }

  async convertToPurchaseOrder(
    organizationId: string,
    id: string,
    actorId: string,
    input: VendorQuoteConversionData,
    purchaseOrderNumber: string,
  ): Promise<VendorQuoteConversionResult | null> {
    return this.transaction(async (tx) => {
      const quote = await this.findVendorQuote(organizationId, id, false, tx);
      if (!quote || quote.status !== "ACCEPTED" || quote.convertedPurchaseOrderId) {
        return null;
      }

      const orderDate = input.orderDate ?? isoDate(quote.quoteDate) ?? new Date().toISOString().slice(0, 10);
      const created = await tx.purchaseOrder.create({
        data: {
          organizationId,
          purchaseOrderNumber,
          sourceVendorQuoteId: quote.id,
          vendorId: quote.vendorId,
          ownerUserId: input.ownerUserId ?? quote.ownerUserId,
          status: "DRAFT",
          orderDate: dateOnly(orderDate),
          expectedDeliveryDate: input.expectedDeliveryDate ? dateOnly(input.expectedDeliveryDate) : null,
          vendorReference: input.vendorReference ?? quote.vendorReference,
          currencyCode: quote.currencyCode,
          exchangeRateToBase: quote.exchangeRateToBase,
          baseCurrencyCode: quote.baseCurrencyCode,
          paymentTermId: quote.paymentTermId,
          subtotal: quote.subtotal,
          discountTotal: quote.discountTotal,
          taxTotal: quote.taxTotal,
          total: quote.total,
          notes: input.notes ?? quote.notes,
          terms: input.terms ?? quote.terms,
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: quote.lines.map((line) => ({
              organizationId,
              productId: line.productId,
              productCode: line.productCode,
              productName: line.productName,
              description: line.description,
              unitOfMeasure: line.unitOfMeasure,
              quantity: line.quantity,
              receivedQuantity: 0,
              billedQuantity: 0,
              unitPrice: line.unitPrice,
              discountPercent: line.discountPercent,
              taxCodeId: line.taxCodeId,
              taxCode: line.taxCode,
              taxRate: line.taxRate,
              lineSubtotal: line.lineSubtotal,
              lineDiscount: line.lineDiscount,
              lineTax: line.lineTax,
              lineTotal: line.lineTotal,
              sortOrder: line.sortOrder,
            })),
          },
        },
        select: { id: true, purchaseOrderNumber: true },
      });

      await tx.vendorQuote.update({
        where: { id },
        data: { convertedPurchaseOrderId: created.id, status: "CONVERTED", updatedById: actorId },
      });

      return { id: created.id, purchaseOrderNumber: created.purchaseOrderNumber };
    });
  }
}
