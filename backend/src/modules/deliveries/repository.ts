import { Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { ConflictError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";
import { applyInventoryMovement } from "../inventory/valuation";

const deliveryListSelect = {
  id: true,
  organizationId: true,
  deliveryNumber: true,
  salesOrderId: true,
  customerId: true,
  deliveryDate: true,
  location: true,
  carrier: true,
  trackingNumber: true,
  notes: true,
  status: true,
  dispatchedAt: true,
  deliveredAt: true,
  createdAt: true,
  customer: { select: { id: true, customerNumber: true, displayName: true } },
  salesOrder: { select: { id: true, salesOrderNumber: true, status: true } },
  _count: { select: { lines: true } },
} satisfies Prisma.DeliveryNoteSelect;

const deliveryDetailSelect = {
  ...deliveryListSelect,
  lines: {
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      productId: true,
      productCode: true,
      productName: true,
      quantity: true,
      notes: true,
      sortOrder: true,
    },
  },
} satisfies Prisma.DeliveryNoteSelect;

export class DeliveriesRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(
    organizationId: string,
    filter: { q?: string; status?: "DRAFT" | "DISPATCHED" | "DELIVERED" | "VOID"; customerId?: string; salesOrderId?: string },
    limit: number,
    order: "asc" | "desc",
    cursor?: string,
  ) {
    const where: Prisma.DeliveryNoteWhereInput = {
      organizationId,
      deletedAt: null,
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.salesOrderId ? { salesOrderId: filter.salesOrderId } : {}),
      ...(filter.q
        ? {
            OR: [
              { deliveryNumber: { contains: filter.q, mode: "insensitive" } },
              { trackingNumber: { contains: filter.q, mode: "insensitive" } },
              { carrier: { contains: filter.q, mode: "insensitive" } },
              { customer: { displayName: { contains: filter.q, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const decoded = cursor ? decodeCursor(cursor) : null;
    const rows = await this.db.deliveryNote.findMany({
      where: decoded ? { AND: [where, cursorFilter(decoded, order)] } : where,
      orderBy: [{ createdAt: order }, { id: order }],
      take: limit + 1,
      select: deliveryListSelect,
    });
    return toCursorPage(rows, limit);
  }

  findById(organizationId: string, id: string) {
    return this.db.deliveryNote.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: deliveryDetailSelect,
    });
  }

  async formOptions(organizationId: string) {
    const [customers, products, salesOrders] = await Promise.all([
      this.db.customer.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { displayName: "asc" },
        select: { id: true, customerNumber: true, displayName: true },
        take: 250,
      }),
      this.db.product.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, code: true, name: true, trackInventory: true },
        take: 300,
      }),
      this.db.salesOrder.findMany({
        where: { organizationId, deletedAt: null, status: { in: ["CONFIRMED", "PROCESSING", "FULFILLED"] } },
        orderBy: { orderDate: "desc" },
        select: {
          id: true,
          salesOrderNumber: true,
          customerId: true,
          lines: {
            orderBy: { sortOrder: "asc" },
            select: { productId: true, productCode: true, productName: true, quantity: true },
          },
        },
        take: 150,
      }),
    ]);

    return { customers, products, salesOrders };
  }

  async create(
    organizationId: string,
    actorId: string,
    data: {
      customerId: string;
      salesOrderId?: string;
      deliveryDate: string;
      location: string;
      carrier?: string;
      trackingNumber?: string;
      notes?: string;
      lines: Array<{ productId: string; productCode: string | null; productName: string; quantity: string; notes?: string }>;
    },
  ) {
    return this.transaction(async (tx) => {
      const deliveryNumber = await allocateDocumentNumberIn(tx, organizationId, "DELIVERY_NOTE");
      return tx.deliveryNote.create({
        data: {
          organizationId,
          deliveryNumber,
          customerId: data.customerId,
          salesOrderId: data.salesOrderId ?? null,
          deliveryDate: new Date(`${data.deliveryDate}T00:00:00.000Z`),
          location: data.location,
          carrier: data.carrier ?? null,
          trackingNumber: data.trackingNumber ?? null,
          notes: data.notes ?? null,
          status: "DRAFT",
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: data.lines.map((line, index) => ({
              organizationId,
              productId: line.productId,
              productCode: line.productCode,
              productName: line.productName,
              quantity: line.quantity,
              notes: line.notes ?? null,
              sortOrder: index,
            })),
          },
        },
        select: deliveryDetailSelect,
      });
    });
  }

  async dispatch(organizationId: string, id: string, actorId: string) {
    return this.transaction(async (tx) => {
      const note = await tx.deliveryNote.findFirst({
        where: { id, organizationId, deletedAt: null },
        include: {
          lines: {
            orderBy: { sortOrder: "asc" },
            include: { product: { select: { id: true, trackInventory: true, allowNegativeStock: true } } },
          },
        },
      });
      if (!note) return null;
      if (note.status !== "DRAFT") {
        throw new ConflictError("Only draft delivery notes can be dispatched");
      }

      for (const line of note.lines) {
        if (!line.product.trackInventory) continue;
        const balance = await tx.inventoryBalance.findUnique({
          where: {
            organizationId_productId_location: {
              organizationId,
              productId: line.productId,
              location: note.location,
            },
          },
          select: { quantity: true, averageCost: true },
        });
        const currentQty = balance?.quantity ?? new Prisma.Decimal(0);
        const avgCost = balance?.averageCost ?? new Prisma.Decimal(0);
        const qty = new Prisma.Decimal(line.quantity);
        if (!line.product.allowNegativeStock && currentQty.lt(qty)) {
          throw new ConflictError(
            `Insufficient stock in ${note.location} for ${line.productName} (available: ${currentQty.toFixed(2)})`,
          );
        }
        const applied = applyInventoryMovement(
          { quantity: currentQty, averageCost: avgCost },
          qty.negated(),
          avgCost,
          line.product.allowNegativeStock,
        );
        await tx.inventoryBalance.upsert({
          where: {
            organizationId_productId_location: {
              organizationId,
              productId: line.productId,
              location: note.location,
            },
          },
          update: { quantity: applied.balanceAfter, averageCost: applied.averageCost },
          create: {
            organizationId,
            productId: line.productId,
            location: note.location,
            quantity: applied.balanceAfter,
            averageCost: applied.averageCost,
          },
        });
        await tx.inventoryMovement.create({
          data: {
            organizationId,
            productId: line.productId,
            movementType: "SALE",
            quantity: qty.negated(),
            unitCost: avgCost,
            location: note.location,
            referenceType: "DELIVERY_NOTE",
            referenceId: note.id,
            balanceAfter: applied.balanceAfter,
            createdById: actorId,
          },
        });
      }

      return tx.deliveryNote.update({
        where: { id: note.id },
        data: { status: "DISPATCHED", dispatchedAt: new Date(), updatedById: actorId },
        select: deliveryDetailSelect,
      });
    });
  }

  async markDelivered(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.deliveryNote.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) return null;
    if (existing.status !== "DISPATCHED") {
      throw new ConflictError("Only dispatched delivery notes can be marked delivered");
    }
    return this.db.deliveryNote.update({
      where: { id },
      data: { status: "DELIVERED", deliveredAt: new Date(), updatedById: actorId },
      select: deliveryDetailSelect,
    });
  }

  async remove(organizationId: string, id: string, actorId: string) {
    const existing = await this.db.deliveryNote.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) return null;
    if (existing.status !== "DRAFT") {
      throw new ConflictError("Only draft delivery notes can be deleted");
    }
    await this.db.deliveryNote.update({
      where: { id },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return existing;
  }

  findProductsByIds(organizationId: string, ids: string[]) {
    return this.db.product.findMany({
      where: { organizationId, id: { in: ids }, deletedAt: null },
      select: { id: true, code: true, name: true },
    });
  }
}
