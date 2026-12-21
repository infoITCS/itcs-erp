import { Prisma } from "@prisma/client";
import { NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { computeDocumentMoney, computeLineMoney, today } from "../../common/sales/totals";
import type { AuditLogsService } from "../audit-logs/service";
import type { RequestMeta } from "../auth/types";
import type { CreditMemoLineWriteData, CreditMemosRepository } from "./repository";
import { CREDIT_MEMOS_MODULE } from "./types";
import type {
  ApplyCreditMemoInput,
  CreateCreditMemoInput,
  CreditMemoListQuery,
  UpdateCreditMemoInput,
} from "./validation";

export class CreditMemosService {
  constructor(
    private readonly repository: CreditMemosRepository,
    private readonly audit: AuditLogsService,
  ) {}

  list(organizationId: string, query: CreditMemoListQuery) {
    return this.repository.list(
      {
        organizationId,
        q: query.q,
        status: query.status,
        customerId: query.customerId,
        invoiceId: query.invoiceId,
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
    const memo = await this.repository.findById(organizationId, id);
    if (!memo) {
      throw new NotFoundError("Credit memo not found");
    }
    return memo;
  }

  formOptions(organizationId: string) {
    return this.repository.formOptions(organizationId);
  }

  async create(organizationId: string, actorId: string, input: CreateCreditMemoInput, meta: RequestMeta) {
    const ctx = await this.repository.lookupContext(organizationId, input.customerId, input.currencyCode);
    if (!ctx.customer) {
      throw new ValidationFailedError({ customerId: ["Select an active customer"] });
    }

    const pricesIncludeTax = ctx.customer.pricesIncludeTax ?? false;
    const computedLines: CreditMemoLineWriteData[] = input.lines.map((line, index) => {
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
      customerId: input.customerId,
      invoiceId: input.invoiceId ?? null,
      projectId: input.projectId ?? null,
      creditDate: input.creditDate ?? today(),
      reason: input.reason ?? null,
      reference: input.reference ?? null,
      currencyCode: ctx.effectiveCurrency,
      exchangeRateToBase: "1",
      baseCurrencyCode: ctx.baseCurrencyCode,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      total: totals.total,
      totalBase: new Prisma.Decimal(totals.total).toFixed(4),
      restockInventory: input.restockInventory,
      notes: input.notes ?? null,
      lines: computedLines,
    });

    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.created",
      entityType: "credit_memo",
      entityId: memo.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: memo.creditMemoNumber, total: memo.total.toString() },
    });

    return memo;
  }

  async update(organizationId: string, actorId: string, id: string, input: UpdateCreditMemoInput, meta: RequestMeta) {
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

    let linesData: CreditMemoLineWriteData[] | undefined;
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
      ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
      ...(input.invoiceId !== undefined ? { invoiceId: input.invoiceId } : {}),
      ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
      ...(input.creditDate !== undefined ? { creditDate: input.creditDate } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.reference !== undefined ? { reference: input.reference } : {}),
      ...(input.currencyCode !== undefined ? { currencyCode: ctx.effectiveCurrency } : {}),
      ...(input.restockInventory !== undefined ? { restockInventory: input.restockInventory } : {}),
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
      throw new NotFoundError("Credit memo not found");
    }

    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.updated",
      entityType: "credit_memo",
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
      throw new NotFoundError("Credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.posted",
      entityType: "credit_memo",
      entityId: posted.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: posted.creditMemoNumber, journalEntryId: posted.journalEntryId },
    });
    return posted;
  }

  async applyToInvoice(
    organizationId: string,
    actorId: string,
    id: string,
    input: ApplyCreditMemoInput,
    meta: RequestMeta,
  ) {
    const applied = await this.repository.applyToInvoice(organizationId, id, actorId, {
      invoiceId: input.invoiceId,
      amount: input.amount,
      appliedDate: input.appliedDate ?? today(),
      notes: input.notes,
    });
    if (!applied) {
      throw new NotFoundError("Credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.applied",
      entityType: "credit_memo",
      entityId: applied.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      newValues: { creditMemoNumber: applied.creditMemoNumber, invoiceId: input.invoiceId, amount: input.amount },
    });
    return applied;
  }

  async voidMemo(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const voided = await this.repository.voidMemo(organizationId, id, actorId);
    if (!voided) {
      throw new NotFoundError("Credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.voided",
      entityType: "credit_memo",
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
      throw new NotFoundError("Credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.deleted",
      entityType: "credit_memo",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { id };
  }

  async restore(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restore(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Credit memo not found");
    }
    await this.audit.record({
      organizationId,
      userId: actorId,
      module: CREDIT_MEMOS_MODULE,
      action: "credit-memos.restored",
      entityType: "credit_memo",
      entityId: id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return restored;
  }

  listAudit(organizationId: string, id: string, limit: number, _order: "asc" | "desc", cursor?: string) {
    return this.audit.list(organizationId, limit, cursor, {
      entityType: "credit_memo",
      entityId: id,
    });
  }
}
