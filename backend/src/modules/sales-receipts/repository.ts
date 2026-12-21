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
} satisfies Prisma.SalesReceiptLineSelect;

const receiptListSelect = {
  id: true,
  organizationId: true,
  receiptNumber: true,
  customerId: true,
  projectId: true,
  bankAccountId: true,
  journalEntryId: true,
  receiptDate: true,
  method: true,
  reference: true,
  currencyCode: true,
  exchangeRateToBase: true,
  baseCurrencyCode: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  totalBase: true,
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
  bankAccount: { select: { id: true, name: true, bankName: true, accountNumber: true, currencyCode: true } },
  journalEntry: { select: { id: true, entryNumber: true, status: true } },
  currency: { select: { code: true, symbol: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.SalesReceiptSelect;

const receiptDetailSelect = {
  ...receiptListSelect,
  lines: { orderBy: { sortOrder: "asc" }, select: lineSelect },
} satisfies Prisma.SalesReceiptSelect;

export interface SalesReceiptListFilter {
  organizationId: string;
  q?: string;
  status?: "DRAFT" | "POSTED" | "VOID";
  method?: "BANK_TRANSFER" | "CASH" | "CARD" | "CHEQUE" | "MOBILE_WALLET" | "OTHER";
  customerId?: string;
  projectId?: string;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
}

export type SalesReceiptLineWriteData = Omit<
  Prisma.SalesReceiptLineUncheckedCreateWithoutSalesReceiptInput,
  "organizationId"
>;

export interface SalesReceiptWriteData {
  customerId: string;
  projectId?: string | null;
  bankAccountId?: string | null;
  receiptDate: string;
  method: "BANK_TRANSFER" | "CASH" | "CARD" | "CHEQUE" | "MOBILE_WALLET" | "OTHER";
  reference?: string | null;
  currencyCode: string;
  exchangeRateToBase: string;
  baseCurrencyCode: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase: string;
  notes?: string | null;
  lines: SalesReceiptLineWriteData[];
}

export class SalesReceiptsRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(filter: SalesReceiptListFilter, limit: number, order: "asc" | "desc", cursor?: string) {
    const where: Prisma.SalesReceiptWhereInput = {
      organizationId: filter.organizationId,
      ...(filter.includeDeleted ? {} : { deletedAt: null }),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.method ? { method: filter.method } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
      ...(filter.from || filter.to
        ? {
            receiptDate: {
              ...(filter.from ? { gte: new Date(`${filter.from}T00:00:00.000Z`) } : {}),
              ...(filter.to ? { lte: new Date(`${filter.to}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
      ...(filter.q
        ? {
            OR: [
              { receiptNumber: { contains: filter.q, mode: "insensitive" } },
              { reference: { contains: filter.q, mode: "insensitive" } },
              { customer: { displayName: { contains: filter.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const decoded = cursor ? decodeCursor(cursor) : null;
    const rows = await this.db.salesReceipt.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, order)] } : where,
      orderBy: [{ createdAt: order }, { id: order }],
      take: limit + 1,
      select: receiptListSelect,
    });
    return toCursorPage(rows, limit);
  }

  findById(organizationId: string, id: string, includeDeleted = false) {
    return this.db.salesReceipt.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: receiptDetailSelect,
    });
  }

  async formOptions(organizationId: string) {
    const [customers, products, taxCodes, currencies, bankAccounts, projects] = await Promise.all([
      this.db.customer.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { displayName: "asc" },
        select: { id: true, customerNumber: true, displayName: true, currencyCode: true, pricesIncludeTax: true },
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
            select: { amount: true, currencyCode: true },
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
      this.db.bankAccount.findMany({
        where: { organizationId, deletedAt: null, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, bankName: true, accountNumber: true, currencyCode: true },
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
      bankAccounts,
      projects,
    };
  }

  async create(organizationId: string, actorId: string, data: SalesReceiptWriteData) {
    return this.transaction(async (tx) => {
      const receiptNumber = await allocateDocumentNumberIn(tx, organizationId, "SALES_RECEIPT");
      return tx.salesReceipt.create({
        data: {
          organizationId,
          receiptNumber,
          customerId: data.customerId,
          projectId: data.projectId ?? null,
          bankAccountId: data.bankAccountId ?? null,
          receiptDate: new Date(`${data.receiptDate}T00:00:00.000Z`),
          method: data.method,
          reference: data.reference ?? null,
          currencyCode: data.currencyCode,
          exchangeRateToBase: data.exchangeRateToBase,
          baseCurrencyCode: data.baseCurrencyCode,
          subtotal: data.subtotal,
          discountTotal: data.discountTotal,
          taxTotal: data.taxTotal,
          total: data.total,
          totalBase: data.totalBase,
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
        select: receiptDetailSelect,
      });
    });
  }

  async update(organizationId: string, id: string, actorId: string, data: Partial<SalesReceiptWriteData>) {
    return this.transaction(async (tx) => {
      const existing = await tx.salesReceipt.findFirst({
        where: { id, organizationId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!existing) return null;
      if (existing.status !== "DRAFT") {
        throw new ConflictError("Only draft sales receipts can be edited");
      }

      if (data.lines) {
        await tx.salesReceiptLine.deleteMany({ where: { salesReceiptId: id, organizationId } });
      }

      return tx.salesReceipt.update({
        where: { id },
        data: {
          ...(data.customerId !== undefined ? { customerId: data.customerId } : {}),
          ...(data.projectId !== undefined ? { projectId: data.projectId } : {}),
          ...(data.bankAccountId !== undefined ? { bankAccountId: data.bankAccountId } : {}),
          ...(data.receiptDate !== undefined ? { receiptDate: new Date(`${data.receiptDate}T00:00:00.000Z`) } : {}),
          ...(data.method !== undefined ? { method: data.method } : {}),
          ...(data.reference !== undefined ? { reference: data.reference } : {}),
          ...(data.currencyCode !== undefined ? { currencyCode: data.currencyCode } : {}),
          ...(data.exchangeRateToBase !== undefined ? { exchangeRateToBase: data.exchangeRateToBase } : {}),
          ...(data.baseCurrencyCode !== undefined ? { baseCurrencyCode: data.baseCurrencyCode } : {}),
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
        select: receiptDetailSelect,
      });
    });
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.salesReceipt.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) return null;
    if (existing.status !== "DRAFT") {
      throw new ConflictError("Only draft sales receipts can be deleted");
    }
    await this.db.salesReceipt.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return existing;
  }

  async restore(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.salesReceipt.findFirst({
      where: { id, organizationId, deletedAt: { not: null } },
      select: { id: true },
    });
    if (!existing) return null;
    return this.db.salesReceipt.update({
      where: { id },
      data: { deletedAt: null, updatedById: actorId },
      select: receiptDetailSelect,
    });
  }

  async post(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const receipt = await tx.salesReceipt.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: {
          customer: { select: { displayName: true } },
          bankAccount: { select: { id: true, glAccount: { select: { code: true } } } },
          lines: {
            orderBy: { sortOrder: "asc" },
            include: { product: { select: { id: true, trackInventory: true } } },
          },
        },
      });
      if (!receipt) return null;
      if (receipt.status !== "DRAFT") {
        throw new ConflictError("Only draft sales receipts can be posted");
      }

      const debitCode =
        receipt.bankAccount?.glAccount?.code ?? (receipt.method === "CASH" ? "10000" : "10100");
      const total = new Prisma.Decimal(receipt.totalBase);
      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
      const journal = await tx.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: receipt.receiptDate,
          sourceType: "SALES_RECEIPT",
          sourceId: receipt.id,
          description: `Sales Receipt ${receipt.receiptNumber} - ${receipt.customer.displayName}`,
          currencyCode: receipt.baseCurrencyCode,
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
                accountCode: debitCode,
                debit: total,
                credit: 0,
                memo: `Cash/Bank receipt ${receipt.receiptNumber}`,
                sortOrder: 0,
              },
              {
                organizationId,
                accountCode: "40000",
                debit: 0,
                credit: total,
                memo: `Direct sales revenue ${receipt.receiptNumber}`,
                sortOrder: 1,
              },
            ],
          },
        },
        select: { id: true },
      });

      if (receipt.bankAccountId) {
        const lastTxn = await tx.bankTransaction.findFirst({
          where: { organizationId, bankAccountId: receipt.bankAccountId },
          orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
          select: { balanceAfter: true },
        });
        const bankAcct = await tx.bankAccount.findUnique({
          where: { id: receipt.bankAccountId },
          select: { openingBalance: true },
        });
        const prevBalance = lastTxn?.balanceAfter ?? bankAcct?.openingBalance ?? new Prisma.Decimal(0);
        const balanceAfter = new Prisma.Decimal(prevBalance).add(receipt.total);
        await tx.bankTransaction.create({
          data: {
            organizationId,
            bankAccountId: receipt.bankAccountId,
            journalEntryId: journal.id,
            transactionDate: receipt.receiptDate,
            description: `Sales Receipt ${receipt.receiptNumber} (${receipt.customer.displayName})`,
            reference: receipt.reference ?? receipt.receiptNumber,
            direction: "CREDIT",
            amount: receipt.total,
            balanceAfter,
            category: "Sales Receipt",
            status: "PENDING",
            sourceType: "SALES_RECEIPT",
            sourceId: receipt.id,
            createdById: actorId,
          },
        });
      }

      // Deduct inventory for tracked physical products
      for (const line of receipt.lines) {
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
        if (currentQty.lt(qty)) {
          throw new ConflictError(
            `Insufficient stock in MAIN for ${line.productName} (available: ${currentQty.toFixed(2)})`,
          );
        }
        const applied = applyInventoryMovement(
          { quantity: currentQty, averageCost: avgCost },
          qty,
          avgCost,
          true,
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
            movementType: "SALE",
            quantity: qty,
            unitCost: avgCost,
            location: "MAIN",
            referenceType: "SALES_RECEIPT",
            referenceId: receipt.id,
            balanceAfter: applied.balanceAfter,
            createdById: actorId,
          },
        });
      }

      return tx.salesReceipt.update({
        where: { id: receipt.id },
        data: {
          status: "POSTED",
          postedAt: new Date(),
          journalEntryId: journal.id,
          updatedById: actorId,
        },
        select: receiptDetailSelect,
      });
    });
  }

  async voidReceipt(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const receipt = await tx.salesReceipt.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: {
          customer: { select: { displayName: true } },
          bankAccount: { select: { id: true, glAccount: { select: { code: true } } } },
        },
      });
      if (!receipt) return null;
      if (receipt.status !== "POSTED") {
        throw new ConflictError("Only posted sales receipts can be voided");
      }

      const debitCode =
        receipt.bankAccount?.glAccount?.code ?? (receipt.method === "CASH" ? "10000" : "10100");
      const total = new Prisma.Decimal(receipt.totalBase);
      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
      const reversal = await tx.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: new Date(`${today()}T00:00:00.000Z`),
          sourceType: "SALES_RECEIPT_VOID",
          sourceId: receipt.id,
          description: `Void Sales Receipt ${receipt.receiptNumber} - ${receipt.customer.displayName}`,
          currencyCode: receipt.baseCurrencyCode,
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
                memo: `Reverse sales revenue ${receipt.receiptNumber}`,
                sortOrder: 0,
              },
              {
                organizationId,
                accountCode: debitCode,
                debit: 0,
                credit: total,
                memo: `Reverse receipt ${receipt.receiptNumber}`,
                sortOrder: 1,
              },
            ],
          },
        },
        select: { id: true },
      });

      if (receipt.bankAccountId) {
        const lastTxn = await tx.bankTransaction.findFirst({
          where: { organizationId, bankAccountId: receipt.bankAccountId },
          orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
          select: { balanceAfter: true },
        });
        const prevBalance = lastTxn?.balanceAfter ?? new Prisma.Decimal(0);
        const balanceAfter = new Prisma.Decimal(prevBalance).sub(receipt.total);
        await tx.bankTransaction.create({
          data: {
            organizationId,
            bankAccountId: receipt.bankAccountId,
            journalEntryId: reversal.id,
            transactionDate: new Date(`${today()}T00:00:00.000Z`),
            description: `Void Sales Receipt ${receipt.receiptNumber}`,
            reference: receipt.receiptNumber,
            direction: "DEBIT",
            amount: receipt.total,
            balanceAfter,
            category: "Sales Receipt Reversal",
            status: "PENDING",
            sourceType: "SALES_RECEIPT_VOID",
            sourceId: receipt.id,
            createdById: actorId,
          },
        });
      }

      return tx.salesReceipt.update({
        where: { id: receipt.id },
        data: {
          status: "VOID",
          voidedAt: new Date(),
          updatedById: actorId,
        },
        select: receiptDetailSelect,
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
