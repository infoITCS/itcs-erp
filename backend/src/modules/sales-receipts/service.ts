import { Prisma } from "@prisma/client";
import { NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { computeDocumentMoney, computeLineMoney, today } from "../../common/sales/totals";
import type { AuditLogsService } from "../audit-logs/service";
import type { RequestMeta } from "../auth/types";
import type { SalesReceiptLineWriteData, SalesReceiptsRepository } from "./repository";
import { SALES_RECEIPTS_MODULE } from "./types";
import type { CreateSalesReceiptInput, SalesReceiptListQuery, UpdateSalesReceiptInput } from "./validation";

export class SalesReceiptsService {
  constructor(
    private readonly repository: SalesReceiptsRepository,
    private readonly audit: AuditLogsService,
  ) {}

  list(organizationId: string, query: SalesReceiptListQuery) {
    return this.repository.list(
      {
        organizationId,
        q: query.q,
        status: query.status,
        method: query.method,
        customerId: query.customerId,
        projectId: query.projectId,
        from: query.from,
        to: query.to,
        includeDeleted: query.includeDeleted,
      },
      query.limit,
      query.order,
      query.cursor,
    );
  }

  async get(organizationId: string, id: string) {
    const receipt = await this.repository.findById(organizationId, id);
    if (!receipt) {
      throw new NotFoundError("Sales receipt not found");
    }
    return receipt;
  }

  formOptions(organizationId: string) {
    return this.repository.formOptions(organizationId);
  }

  async create(organizationId: string, actorId: string, input: CreateSalesReceiptInput, meta: RequestMeta) {
    const ctx = await this.repository.lookupContext(organizationId, input.customerId, input.currencyCode);
    if (!ctx.customer) {
      throw new ValidationFailedError({ customerId: ["Select an active customer"] });
    }

    const pricesIncludeTax = ctx.customer.pricesIncludeTax ?? false;
    const computedLines = input.lines.map((line, index) => {
      const money = computeLineMoney({
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountPercent: line.discountPercent,
        taxRate: line.taxRate,
        pricesIncludeTax,
      });
      return {
        productId: line.productId ?? null,
        productCode: line.productCode ?? null,
        productName: line.productName ?? line.description ?? "Item",
        description: line.description ?? null,
        unitOfMeasure: line.unitOfMeasure ?? null,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountPercent: line.discountPercent ?? "0",
        taxCodeId: line.taxCodeId ?? null,
        taxCode: null,
        taxRate: line.taxRate ?? "0",
        lineSubtotal: money.lineSubtotal,
        lineDiscount: money.lineDiscount,
        lineTax: money.lineTax,
        lineTotal: money.lineTotal,
        sortOrder: index,
      };
    });
    const totals = computeDocumentMoney(computedLines);

    const receipt = await this.repository.create(organizationId, actorId, {
      customerId: input.customerId,
      projectId: input.projectId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      receiptDate: input.receiptDate ?? today(),
      method: input.method,
      reference: input.reference ?? null,
      currencyCode: ctx.effectiveCurrency,
      exchangeRateToBase: "1",
      baseCurrencyCode: ctx.baseCurrencyCode,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      total: totals.total,
      totalBase: new Prisma.Decimal(totals.total).toFixed(4),
      notes: input.notes ?? null,
      lines: computedLines,
    });

    await this.audit.record({
      organizationId,
      userId: actorId,
      module: SALES_RECEIPTS_MODULE,
      action: "sales-receipts.created",
      entityType: "sales_receipt",
      entityId: receipt.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { receiptNumber: receipt.receiptNumber, total: receipt.total.toString() },
    });

    return receipt;
  }

  async update(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateSalesReceiptInput,
    meta: RequestMeta,
  ) {
    const existing = await this.get(organizationId, id);
    const customerId = input.customerId ?? existing.customerId;
    const ctx = await this.repository.lookupContext(
      organizationId,
      customerId,
      input.currencyCode ?? existing.currencyCode,
    );
    if (!ctx.customer) {
      throw new ValidationFailedError({ customerId: ["Select an active customer"] });
    }

    let linesData: SalesReceiptLineWriteData[] | undefined;

    let totals: ReturnType<typeof computeDocumentMoney> | undefined;
    if (input.lines) {
      const pricesIncludeTax = ctx.customer.pricesIncludeTax ?? false;
      linesData = input.lines.map((line, index) => {
        const money = computeLineMoney({
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountPercent: line.discountPercent,
          taxRate: line.taxRate,
          pricesIncludeTax,
        });
        return {
          productId: line.productId ?? null,
          productCode: line.productCode ?? null,
          productName: line.productName ?? line.description ?? "Item",
          description: line.description ?? null,
          unitOfMeasure: line.unitOfMeasure ?? null,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountPercent: line.discountPercent ?? "0",
          taxCodeId: line.taxCodeId ?? null,
          taxCode: null,
          taxRate: line.taxRate ?? "0",
          lineSubtotal: money.lineSubtotal,
          lineDiscount: money.lineDiscount,
          lineTax: money.lineTax,
          lineTotal: money.lineTotal,
          sortOrder: index,
        };
      });
      totals = computeDocumentMoney(linesData);
    }

    const updated = await this.repository.update(organizationId, id, actorId, {
      ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
      ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
      ...(input.bankAccountId !== undefined ? { bankAccountId: input.bankAccountId } : {}),
      ...(input.receiptDate !== undefined ? { receiptDate: input.receiptDate } : {}),
      ...(input.method !== undefined ? { method: input.method } : {}),
      ...(input.reference !== undefined ? { reference: input.reference } : {}),
      ...(input.currencyCode !== undefined ? { currencyCode: ctx.effectiveCurrency } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(totals
        ? {
            subtotal: totals.subtotal,
            discountTotal: totals.discountTotal,
            taxTotal: totals.taxTotal,
            total: totals.total,
            totalBase: totals.total,
          }
        : {}),
      ...(linesData ? { lines: linesData } : {}),
    });

    if (!updated) {
      throw new NotFoundError("Sales receipt not found");
    }

    await this.audit.record({
      organizationId,
      userId: actorId,
      module: SALES_RECEIPTS_MODULE,
      action: "sales-receipts.updated",
      entityType: "sales_receipt",
      entityId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { receiptNumber: updated.receiptNumber },
    });

    return updated;
  }

  async post(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const posted = await this.repository.post(organizationId, id, actorId);
    if (!posted) {
      throw new NotFoundError("Sales receipt not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: SALES_RECEIPTS_MODULE,
      action: "sales-receipts.posted",
      entityType: "sales_receipt",
      entityId: posted.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { receiptNumber: posted.receiptNumber, journalEntryId: posted.journalEntryId },
    });
    return posted;
  }

  async voidReceipt(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const voided = await this.repository.voidReceipt(organizationId, id, actorId);
    if (!voided) {
      throw new NotFoundError("Sales receipt not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: SALES_RECEIPTS_MODULE,
      action: "sales-receipts.voided",
      entityType: "sales_receipt",
      entityId: voided.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { receiptNumber: voided.receiptNumber },
    });
    return voided;
  }

  async remove(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const deleted = await this.repository.softDelete(organizationId, id, actorId);
    if (!deleted) {
      throw new NotFoundError("Sales receipt not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: SALES_RECEIPTS_MODULE,
      action: "sales-receipts.deleted",
      entityType: "sales_receipt",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { id };
  }

  async restore(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restore(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Sales receipt not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: SALES_RECEIPTS_MODULE,
      action: "sales-receipts.restored",
      entityType: "sales_receipt",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return restored;
  }

  listAudit(organizationId: string, id: string, limit: number, _order: "asc" | "desc", cursor?: string) {
    return this.audit.list(organizationId, limit, cursor, {
      entityType: "sales_receipt",
      entityId: id,
    });
  }
}
