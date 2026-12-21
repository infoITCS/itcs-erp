import { Prisma } from "@prisma/client";
import { NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { computeDocumentMoney, computeLineMoney, today } from "../../common/sales/totals";
import type { AuditLogsService } from "../audit-logs/service";
import type { RequestMeta } from "../auth/types";
import type { VendorCreditMemoLineWriteData, VendorCreditMemosRepository } from "./repository";
import { VENDOR_CREDIT_MEMOS_MODULE } from "./types";
import type {
  ApplyVendorCreditMemoInput,
  CreateVendorCreditMemoInput,
  UpdateVendorCreditMemoInput,
  VendorCreditMemoListQuery,
} from "./validation";

export class VendorCreditMemosService {
  constructor(
    private readonly repository: VendorCreditMemosRepository,
    private readonly audit: AuditLogsService,
  ) {}

  list(organizationId: string, query: VendorCreditMemoListQuery) {
    return this.repository.list(
      {
        organizationId,
        q: query.q,
        status: query.status,
        vendorId: query.vendorId,
        vendorBillId: query.vendorBillId,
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
    const memo = await this.repository.findById(organizationId, id);
    if (!memo) {
      throw new NotFoundError("Vendor credit memo not found");
    }
    return memo;
  }

  formOptions(organizationId: string) {
    return this.repository.formOptions(organizationId);
  }

  async create(organizationId: string, actorId: string, input: CreateVendorCreditMemoInput, meta: RequestMeta) {
    const ctx = await this.repository.lookupContext(organizationId, input.vendorId, input.currencyCode);
    if (!ctx.vendor) {
      throw new ValidationFailedError({ vendorId: ["Select an active vendor"] });
    }

    const computedLines: VendorCreditMemoLineWriteData[] = input.lines.map((line, index) => {
      const money = computeLineMoney({
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountPercent: line.discountPercent,
        taxRate: line.taxRate,
        pricesIncludeTax: false,
      });
      return {
        productId: line.productId ?? null,
        productCode: line.productCode ?? null,
        productName: line.productName ?? line.description ?? "Credit item",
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

    const memo = await this.repository.create(organizationId, actorId, {
      vendorId: input.vendorId,
      vendorBillId: input.vendorBillId ?? null,
      creditDate: input.creditDate ?? today(),
      reason: input.reason ?? null,
      vendorReference: input.vendorReference ?? null,
      currencyCode: ctx.effectiveCurrency,
      exchangeRateToBase: "1",
      baseCurrencyCode: ctx.baseCurrencyCode,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      total: totals.total,
      totalBase: new Prisma.Decimal(totals.total).toFixed(4),
      returnInventory: input.returnInventory,
      notes: input.notes ?? null,
      lines: computedLines,
    });

    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.created",
      entityType: "vendor_credit_memo",
      entityId: memo.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: memo.creditMemoNumber, total: memo.total.toString() },
    });

    return memo;
  }

  async update(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateVendorCreditMemoInput,
    meta: RequestMeta,
  ) {
    const existing = await this.get(organizationId, id);
    const vendorId = input.vendorId ?? existing.vendorId;
    const ctx = await this.repository.lookupContext(
      organizationId,
      vendorId,
      input.currencyCode ?? existing.currencyCode,
    );
    if (!ctx.vendor) {
      throw new ValidationFailedError({ vendorId: ["Select an active vendor"] });
    }

    let linesData: VendorCreditMemoLineWriteData[] | undefined;
    let totals: ReturnType<typeof computeDocumentMoney> | undefined;
    if (input.lines) {
      linesData = input.lines.map((line, index) => {
        const money = computeLineMoney({
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountPercent: line.discountPercent,
          taxRate: line.taxRate,
          pricesIncludeTax: false,
        });
        return {
          productId: line.productId ?? null,
          productCode: line.productCode ?? null,
          productName: line.productName ?? line.description ?? "Credit item",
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
      ...(input.vendorId !== undefined ? { vendorId: input.vendorId } : {}),
      ...(input.vendorBillId !== undefined ? { vendorBillId: input.vendorBillId } : {}),
      ...(input.creditDate !== undefined ? { creditDate: input.creditDate } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.vendorReference !== undefined ? { vendorReference: input.vendorReference } : {}),
      ...(input.currencyCode !== undefined ? { currencyCode: ctx.effectiveCurrency } : {}),
      ...(input.returnInventory !== undefined ? { returnInventory: input.returnInventory } : {}),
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
      throw new NotFoundError("Vendor credit memo not found");
    }

    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.updated",
      entityType: "vendor_credit_memo",
      entityId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: updated.creditMemoNumber },
    });

    return updated;
  }

  async post(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const posted = await this.repository.post(organizationId, id, actorId);
    if (!posted) {
      throw new NotFoundError("Vendor credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.posted",
      entityType: "vendor_credit_memo",
      entityId: posted.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: posted.creditMemoNumber, journalEntryId: posted.journalEntryId },
    });
    return posted;
  }

  async applyToBill(
    organizationId: string,
    actorId: string,
    id: string,
    input: ApplyVendorCreditMemoInput,
    meta: RequestMeta,
  ) {
    const applied = await this.repository.applyToBill(organizationId, id, actorId, {
      vendorBillId: input.vendorBillId,
      amount: input.amount,
      appliedDate: input.appliedDate ?? today(),
      notes: input.notes,
    });
    if (!applied) {
      throw new NotFoundError("Vendor credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.applied",
      entityType: "vendor_credit_memo",
      entityId: applied.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: applied.creditMemoNumber, vendorBillId: input.vendorBillId, amount: input.amount },
    });
    return applied;
  }

  async voidMemo(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const voided = await this.repository.voidMemo(organizationId, id, actorId);
    if (!voided) {
      throw new NotFoundError("Vendor credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.voided",
      entityType: "vendor_credit_memo",
      entityId: voided.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: voided.creditMemoNumber },
    });
    return voided;
  }

  async remove(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const deleted = await this.repository.softDelete(organizationId, id, actorId);
    if (!deleted) {
      throw new NotFoundError("Vendor credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.deleted",
      entityType: "vendor_credit_memo",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { id };
  }

  async restore(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restore(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Vendor credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: VENDOR_CREDIT_MEMOS_MODULE,
      action: "vendor-credit-memos.restored",
      entityType: "vendor_credit_memo",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return restored;
  }

  listAudit(organizationId: string, id: string, limit: number, _order: "asc" | "desc", cursor?: string) {
    return this.audit.list(organizationId, limit, cursor, {
      entityType: "vendor_credit_memo",
      entityId: id,
    });
  }
}
