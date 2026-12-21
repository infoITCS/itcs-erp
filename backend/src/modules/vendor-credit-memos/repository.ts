import { Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { ConflictError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";
import { today } from "../../common/sales/totals";
import { applyInventoryMovement } from "../inventory/valuation";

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
} satisfies Prisma.VendorCreditMemoLineSelect;

const vendorCreditMemoListSelect = {
  id: true,
  organizationId: true,
  creditMemoNumber: true,
  vendorId: true,
  vendorBillId: true,
  journalEntryId: true,
  creditDate: true,
  reason: true,
  vendorReference: true,
  currencyCode: true,
  exchangeRateToBase: true,
  baseCurrencyCode: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  totalBase: true,
  appliedAmount: true,
  returnInventory: true,
  notes: true,
  status: true,
  postedAt: true,
  voidedAt: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  vendor: { select: { id: true, vendorNumber: true, name: true, displayName: true, email: true } },
  vendorBill: { select: { id: true, billNumber: true, status: true, total: true, amountPaid: true } },
  journalEntry: { select: { id: true, entryNumber: true, status: true } },
  currency: { select: { code: true, symbol: true } },
  _count: { select: { lines: true, applications: true } },
} satisfies Prisma.VendorCreditMemoSelect;

const vendorCreditMemoDetailSelect = {
  ...vendorCreditMemoListSelect,
  lines: { orderBy: { sortOrder: "asc" }, select: lineSelect },
  applications: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      vendorBillId: true,
      amount: true,
      appliedDate: true,
      notes: true,
      createdAt: true,
      vendorBill: { select: { id: true, billNumber: true, total: true, amountPaid: true, status: true } },
    },
  },
} satisfies Prisma.VendorCreditMemoSelect;

export interface VendorCreditMemoListFilter {
  organizationId: string;
  q?: string;
  status?: "DRAFT" | "POSTED" | "APPLIED" | "VOID";
  vendorId?: string;
  vendorBillId?: string;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
}

export type VendorCreditMemoLineWriteData = Omit<
  Prisma.VendorCreditMemoLineUncheckedCreateWithoutVendorCreditMemoInput,
  "organizationId"
>;

export interface VendorCreditMemoWriteData {
  vendorId: string;
  vendorBillId?: string | null;
  creditDate: string;
  reason?: string | null;
  vendorReference?: string | null;
  currencyCode: string;
  exchangeRateToBase: string;
  baseCurrencyCode: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase: string;
  returnInventory: boolean;
  notes?: string | null;
  lines: VendorCreditMemoLineWriteData[];
}

export class VendorCreditMemosRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(filter: VendorCreditMemoListFilter, limit: number, order: "asc" | "desc", cursor?: string) {
    const where: Prisma.VendorCreditMemoWhereInput = {
      organizationId: filter.organizationId,
      ...(filter.includeDeleted ? {} : { deletedAt: null }),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.vendorId ? { vendorId: filter.vendorId } : {}),
      ...(filter.vendorBillId ? { vendorBillId: filter.vendorBillId } : {}),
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
              { vendorReference: { contains: filter.q, mode: "insensitive" } },
              { vendor: { name: { contains: filter.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const decoded = cursor ? decodeCursor(cursor) : null;
    const rows = await this.db.vendorCreditMemo.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, order)] } : where,
      orderBy: [{ createdAt: order }, { id: order }],
      take: limit + 1,
      select: vendorCreditMemoListSelect,
    });
    return toCursorPage(rows, limit);
  }

  findById(organizationId: string, id: string, includeDeleted = false) {
    return this.db.vendorCreditMemo.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: vendorCreditMemoDetailSelect,
    });
  }

  async formOptions(organizationId: string) {
    const [vendors, bills, products, taxCodes, currencies] = await Promise.all([
      this.db.vendor.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, vendorNumber: true, name: true, displayName: true, currencyCode: true },
        take: 250,
      }),
      this.db.vendorBill.findMany({
        where: { organizationId, deletedAt: null, status: { in: ["APPROVED", "PARTIALLY_PAID"] } },
        orderBy: { billDate: "desc" },
        select: {
          id: true,
          billNumber: true,
          vendorId: true,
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
    ]);

    return {
      vendors,
      bills: bills.map((bill) => ({
        ...bill,
        balance: new Prisma.Decimal(bill.total).sub(bill.amountPaid).toFixed(4),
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
        currentPrice: null,
      })),
      taxCodes,
      currencies,
    };
  }

  async create(organizationId: string, actorId: string, data: VendorCreditMemoWriteData) {
    return this.transaction(async (tx) => {
      const creditMemoNumber = await allocateDocumentNumberIn(tx, organizationId, "VENDOR_CREDIT_MEMO");
      return tx.vendorCreditMemo.create({
        data: {
          organizationId,
          creditMemoNumber,
          vendorId: data.vendorId,
          vendorBillId: data.vendorBillId ?? null,
          creditDate: new Date(`${data.creditDate}T00:00:00.000Z`),
          reason: data.reason ?? null,
          vendorReference: data.vendorReference ?? null,
          currencyCode: data.currencyCode,
          exchangeRateToBase: data.exchangeRateToBase,
          baseCurrencyCode: data.baseCurrencyCode,
          subtotal: data.subtotal,
          discountTotal: data.discountTotal,
          taxTotal: data.taxTotal,
          total: data.total,
          totalBase: data.totalBase,
          returnInventory: data.returnInventory,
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
        select: vendorCreditMemoDetailSelect,
      });
    });
  }

  async update(organizationId: string, id: string, actorId: string, data: Partial<VendorCreditMemoWriteData>) {
    return this.transaction(async (tx) => {
      const existing = await tx.vendorCreditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!existing) return null;
      if (existing.status !== "DRAFT") {
        throw new ConflictError("Only draft vendor credit memos can be edited");
      }

      if (data.lines) {
        await tx.vendorCreditMemoLine.deleteMany({ where: { vendorCreditMemoId: id, organizationId } });
      }

      return tx.vendorCreditMemo.update({
        where: { id },
        data: {
          ...(data.vendorId !== undefined ? { vendorId: data.vendorId } : {}),
          ...(data.vendorBillId !== undefined ? { vendorBillId: data.vendorBillId } : {}),
          ...(data.creditDate !== undefined ? { creditDate: new Date(`${data.creditDate}T00:00:00.000Z`) } : {}),
          ...(data.reason !== undefined ? { reason: data.reason } : {}),
          ...(data.vendorReference !== undefined ? { vendorReference: data.vendorReference } : {}),
          ...(data.currencyCode !== undefined ? { currencyCode: data.currencyCode } : {}),
          ...(data.returnInventory !== undefined ? { returnInventory: data.returnInventory } : {}),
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
        select: vendorCreditMemoDetailSelect,
      });
    });
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.vendorCreditMemo.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) return null;
    if (existing.status !== "DRAFT") {
      throw new ConflictError("Only draft vendor credit memos can be deleted");
    }
    await this.db.vendorCreditMemo.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return existing;
  }

  async restore(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.vendorCreditMemo.findFirst({
      where: { id, organizationId, deletedAt: { not: null } },
      select: { id: true },
    });
    if (!existing) return null;
    return this.db.vendorCreditMemo.update({
      where: { id },
      data: { deletedAt: null, updatedById: actorId },
      select: vendorCreditMemoDetailSelect,
    });
  }

  async post(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const memo = await tx.vendorCreditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: {
          vendor: { select: { name: true, displayName: true } },
          lines: {
            orderBy: { sortOrder: "asc" },
            include: { product: { select: { id: true, trackInventory: true } } },
          },
        },
      });
      if (!memo) return null;
      if (memo.status !== "DRAFT") {
        throw new ConflictError("Only draft vendor credit memos can be posted");
      }

      const total = new Prisma.Decimal(memo.totalBase);
      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
      const vendorLabel = memo.vendor.displayName ?? memo.vendor.name;
      const journal = await tx.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: memo.creditDate,
          sourceType: "VENDOR_CREDIT_MEMO",
          sourceId: memo.id,
          description: `Vendor Credit Memo ${memo.creditMemoNumber} - ${vendorLabel}`,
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
                accountCode: "20100",
                debit: total,
                credit: 0,
                memo: `AP debit ${memo.creditMemoNumber}`,
                sortOrder: 0,
              },
              {
                organizationId,
                accountCode: "50000",
                debit: 0,
                credit: total,
                memo: `Purchase return / vendor credit ${memo.creditMemoNumber}`,
                sortOrder: 1,
              },
            ],
          },
        },
        select: { id: true },
      });

      if (memo.returnInventory) {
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
          if (currentQty.lt(qty)) {
            throw new ConflictError(
              `Insufficient stock in MAIN to return ${line.productName} (available: ${currentQty.toFixed(2)})`,
            );
          }
          const applied = applyInventoryMovement({ quantity: currentQty, averageCost: avgCost }, qty, avgCost, true);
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
              movementType: "PURCHASE_RETURN",
              quantity: qty,
              unitCost: avgCost,
              location: "MAIN",
              referenceType: "VENDOR_CREDIT_MEMO",
              referenceId: memo.id,
              balanceAfter: applied.balanceAfter,
              createdById: actorId,
            },
          });
        }
      }

      return tx.vendorCreditMemo.update({
        where: { id: memo.id },
        data: {
          status: "POSTED",
          postedAt: new Date(),
          journalEntryId: journal.id,
          updatedById: actorId,
        },
        select: vendorCreditMemoDetailSelect,
      });
    });
  }

  async applyToBill(
    organizationId: string,
    id: string,
    actorId: string,
    input: { vendorBillId: string; amount: string; appliedDate: string; notes?: string },
  ) {
    return this.transaction(async (tx) => {
      const memo = await tx.vendorCreditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        select: { id: true, vendorId: true, total: true, appliedAmount: true, status: true },
      });
      if (!memo) return null;
      if (memo.status !== "POSTED") {
        throw new ConflictError("Only posted vendor credit memos with remaining credit can be applied");
      }

      const remainingCredit = new Prisma.Decimal(memo.total).sub(memo.appliedAmount);
      const applyAmount = new Prisma.Decimal(input.amount);
      if (applyAmount.gt(remainingCredit)) {
        throw new ConflictError(`Amount exceeds remaining vendor credit of ${remainingCredit.toFixed(4)}`);
      }

      const bill = await tx.vendorBill.findFirst({
        where: { id: input.vendorBillId, organizationId, deletedAt: null },
        select: { id: true, vendorId: true, total: true, amountPaid: true, status: true },
      });
      if (!bill) {
        throw new ConflictError("Selected vendor bill was not found");
      }
      if (bill.vendorId !== memo.vendorId) {
        throw new ConflictError("Vendor credit memo can only be applied to a bill for the same vendor");
      }
      if (bill.status === "DRAFT" || bill.status === "VOID" || bill.status === "PAID") {
        throw new ConflictError("Vendor credit memo can only be applied to an approved unpaid bill");
      }

      const billBalance = new Prisma.Decimal(bill.total).sub(bill.amountPaid);
      if (applyAmount.gt(billBalance)) {
        throw new ConflictError(`Amount exceeds bill balance of ${billBalance.toFixed(4)}`);
      }

      await tx.vendorCreditMemoApplication.create({
        data: {
          organizationId,
          vendorCreditMemoId: memo.id,
          vendorBillId: bill.id,
          amount: applyAmount,
          appliedDate: new Date(`${input.appliedDate}T00:00:00.000Z`),
          notes: input.notes ?? null,
          createdById: actorId,
        },
      });

      const nextPaid = new Prisma.Decimal(bill.amountPaid).add(applyAmount);
      const isPaidInFull = nextPaid.gte(bill.total);
      await tx.vendorBill.update({
        where: { id: bill.id },
        data: {
          amountPaid: nextPaid,
          status: isPaidInFull ? "PAID" : "PARTIALLY_PAID",
          paidAt: isPaidInFull ? new Date() : null,
          updatedById: actorId,
        },
      });

      const nextApplied = new Prisma.Decimal(memo.appliedAmount).add(applyAmount);
      const isFullyApplied = nextApplied.gte(memo.total);

      return tx.vendorCreditMemo.update({
        where: { id: memo.id },
        data: {
          appliedAmount: nextApplied,
          status: isFullyApplied ? "APPLIED" : "POSTED",
          updatedById: actorId,
        },
        select: vendorCreditMemoDetailSelect,
      });
    });
  }

  async voidMemo(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const memo = await tx.vendorCreditMemo.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: { vendor: { select: { name: true, displayName: true } } },
      });
      if (!memo) return null;
      if (memo.status !== "POSTED") {
        throw new ConflictError("Only posted unapplied vendor credit memos can be voided");
      }
      if (new Prisma.Decimal(memo.appliedAmount).gt(0)) {
        throw new ConflictError("Vendor credit memos that have already been applied cannot be voided");
      }

      const total = new Prisma.Decimal(memo.totalBase);
      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
      const vendorLabel = memo.vendor.displayName ?? memo.vendor.name;
      await tx.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: new Date(`${today()}T00:00:00.000Z`),
          sourceType: "VENDOR_CREDIT_MEMO_VOID",
          sourceId: memo.id,
          description: `Void Vendor Credit Memo ${memo.creditMemoNumber} - ${vendorLabel}`,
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
                accountCode: "50000",
                debit: total,
                credit: 0,
                memo: `Reverse purchase return ${memo.creditMemoNumber}`,
                sortOrder: 0,
              },
              {
                organizationId,
                accountCode: "20100",
                debit: 0,
                credit: total,
                memo: `Reverse AP debit ${memo.creditMemoNumber}`,
                sortOrder: 1,
              },
            ],
          },
        },
        select: { id: true },
      });

      return tx.vendorCreditMemo.update({
        where: { id: memo.id },
        data: {
          status: "VOID",
          voidedAt: new Date(),
          updatedById: actorId,
        },
        select: vendorCreditMemoDetailSelect,
      });
    });
  }

  async lookupContext(organizationId: string, vendorId: string, currencyCode?: string) {
    const [organization, vendor] = await Promise.all([
      this.db.organization.findUnique({ where: { id: organizationId }, select: { baseCurrencyCode: true } }),
      this.db.vendor.findFirst({
        where: { id: vendorId, organizationId, deletedAt: null },
        select: { id: true, currencyCode: true },
      }),
    ]);
    return {
      baseCurrencyCode: organization?.baseCurrencyCode ?? "PKR",
      vendor,
      effectiveCurrency: currencyCode ?? vendor?.currencyCode ?? organization?.baseCurrencyCode ?? "PKR",
    };
  }
}
