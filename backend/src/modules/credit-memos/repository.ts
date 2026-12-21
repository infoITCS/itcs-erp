import { Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { ConflictError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";
import { today } from "../../common/sales/totals";
import { applyInventoryMovement } from "../inventory/valuation";
import { currentSalesPriceWhere } from "../products/repository";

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
  sortOrder: true,
} satisfies Prisma.CreditMemoLineSelect;

const creditMemoListSelect = {
  id: true,
  organizationId: true,
  creditMemoNumber: true,
  customerId: true,
  invoiceId: true,
  projectId: true,
  journalEntryId: true,
  creditDate: true,
  reason: true,
  reference: true,
  currencyCode: true,
  exchangeRateToBase: true,
  baseCurrencyCode: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  totalBase: true,
  appliedAmount: true,
  restockInventory: true,
  notes: true,
  status: true,
  postedAt: true,
  voidedAt: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { id: true, customerNumber: true, displayName: true, email: true } },
  invoice: { select: { id: true, invoiceNumber: true, status: true, total: true, amountPaid: true } },
  journalEntry: { select: { id: true, entryNumber: true, status: true } },
  currency: { select: { code: true, symbol: true } },
  _count: { select: { lines: true, applications: true } },
} satisfies Prisma.CreditMemoSelect;

const creditMemoDetailSelect = {
  ...creditMemoListSelect,
  lines: { orderBy: { sortOrder: "asc" }, select: lineSelect },
  applications: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      invoiceId: true,
      amount: true,
      appliedDate: true,
      notes: true,
      createdAt: true,
      invoice: { select: { id: true, invoiceNumber: true, total: true, amountPaid: true, status: true } },
    },
  },
} satisfies Prisma.CreditMemoSelect;

export interface CreditMemoListFilter {
  organizationId: string;
  q?: string;
  status?: "DRAFT" | "POSTED" | "APPLIED" | "VOID";
  customerId?: string;
  invoiceId?: string;
  projectId?: string;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
}

export type CreditMemoLineWriteData = Omit<
  Prisma.CreditMemoLineUncheckedCreateWithoutCreditMemoInput,
  "organizationId"
>;

export interface CreditMemoWriteData {
  customerId: string;
  invoiceId?: string | null;
  projectId?: string | null;
  creditDate: string;
  reason?: string | null;
  reference?: string | null;
  currencyCode: string;
  exchangeRateToBase: string;
  baseCurrencyCode: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase: string;
  restockInventory: boolean;
  notes?: string | null;
  lines: CreditMemoLineWriteData[];
}

export class CreditMemosRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(filter: CreditMemoListFilter, limit: number, order: "asc" | "desc", cursor?: string) {
    const where: Prisma.CreditMemoWhereInput = {
      organizationId: filter.organizationId,
      ...(filter.includeDeleted ? {} : { deletedAt: null }),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.invoiceId ? { invoiceId: filter.invoiceId } : {}),
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
      ...(filter.from || filter.to
        ? {
            creditDate: {
              ...(filter.from ? { gte: new Date(`${filter.from}T00:00:00.000Z`) } : {}),
              ...(filter.to ? { lte: new Date(`${filter.to}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
      ...(filter.q
        ? {
            OR: [
              { creditMemoNumber: { contains: filter.q, mode: "insensitive" } },
              { reason: { contains: filter.q, mode: "insensitive" } },
              { reference: { contains: filter.q, mode: "insensitive" } },
              { customer: { displayName: { contains: filter.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const decoded = cursor ? decodeCursor(cursor) : null;
    const rows = await this.db.creditMemo.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, order)] } : where,
      orderBy: [{ createdAt: order }, { id: order }],
      take: limit + 1,
      select: creditMemoListSelect,
    });
    return toCursorPage(rows, limit);
  }

  findById(organizationId: string, id: string, includeDeleted = false) {
    return this.db.creditMemo.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: creditMemoDetailSelect,
    });
  }

  async formOptions(organizationId: string) {
    const [customers, invoices, products, taxCodes, currencies, projects] = await Promise.all([
      this.db.customer.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { displayName: "asc" },
        select: { id: true, customerNumber: true, displayName: true, currencyCode: true, pricesIncludeTax: true },
        take: 250,
      }),
      this.db.invoice.findMany({
        where: { organizationId, deletedAt: null, status: { in: ["SENT", "PARTIALLY_PAID", "OVERDUE"] } },
        orderBy: { issueDate: "desc" },
        select: {
          id: true,
          invoiceNumber: true,
          customerId: true,
          currencyCode: true,
          total: true,
          amountPaid: true,
          status: true,
        },
        take: 250,
      }),
      this.db.product.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          productType: true,
          trackInventory: true,
          unitOfMeasure: { select: { code: true } },
          taxCodeId: true,
          taxCode: { select: { id: true, code: true, rate: true } },
          prices: {
            where: currentSalesPriceWhere(),
            orderBy: { createdAt: "asc" },
            take: 1,
            select: { amount: true },
          },
        },
        take: 300,
      }),
      this.db.taxCode.findMany({
        where: { organizationId, isActive: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, rate: true },
      }),
      this.db.currency.findMany({
        where: { isActive: true },
        orderBy: { code: "asc" },
        select: { code: true, name: true, symbol: true },
      }),
      this.db.project.findMany({
        where: { organizationId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, projectNumber: true, name: true, customerId: true },
        take: 150,
      }),
    ]);

    return {
      customers,
      invoices: invoices.map((inv) => ({
        ...inv,
        balance: new Prisma.Decimal(inv.total).sub(inv.amountPaid).toFixed(4),
      })),
      products: products.map((product) => ({
        id: product.id,
        code: product.code,
        name: product.name,
        productType: product.productType,
        trackInventory: product.trackInventory,
        unitOfMeasure: product.unitOfMeasure.code,
        taxCodeId: product.taxCodeId,
        taxCode: product.taxCode?.code ?? null,
        taxRate: product.taxCode?.rate.toString() ?? "0",
        currentPrice: product.prices[0]?.amount.toString() ?? null,
      })),
      taxCodes,
      currencies,
      projects,
    };
  }

  async create(organizationId: string, actorId: string, data: CreditMemoWriteData) {
    return this.transaction(async (tx) => {
      const creditMemoNumber = await allocateDocumentNumberIn(tx, organizationId, "CREDIT_MEMO");
      return tx.creditMemo.create({
        data: {
          organizationId,
          creditMemoNumber,
          customerId: data.customerId,
          invoiceId: data.invoiceId ?? null,
          projectId: data.projectId ?? null,
          creditDate: new Date(`${data.creditDate}T00:00:00.000Z`),
          reason: data.reason ?? null,
          reference: data.reference ?? null,
          currencyCode: data.currencyCode,
          exchangeRateToBase: data.exchangeRateToBase,
          baseCurrencyCode: data.baseCurrencyCode,
          subtotal: data.subtotal,
          discountTotal: data.discountTotal,
          taxTotal: data.taxTotal,
          total: data.total,
          totalBase: data.totalBase,
          restockInventory: data.restockInventory,
          notes: data.notes ?? null,
          status: "DRAFT",
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: data.lines.map((line) => ({
              ...line,
              organizationId,
            })),
          },
        },
        select: creditMemoDetailSelect,
      });
    });
  }

  async update(organizationId: string, id: string, actorId: string, data: Partial<CreditMemoWriteData>) {
    return this.transaction(async (tx) => {
      const existing = await tx.creditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!existing) return null;
      if (existing.status !== "DRAFT") {
        throw new ConflictError("Only draft credit memos can be edited");
      }

      if (data.lines) {
        await tx.creditMemoLine.deleteMany({ where: { creditMemoId: id, organizationId } });
      }

      return tx.creditMemo.update({
        where: { id },
        data: {
          ...(data.customerId !== undefined ? { customerId: data.customerId } : {}),
          ...(data.invoiceId !== undefined ? { invoiceId: data.invoiceId } : {}),
          ...(data.projectId !== undefined ? { projectId: data.projectId } : {}),
          ...(data.creditDate !== undefined ? { creditDate: new Date(`${data.creditDate}T00:00:00.000Z`) } : {}),
          ...(data.reason !== undefined ? { reason: data.reason } : {}),
          ...(data.reference !== undefined ? { reference: data.reference } : {}),
          ...(data.currencyCode !== undefined ? { currencyCode: data.currencyCode } : {}),
          ...(data.restockInventory !== undefined ? { restockInventory: data.restockInventory } : {}),
          ...(data.subtotal !== undefined ? { subtotal: data.subtotal } : {}),
          ...(data.discountTotal !== undefined ? { discountTotal: data.discountTotal } : {}),
          ...(data.taxTotal !== undefined ? { taxTotal: data.taxTotal } : {}),
          ...(data.total !== undefined ? { total: data.total } : {}),
          ...(data.totalBase !== undefined ? { totalBase: data.totalBase } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          updatedById: actorId,
          ...(data.lines
            ? {
                lines: {
                  create: data.lines.map((line) => ({
                    ...line,
                    organizationId,
                  })),
                },
              }
            : {}),
        },
        select: creditMemoDetailSelect,
      });
    });
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.creditMemo.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) return null;
    if (existing.status !== "DRAFT") {
      throw new ConflictError("Only draft credit memos can be deleted");
    }
    await this.db.creditMemo.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return existing;
  }

  async restore(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.creditMemo.findFirst({
      where: { id, organizationId, deletedAt: { not: null } },
      select: { id: true },
    });
    if (!existing) return null;
    return this.db.creditMemo.update({
      where: { id },
      data: { deletedAt: null, updatedById: actorId },
      select: creditMemoDetailSelect,
    });
  }

  async post(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const memo = await tx.creditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: {
          customer: { select: { displayName: true } },
          lines: {
            orderBy: { sortOrder: "asc" },
            include: { product: { select: { id: true, trackInventory: true } } },
          },
        },
      });
      if (!memo) return null;
      if (memo.status !== "DRAFT") {
        throw new ConflictError("Only draft credit memos can be posted");
      }

      const total = new Prisma.Decimal(memo.totalBase);
      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
      const journal = await tx.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: memo.creditDate,
          sourceType: "CREDIT_MEMO",
          sourceId: memo.id,
          description: `Credit Memo ${memo.creditMemoNumber} - ${memo.customer.displayName}`,
          currencyCode: memo.baseCurrencyCode,
          status: "POSTED",
          debitTotal: total,
          creditTotal: total,
          postedAt: new Date(),
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: [
              {
                organizationId,
                accountCode: "40000",
                debit: total,
                credit: 0,
                memo: `Sales return / credit ${memo.creditMemoNumber}`,
                sortOrder: 0,
              },
              {
                organizationId,
                accountCode: "11000",
                debit: 0,
                credit: total,
                memo: `AR credit ${memo.creditMemoNumber}`,
                sortOrder: 1,
              },
            ],
          },
        },
        select: { id: true },
      });

      if (memo.restockInventory) {
        for (const line of memo.lines) {
          if (!line.productId || !line.product?.trackInventory) continue;
          const balance = await tx.inventoryBalance.findUnique({
            where: {
              organizationId_productId_location: {
                organizationId,
                productId: line.productId,
                location: "MAIN",
              },
            },
            select: { quantity: true, averageCost: true },
          });
          const currentQty = balance?.quantity ?? new Prisma.Decimal(0);
          const avgCost = balance?.averageCost ?? new Prisma.Decimal(0);
          const qty = new Prisma.Decimal(line.quantity);
          const applied = applyInventoryMovement(
            { quantity: currentQty, averageCost: avgCost },
            qty,
            avgCost,
            false,
          );
          await tx.inventoryBalance.upsert({
            where: {
              organizationId_productId_location: {
                organizationId,
                productId: line.productId,
                location: "MAIN",
              },
            },
            update: {
              quantity: applied.balanceAfter,
              averageCost: applied.averageCost,
            },
            create: {
              organizationId,
              productId: line.productId,
              location: "MAIN",
              quantity: applied.balanceAfter,
              averageCost: applied.averageCost,
            },
          });
          await tx.inventoryMovement.create({
            data: {
              organizationId,
              productId: line.productId,
              movementType: "RETURN_IN",
              quantity: qty,
              unitCost: avgCost,
              location: "MAIN",
              referenceType: "CREDIT_MEMO",
              referenceId: memo.id,
              balanceAfter: applied.balanceAfter,
              createdById: actorId,
            },
          });
        }
      }

      return tx.creditMemo.update({
        where: { id: memo.id },
        data: {
          status: "POSTED",
          postedAt: new Date(),
          journalEntryId: journal.id,
          updatedById: actorId,
        },
        select: creditMemoDetailSelect,
      });
    });
  }

  async applyToInvoice(
    organizationId: string,
    id: string,
    actorId: string,
    input: { invoiceId: string; amount: string; appliedDate: string; notes?: string },
  ) {
    return this.transaction(async (tx) => {
      const memo = await tx.creditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        select: { id: true, customerId: true, currencyCode: true, total: true, appliedAmount: true, status: true },
      });
      if (!memo) return null;
      if (memo.status !== "POSTED") {
        throw new ConflictError("Only posted credit memos with remaining credit can be applied");
      }

      const remainingCredit = new Prisma.Decimal(memo.total).sub(memo.appliedAmount);
      const applyAmount = new Prisma.Decimal(input.amount);
      if (applyAmount.gt(remainingCredit)) {
        throw new ConflictError(`Amount exceeds remaining credit of ${remainingCredit.toFixed(4)}`);
      }

      const invoice = await tx.invoice.findFirst({
        where: { id: input.invoiceId, organizationId, deletedAt: null },
        select: { id: true, customerId: true, currencyCode: true, total: true, amountPaid: true, status: true },
      });
      if (!invoice) {
        throw new ConflictError("Selected invoice was not found");
      }
      if (invoice.customerId !== memo.customerId) {
        throw new ConflictError("Credit memo can only be applied to an invoice for the same customer");
      }
      if (invoice.status === "DRAFT" || invoice.status === "VOID" || invoice.status === "PAID") {
        throw new ConflictError("Credit memo can only be applied to an open unpaid invoice");
      }

      const invoiceBalance = new Prisma.Decimal(invoice.total).sub(invoice.amountPaid);
      if (applyAmount.gt(invoiceBalance)) {
        throw new ConflictError(`Amount exceeds invoice balance of ${invoiceBalance.toFixed(4)}`);
      }

      await tx.creditMemoApplication.create({
        data: {
          organizationId,
          creditMemoId: memo.id,
          invoiceId: invoice.id,
          amount: applyAmount,
          appliedDate: new Date(`${input.appliedDate}T00:00:00.000Z`),
          notes: input.notes ?? null,
          createdById: actorId,
        },
      });

      const nextPaid = new Prisma.Decimal(invoice.amountPaid).add(applyAmount);
      const isPaidInFull = nextPaid.gte(invoice.total);
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          amountPaid: nextPaid,
          status: isPaidInFull ? "PAID" : "PARTIALLY_PAID",
          paidAt: isPaidInFull ? new Date() : null,
          updatedById: actorId,
        },
      });

      const nextApplied = new Prisma.Decimal(memo.appliedAmount).add(applyAmount);
      const isFullyApplied = nextApplied.gte(memo.total);

      return tx.creditMemo.update({
        where: { id: memo.id },
        data: {
          appliedAmount: nextApplied,
          status: isFullyApplied ? "APPLIED" : "POSTED",
          updatedById: actorId,
        },
        select: creditMemoDetailSelect,
      });
    });
  }

  async voidMemo(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const memo = await tx.creditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: { customer: { select: { displayName: true } } },
      });
      if (!memo) return null;
      if (memo.status !== "POSTED") {
        throw new ConflictError("Only posted unapplied credit memos can be voided");
      }
      if (new Prisma.Decimal(memo.appliedAmount).gt(0)) {
        throw new ConflictError("Credit memos that have already been applied cannot be voided");
      }

      const total = new Prisma.Decimal(memo.totalBase);
      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
      await tx.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: new Date(`${today()}T00:00:00.000Z`),
          sourceType: "CREDIT_MEMO_VOID",
          sourceId: memo.id,
          description: `Void Credit Memo ${memo.creditMemoNumber} - ${memo.customer.displayName}`,
          currencyCode: memo.baseCurrencyCode,
          status: "POSTED",
          debitTotal: total,
          creditTotal: total,
          postedAt: new Date(),
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: [
              {
                organizationId,
                accountCode: "11000",
                debit: total,
                credit: 0,
                memo: `Reverse AR credit ${memo.creditMemoNumber}`,
                sortOrder: 0,
              },
              {
                organizationId,
                accountCode: "40000",
                debit: 0,
                credit: total,
                memo: `Reverse sales return ${memo.creditMemoNumber}`,
                sortOrder: 1,
              },
            ],
          },
        },
        select: { id: true },
      });

      return tx.creditMemo.update({
        where: { id: memo.id },
        data: {
          status: "VOID",
          voidedAt: new Date(),
          updatedById: actorId,
        },
        select: creditMemoDetailSelect,
      });
    });
  }

  async lookupContext(organizationId: string, customerId: string, currencyCode?: string) {
    const [organization, customer] = await Promise.all([
      this.db.organization.findUnique({ where: { id: organizationId }, select: { baseCurrencyCode: true } }),
      this.db.customer.findFirst({
        where: { id: customerId, organizationId, deletedAt: null },
        select: { id: true, currencyCode: true, pricesIncludeTax: true },
      }),
    ]);
    return {
      baseCurrencyCode: organization?.baseCurrencyCode ?? "PKR",
      customer,
      effectiveCurrency: currencyCode ?? customer?.currencyCode ?? organization?.baseCurrencyCode ?? "PKR",
    };
  }
}
