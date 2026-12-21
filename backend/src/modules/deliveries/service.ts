import { NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { today } from "../../common/sales/totals";
import type { DeliveriesRepository } from "./repository";
import type { CreateDeliveryInput, DeliveryListQuery } from "./validation";

export class DeliveriesService {
  constructor(private readonly repository: DeliveriesRepository) {}

  list(organizationId: string, query: DeliveryListQuery) {
    return this.repository.list(
      organizationId,
      {
        q: query.q,
        status: query.status,
        customerId: query.customerId,
        salesOrderId: query.salesOrderId,
      },
      query.limit,
      query.order,
      query.cursor,
    );
  }

  formOptions(organizationId: string) {
    return this.repository.formOptions(organizationId);
  }

  async get(organizationId: string, id: string) {
    const item = await this.repository.findById(organizationId, id);
    if (!item) throw new NotFoundError("Delivery note not found");
    return item;
  }

  async create(organizationId: string, actorId: string, input: CreateDeliveryInput) {
    const products = await this.repository.findProductsByIds(
      organizationId,
      input.lines.map((line) => line.productId),
    );
    const productMap = new Map(products.map((p) => [p.id, p]));
    if (productMap.size !== new Set(input.lines.map((l) => l.productId)).size) {
      throw new ValidationFailedError({ lines: ["Select valid active products for all delivery lines"] });
    }

    return this.repository.create(organizationId, actorId, {
      customerId: input.customerId,
      salesOrderId: input.salesOrderId,
      deliveryDate: input.deliveryDate ?? today(),
      location: input.location ?? "MAIN",
      carrier: input.carrier,
      trackingNumber: input.trackingNumber,
      notes: input.notes,
      lines: input.lines.map((line) => {
        const prod = productMap.get(line.productId)!;
        return {
          productId: line.productId,
          productCode: prod.code,
          productName: prod.name,
          quantity: line.quantity,
          notes: line.notes,
        };
      }),
    });
  }

  async dispatch(organizationId: string, actorId: string, id: string) {
    const dispatched = await this.repository.dispatch(organizationId, id, actorId);
    if (!dispatched) throw new NotFoundError("Delivery note not found");
    return dispatched;
  }

  async markDelivered(organizationId: string, actorId: string, id: string) {
    const delivered = await this.repository.markDelivered(organizationId, id, actorId);
    if (!delivered) throw new NotFoundError("Delivery note not found");
    return delivered;
  }

  async remove(organizationId: string, actorId: string, id: string) {
    const removed = await this.repository.remove(organizationId, id, actorId);
    if (!removed) throw new NotFoundError("Delivery note not found");
    return { id };
  }
}
