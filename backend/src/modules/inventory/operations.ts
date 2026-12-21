import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { ConflictError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";
import { listQuerySchema } from "../../common/pagination/list-query";
import { documentIdParamSchema, moneyAmountSchema, optionalText, positiveMoneySchema } from "../../common/sales/validation";
import { today } from "../../common/sales/totals";
import { applyInventoryMovement } from "./valuation";

export const ENTRY_TYPES = ["PURCHASE_RECEIPT", "PURCHASE", "ADJUSTMENT_IN", "RETURN_IN", "TRANSFER_IN"] as const;
export const WITHDRAWAL_TYPES = ["SALE", "PURCHASE_RETURN", "ADJUSTMENT_OUT", "RETURN_OUT", "TRANSFER_OUT"] as const;

export const createDirectMovementSchema = z.strictObject({
  productId: z.uuid(),
  quantity: positiveMoneySchema,
  location: optionalText(120),
  unitCost: moneyAmountSchema.optional(),
  reason: z.string().trim().min(3).max(500),
});

export const createPickingListSchema = z.strictObject({
  salesOrderId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  assignedUserId: z.uuid().optional(),
  pickDate: z.iso.date().optional(),
  location: optionalText(120),
  notes: optionalText(2000),
  lines: z
    .array(
      z.strictObject({
        productId: z.uuid(),
        requestedQty: positiveMoneySchema,
        pickedQty: moneyAmountSchema.optional(),
        binLocation: optionalText(120),
      }),
    )
    .min(1)
    .max(200),
});

export const updatePickingStatusSchema = z.strictObject({
  status: z.enum(["DRAFT", "PICKING", "PACKED", "COMPLETED", "CANCELLED"]),
});

export const createCountSheetSchema = z.strictObject({
  countDate: z.iso.date().optional(),
  location: optionalText(120),
  notes: optionalText(2000),
  lines: z
    .array(
      z.strictObject({
        productId: z.uuid(),
        countedQty: moneyAmountSchema,
        notes: optionalText(500),
      }),
    )
    .min(1)
    .max(300),
});

export const opsListQuerySchema = listQuerySchema.extend({
  status: optionalText(40),
  location: optionalText(120),
});

export const opsIdParamSchema = documentIdParamSchema;

export class InventoryOperationsService {
  constructor(private readonly db: PrismaClient) {}

  async listEntries(organizationId: string, query: z.infer<typeof opsListQuerySchema>) {
    const where: Prisma.InventoryMovementWhereInput = {
      organizationId,
      movementType: { in: [...ENTRY_TYPES] },
      ...(query.location ? { location: query.location } : {}),
      ...(query.q
        ? {
            OR: [
              { location: { contains: query.q, mode: "insensitive" } },
              { referenceType: { contains: query.q, mode: "insensitive" } },
              { product: { name: { contains: query.q, mode: "insensitive" } } },
              { product: { code: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const decoded = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = await this.db.inventoryMovement.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, query.order)] } : where,
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      take: query.limit + 1,
      include: { product: { select: { id: true, code: true, name: true, unitOfMeasure: { select: { code: true } } } } },
    });
    return toCursorPage(rows, query.limit);
  }

  async listWithdrawals(organizationId: string, query: z.infer<typeof opsListQuerySchema>) {
    const where: Prisma.InventoryMovementWhereInput = {
      organizationId,
      movementType: { in: [...WITHDRAWAL_TYPES] },
      ...(query.location ? { location: query.location } : {}),
      ...(query.q
        ? {
            OR: [
              { location: { contains: query.q, mode: "insensitive" } },
              { referenceType: { contains: query.q, mode: "insensitive" } },
              { product: { name: { contains: query.q, mode: "insensitive" } } },
              { product: { code: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const decoded = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = await this.db.inventoryMovement.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, query.order)] } : where,
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      take: query.limit + 1,
      include: { product: { select: { id: true, code: true, name: true, unitOfMeasure: { select: { code: true } } } } },
    });
    return toCursorPage(rows, query.limit);
  }

  async recordDirectMovement(
    organizationId: string,
    actorId: string,
    direction: "ENTRY" | "WITHDRAWAL",
    input: z.infer<typeof createDirectMovementSchema>,
  ) {
    return this.db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: input.productId, organizationId, deletedAt: null },
        select: { id: true, name: true, allowNegativeStock: true, weightedAveragePrice: true },
      });
      if (!product) {
        throw new ValidationFailedError({ productId: ["Choose a valid active product"] });
      }
      const location = input.location ?? "MAIN";
      const balance = await tx.inventoryBalance.findUnique({
        where: { organizationId_productId_location: { organizationId, productId: product.id, location } },
        select: { quantity: true, averageCost: true },
      });
      const currentQty = balance?.quantity ?? new Prisma.Decimal(0);
      const currentAvg = balance?.averageCost ?? new Prisma.Decimal(0);
      const qty = new Prisma.Decimal(input.quantity);
      const signedQty = direction === "ENTRY" ? qty : qty.negated();
      const unitCost = input.unitCost ?? currentAvg.toString();

      if (direction === "WITHDRAWAL" && !product.allowNegativeStock && currentQty.lt(qty)) {
        throw new ConflictError(`Insufficient stock in ${location} for ${product.name} (available: ${currentQty.toFixed(2)})`);
      }

      const applied = applyInventoryMovement(
        { quantity: currentQty, averageCost: currentAvg },
        signedQty,
        unitCost,
        product.allowNegativeStock,
      );

      await tx.inventoryBalance.upsert({
        where: { organizationId_productId_location: { organizationId, productId: product.id, location } },
        update: { quantity: applied.balanceAfter, averageCost: applied.averageCost },
        create: {
          organizationId,
          productId: product.id,
          location,
          quantity: applied.balanceAfter,
          averageCost: applied.averageCost,
        },
      });

      return tx.inventoryMovement.create({
        data: {
          organizationId,
          productId: product.id,
          movementType: direction === "ENTRY" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
          quantity: signedQty,
          unitCost,
          location,
          referenceType: direction === "ENTRY" ? "INVENTORY_ENTRY" : "INVENTORY_WITHDRAWAL",
          referenceId: product.id,
          balanceAfter: applied.balanceAfter,
          createdById: actorId,
        },
      });
    });
  }

  async listPickingLists(organizationId: string, query: z.infer<typeof opsListQuerySchema>) {
    const where: Prisma.PickingListWhereInput = {
      organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.location ? { location: query.location } : {}),
      ...(query.q
        ? {
            OR: [
              { pickingNumber: { contains: query.q, mode: "insensitive" } },
              { customer: { displayName: { contains: query.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const decoded = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = await this.db.pickingList.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, query.order)] } : where,
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      take: query.limit + 1,
      include: {
        customer: { select: { id: true, displayName: true } },
        salesOrder: { select: { id: true, salesOrderNumber: true } },
        assignedUser: { select: { id: true, firstName: true, lastName: true } },
        lines: { orderBy: { sortOrder: "asc" } },
        _count: { select: { lines: true } },
      },
    });
    return toCursorPage(rows, query.limit);
  }

  async createPickingList(organizationId: string, actorId: string, input: z.infer<typeof createPickingListSchema>) {
    const products = await this.db.product.findMany({
      where: { organizationId, id: { in: input.lines.map((l) => l.productId) }, deletedAt: null },
      select: { id: true, code: true, name: true },
    });
    const map = new Map(products.map((p) => [p.id, p]));
    if (map.size !== new Set(input.lines.map((l) => l.productId)).size) {
      throw new ValidationFailedError({ lines: ["Select valid products for picking list lines"] });
    }

    return this.db.$transaction(async (tx) => {
      const pickingNumber = await allocateDocumentNumberIn(tx, organizationId, "PICKING_LIST");
      return tx.pickingList.create({
        data: {
          organizationId,
          pickingNumber,
          salesOrderId: input.salesOrderId ?? null,
          customerId: input.customerId ?? null,
          assignedUserId: input.assignedUserId ?? null,
          pickDate: new Date(`${input.pickDate ?? today()}T00:00:00.000Z`),
          location: input.location ?? "MAIN",
          notes: input.notes ?? null,
          status: "DRAFT",
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: input.lines.map((line, index) => {
              const prod = map.get(line.productId)!;
              return {
                organizationId,
                productId: line.productId,
                productCode: prod.code,
                productName: prod.name,
                requestedQty: line.requestedQty,
                pickedQty: line.pickedQty ?? "0",
                binLocation: line.binLocation ?? null,
                sortOrder: index,
              };
            }),
          },
        },
        include: {
          customer: { select: { id: true, displayName: true } },
          salesOrder: { select: { id: true, salesOrderNumber: true } },
          lines: { orderBy: { sortOrder: "asc" } },
        },
      });
    });
  }

  async updatePickingStatus(
    organizationId: string,
    actorId: string,
    id: string,
    status: "DRAFT" | "PICKING" | "PACKED" | "COMPLETED" | "CANCELLED",
  ) {
    const existing = await this.db.pickingList.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError("Picking list not found");

    return this.db.$transaction(async (tx) => {
      if (status === "COMPLETED") {
        const lines = await tx.pickingListLine.findMany({ where: { pickingListId: id } });
        for (const line of lines) {
          if (Number(line.pickedQty) === 0) {
            await tx.pickingListLine.update({
              where: { id: line.id },
              data: { pickedQty: line.requestedQty },
            });
          }
        }
      }
      return tx.pickingList.update({
        where: { id },
        data: {
          status,
          ...(status === "COMPLETED" ? { completedAt: new Date() } : {}),
          updatedById: actorId,
        },
        include: {
          customer: { select: { id: true, displayName: true } },
          salesOrder: { select: { id: true, salesOrderNumber: true } },
          lines: { orderBy: { sortOrder: "asc" } },
        },
      });
    });
  }

  async listCountSheets(organizationId: string, query: z.infer<typeof opsListQuerySchema>) {
    const where: Prisma.InventoryCountSheetWhereInput = {
      organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.location ? { location: query.location } : {}),
      ...(query.q
        ? {
            OR: [
              { sheetNumber: { contains: query.q, mode: "insensitive" } },
              { location: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const decoded = query.cursor ? decodeCursor(query.cursor) : null;
    const rows = await this.db.inventoryCountSheet.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, query.order)] } : where,
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      take: query.limit + 1,
      include: {
        lines: { orderBy: { sortOrder: "asc" } },
        _count: { select: { lines: true } },
      },
    });
    return toCursorPage(rows, query.limit);
  }

  async createCountSheet(organizationId: string, actorId: string, input: z.infer<typeof createCountSheetSchema>) {
    const location = input.location ?? "MAIN";
    const productIds = input.lines.map((l) => l.productId);
    const [products, balances] = await Promise.all([
      this.db.product.findMany({
        where: { organizationId, id: { in: productIds }, deletedAt: null },
        select: { id: true, code: true, name: true },
      }),
      this.db.inventoryBalance.findMany({
        where: { organizationId, location, productId: { in: productIds } },
        select: { productId: true, quantity: true },
      }),
    ]);
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const balMap = new Map(balances.map((b) => [b.productId, b.quantity]));
    if (prodMap.size !== new Set(productIds).size) {
      throw new ValidationFailedError({ lines: ["Select valid active products for count lines"] });
    }

    return this.db.$transaction(async (tx) => {
      const sheetNumber = await allocateDocumentNumberIn(tx, organizationId, "INVENTORY_COUNT_SHEET");
      return tx.inventoryCountSheet.create({
        data: {
          organizationId,
          sheetNumber,
          countDate: new Date(`${input.countDate ?? today()}T00:00:00.000Z`),
          location,
          notes: input.notes ?? null,
          status: "DRAFT",
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: input.lines.map((line, index) => {
              const prod = prodMap.get(line.productId)!;
              const sys = new Prisma.Decimal(balMap.get(line.productId) ?? 0);
              const counted = new Prisma.Decimal(line.countedQty);
              const variance = counted.sub(sys);
              return {
                organizationId,
                productId: line.productId,
                productCode: prod.code,
                productName: prod.name,
                systemQty: sys,
                countedQty: counted,
                varianceQty: variance,
                notes: line.notes ?? null,
                sortOrder: index,
              };
            }),
          },
        },
        include: { lines: { orderBy: { sortOrder: "asc" } } },
      });
    });
  }

  async postCountSheet(organizationId: string, actorId: string, id: string) {
    return this.db.$transaction(async (tx) => {
      const sheet = await tx.inventoryCountSheet.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: { lines: { orderBy: { sortOrder: "asc" } } },
      });
      if (!sheet) throw new NotFoundError("Inventory count sheet not found");
      if (sheet.status !== "DRAFT") {
        throw new ConflictError("Only draft inventory count sheets can be posted");
      }

      for (const line of sheet.lines) {
        const balance = await tx.inventoryBalance.findUnique({
          where: {
            organizationId_productId_location: {
              organizationId,
              productId: line.productId,
              location: sheet.location,
            },
          },
          select: { quantity: true, averageCost: true },
        });
        const currentQty = balance?.quantity ?? new Prisma.Decimal(0);
        const avgCost = balance?.averageCost ?? new Prisma.Decimal(0);
        const diff = new Prisma.Decimal(line.countedQty).sub(currentQty);
        if (diff.eq(0)) continue;

        await tx.inventoryBalance.upsert({
          where: {
            organizationId_productId_location: {
              organizationId,
              productId: line.productId,
              location: sheet.location,
            },
          },
          update: { quantity: line.countedQty },
          create: {
            organizationId,
            productId: line.productId,
            location: sheet.location,
            quantity: line.countedQty,
            averageCost: avgCost,
          },
        });

        await tx.inventoryMovement.create({
          data: {
            organizationId,
            productId: line.productId,
            movementType: diff.gt(0) ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
            quantity: diff,
            unitCost: avgCost,
            location: sheet.location,
            referenceType: "INVENTORY_COUNT_SHEET",
            referenceId: sheet.id,
            balanceAfter: line.countedQty,
            createdById: actorId,
          },
        });
      }

      return tx.inventoryCountSheet.update({
        where: { id: sheet.id },
        data: { status: "POSTED", postedAt: new Date(), updatedById: actorId },
        include: { lines: { orderBy: { sortOrder: "asc" } } },
      });
    });
  }
}
