import { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import { addDays, computeDocumentMoney, computeLineMoney, today } from "../../common/sales/totals";
import type { AuditWriter } from "../audit-logs/types";
import type { RequestMeta } from "../auth/types";
import { computeCurrencySnapshot } from "../opportunities/currency-snapshot";
import type {
  DecimalLike,
  ExpenseLineWriteData,
  ExpensePostingLine,
  ExpenseRow,
  ExpensesRepository,
} from "./repository";
import {
  DEFAULT_EXPENSE_ACCOUNT,
  DEFAULT_LIABILITY_ACCOUNT,
  EXPENSES_MODULE,
  EXPENSE_PAYMENT_METHODS,
  EXPENSE_PAYMENT_METHOD_LABELS,
  EXPENSE_PAYMENT_STATUSES,
  EXPENSE_PAYMENT_STATUS_LABELS,
  EXPENSE_PAYMENT_STATUS_TRANSITIONS,
  EXPENSE_STATUSES,
  EXPENSE_STATUS_LABELS,
  EXPENSE_STATUS_TRANSITIONS,
  assertExpensePaymentTransition,
  assertExpenseTransition,
  expensePaymentStatusFromAmount,
  statusOptions,
  transitionOptions,
} from "./types";

import type {
  ChangeExpenseStatusInput,
  CreateExpenseInput,
  ExpenseAttachmentInput,
  ExpenseLineInput,
  ExpenseListQuery,
  RecordPaymentInput,
  ReconcileExpenseInput,
  UpdateExpenseInput,
} from "./validation";

type PermissionSet = string[];

function decimal(value: DecimalLike | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) {
    return new Prisma.Decimal(0);
  }
  return new Prisma.Decimal(value.toString());
}

function resolveNullable<T>(incoming: T | null | undefined, current: T | null): T | null {
  return incoming === undefined ? current : incoming;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isString(value: string | null | undefined): value is string {
  return typeof value === "string";
}

function canSeeDeleted(permissions: PermissionSet): boolean {
  return permissions.includes("expenses:delete") || permissions.includes("expenses:restore");
}

export class ExpensesService {
  constructor(
    private readonly repository: ExpensesRepository,
    private readonly audit?: AuditWriter,
  ) {}

  async listExpenses(organizationId: string, query: ExpenseListQuery, permissions: PermissionSet = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listExpenses(organizationId, query);
  }

  async formOptions(organizationId: string) {
    const options = await this.repository.formOptions(organizationId);
    return {
      ...options,
      statuses: statusOptions(EXPENSE_STATUSES, EXPENSE_STATUS_LABELS),
      statusTransitions: transitionOptions(EXPENSE_STATUS_TRANSITIONS, EXPENSE_STATUSES),
      paymentStatuses: statusOptions(EXPENSE_PAYMENT_STATUSES, EXPENSE_PAYMENT_STATUS_LABELS),
      paymentStatusTransitions: transitionOptions(EXPENSE_PAYMENT_STATUS_TRANSITIONS, EXPENSE_PAYMENT_STATUSES),
      paymentMethods: EXPENSE_PAYMENT_METHODS.map((method) => ({
        value: method,
        label: EXPENSE_PAYMENT_METHOD_LABELS[method],
      })),
    };
  }

  async getExpense(organizationId: string, id: string) {
    const expense = await this.repository.findExpense(organizationId, id);
    if (!expense) {
      throw new NotFoundError("Expense not found");
    }
    const journalEntry = await this.repository.findJournalForExpense(organizationId, id);
    return { ...expense, journalEntry };
  }

  async createExpense(
    organizationId: string,
    actorId: string,
    input: CreateExpenseInput,
    meta: RequestMeta,
  ) {
    const employeeId = input.employeeId ?? input.ownerUserId ?? actorId;
    await this.requireEmployee(organizationId, employeeId);
    const vendor = input.vendorId ? await this.requireVendor(organizationId, input.vendorId) : null;
    if (input.categoryId ?? input.accountingCategoryId) {
      await this.requireCategory(organizationId, (input.categoryId ?? input.accountingCategoryId) as string);
    }
    if (input.paymentTermId) {
      await this.requirePaymentTerm(organizationId, input.paymentTermId);
    }

    const expenseDate = input.expenseDate ?? today();
    const dueDate = input.dueDate ?? (input.paymentTermId
      ? addDays(expenseDate, (await this.requirePaymentTerm(organizationId, input.paymentTermId)).dueDays ?? 0)
      : null);
    if (dueDate && dueDate < expenseDate) {
      throw new ValidationFailedError({ dueDate: ["The due date cannot be before the expense date"] });
    }
    if (input.paymentDate && input.paymentDate < expenseDate) {
      throw new ValidationFailedError({ paymentDate: ["The payment date cannot be before the expense date"] });
    }

    const currencyCode = input.currencyCode ?? vendor?.currencyCode ?? (await this.baseCurrency(organizationId));
    await this.requireCurrency(currencyCode);
    const lines = await this.buildLines(organizationId, input.lines);
    const money = computeDocumentMoney(lines);
    if (decimal(money.total).lte(0)) {
      throw new ValidationFailedError({ lines: ["The expense total must be greater than zero"] });
    }
    const snapshot = await this.computeSnapshot(organizationId, money.total, currencyCode, expenseDate);

    const expense = await this.repository.createExpense(organizationId, actorId, {
      employeeId,
      vendorId: vendor?.id ?? null,
      categoryId: input.categoryId ?? input.accountingCategoryId ?? null,
      expenseDate,
      paymentDate: input.paymentDate ?? input.paidDate ?? null,
      dueDate,
      merchant: input.merchant ?? input.payee ?? "",
      description: input.description ?? input.notes ?? null,
      currencyCode,
      exchangeRateToBase: input.exchangeRateToBase ?? snapshot.exchangeRateToBase,
      baseCurrencyCode: input.baseCurrencyCode ?? snapshot.baseCurrencyCode,
      paymentTermId: input.paymentTermId ?? null,
      paymentMethod: input.paymentMethod ?? null,
      paymentStatus: input.paymentStatus ?? "UNPAID",
      reconciliationReference: input.reconciliationReference ?? null,
      subtotal: money.subtotal,
      discountTotal: money.discountTotal,
      taxTotal: money.taxTotal,
      total: money.total,
      totalBase: snapshot.estimatedValueBase,
      amountPaid: "0",
      lines,
      attachments: input.attachments ?? [],
    });
    if (!expense) {
      throw new NotFoundError("Expense not found");
    }

    await this.record(organizationId, actorId, "expenses.expense.created", expense.id, meta, {
      expenseId: expense.id,
      expenseNumber: expense.expenseNumber,
      employeeId: expense.employeeId,
      status: expense.status,
      total: expense.total.toString(),
    });
    return expense;
  }

  async updateExpense(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateExpenseInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getExpense(organizationId, id);
    if (existing.status !== "DRAFT" && existing.status !== "SUBMITTED") {
      throw new ValidationFailedError({ status: ["Only a draft or submitted expense can be edited"] });
    }
    if (decimal(existing.amountPaid).gt(0)) {
      throw new ValidationFailedError({ status: ["An expense with payments cannot be edited"] });
    }

    const employeeId = input.employeeId ?? input.ownerUserId ?? existing.employeeId;
    await this.requireEmployee(organizationId, employeeId);
    const vendorId = resolveNullable(input.vendorId, existing.vendorId);
    const vendor = vendorId ? await this.requireVendor(organizationId, vendorId) : null;
    const categoryId = resolveNullable(input.categoryId ?? input.accountingCategoryId, existing.categoryId);
    if (categoryId) {
      await this.requireCategory(organizationId, categoryId);
    }

    const expenseDate = input.expenseDate ?? existing.expenseDate.toISOString().slice(0, 10);
    const dueDate = resolveNullable(input.dueDate, existing.dueDate ? existing.dueDate.toISOString().slice(0, 10) : null);
    if (dueDate && dueDate < expenseDate) {
      throw new ValidationFailedError({ dueDate: ["The due date cannot be before the expense date"] });
    }
    const paymentDate = resolveNullable(
      input.paymentDate ?? input.paidDate,
      existing.paymentDate ? existing.paymentDate.toISOString().slice(0, 10) : null,
    );
    if (paymentDate && paymentDate < expenseDate) {
      throw new ValidationFailedError({ paymentDate: ["The payment date cannot be before the expense date"] });
    }

    const paymentTermId = resolveNullable(input.paymentTermId, existing.paymentTermId);
    if (paymentTermId) {
      await this.requirePaymentTerm(organizationId, paymentTermId);
    }
    const currencyCode = input.currencyCode ?? existing.currencyCode;
    await this.requireCurrency(currencyCode);

    const lines = await this.buildLines(
      organizationId,
      input.lines ?? existing.lines.map((line) => this.lineToInput(line)),
    );
    const money = computeDocumentMoney(lines);
    if (decimal(money.total).lte(0)) {
      throw new ValidationFailedError({ lines: ["The expense total must be greater than zero"] });
    }
    const snapshot = await this.computeSnapshot(organizationId, money.total, currencyCode, expenseDate);

    const updated = await this.repository.updateExpense(organizationId, id, actorId, {
      employeeId,
      vendorId: vendor?.id ?? null,
      categoryId,
      expenseDate,
      paymentDate,
      dueDate,
      merchant: input.merchant ?? input.payee ?? existing.merchant,
      description: resolveNullable(input.description ?? input.notes, existing.description),
      currencyCode,
      exchangeRateToBase: snapshot.exchangeRateToBase,
      baseCurrencyCode: snapshot.baseCurrencyCode,
      paymentTermId,
      paymentMethod: resolveNullable(
        input.paymentMethod,
        (existing.paymentMethod as (typeof EXPENSE_PAYMENT_METHODS)[number] | null) ?? null,
      ),
      paymentStatus: existing.paymentStatus,
      reconciliationReference: resolveNullable(input.reconciliationReference, existing.reconciliationReference),
      subtotal: money.subtotal,
      discountTotal: money.discountTotal,
      taxTotal: money.taxTotal,
      total: money.total,
      totalBase: snapshot.estimatedValueBase,
      amountPaid: existing.amountPaid.toString(),
      lines,
    });
    if (!updated) {
      throw new NotFoundError("Expense not found");
    }

    await this.record(organizationId, actorId, "expenses.expense.updated", id, meta, {
      expenseId: id,
      fields: Object.keys(input),
    });
    return updated;
  }

  async changeExpenseStatus(
    organizationId: string,
    actorId: string,
    id: string,
    input: ChangeExpenseStatusInput,
    meta: RequestMeta,
    permissions: PermissionSet = [],
  ) {
    const existing = await this.getExpense(organizationId, id);
    assertExpenseTransition(existing.status, input.status);
    if (
      (input.status === "APPROVED" || input.status === "POSTED" || input.status === "VOID") &&
      permissions.length > 0 &&
      !permissions.some((permission) =>
        ["expenses:approve", "expenses:post", "expenses:pay", "expenses:update"].includes(permission),
      )
    ) {
      throw new ForbiddenError();
    }
    if (input.status === "POSTED") {
      return this.postExpense(organizationId, actorId, id, meta);
    }
    if (input.status === "VOID" && decimal(existing.amountPaid).gt(0)) {
      throw new ValidationFailedError({ status: ["An expense with payments cannot be voided"] });
    }

    const changed = await this.repository.changeStatus(organizationId, id, actorId, input.status);
    if (!changed) {
      throw new NotFoundError("Expense not found");
    }

    await this.record(
      organizationId,
      actorId,
      "expenses.expense.status.changed",
      id,
      meta,
      {
        expenseId: id,
        expenseNumber: existing.expenseNumber,
        status: input.status,
        ...(input.reason ? { reason: input.reason } : {}),
      },
      { status: existing.status },
    );
    return this.getExpense(organizationId, id);
  }

  async recordPayment(
    organizationId: string,
    actorId: string,
    id: string,
    input: RecordPaymentInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getExpense(organizationId, id);
    if (existing.status === "VOID" || existing.status === "REJECTED") {
      throw new ValidationFailedError({ status: ["Payments cannot be recorded for this expense"] });
    }
    if (decimal(input.amount).lte(0)) {
      throw new ValidationFailedError({ amount: ["Enter an amount greater than zero"] });
    }
    const amountPaid = decimal(existing.amountPaid).add(decimal(input.amount));
    if (amountPaid.gt(decimal(existing.total))) {
      throw new ValidationFailedError({
        amount: [`The payment cannot exceed the outstanding balance of ${decimal(existing.total).sub(decimal(existing.amountPaid)).toFixed(4)}`],
      });
    }
    const next = expensePaymentStatusFromAmount(amountPaid, existing.total);
    assertExpensePaymentTransition(existing.paymentStatus, next);

    const updated = await this.repository.recordPayment(organizationId, id, actorId, {
      amountPaid: amountPaid.toFixed(4),
      paymentStatus: next,
      paymentDate: input.paymentDate ?? today(),
      paymentMethod: input.paymentMethod ?? (existing.paymentMethod ?? undefined),
      reference: input.reference ?? null,
    });
    if (!updated) {
      throw new NotFoundError("Expense not found");
    }

    await this.record(organizationId, actorId, "expenses.expense.payment.recorded", id, meta, {
      expenseId: id,
      amount: input.amount,
      amountPaid: amountPaid.toFixed(4),
      paymentStatus: next,
    });
    return this.getExpense(organizationId, id);
  }

  async reconcileExpense(
    organizationId: string,
    actorId: string,
    id: string,
    input: ReconcileExpenseInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getExpense(organizationId, id);
    if (existing.paymentStatus !== "PAID" && existing.paymentStatus !== "PARTIALLY_PAID") {
      throw new ValidationFailedError({
        paymentStatus: ["Only a paid or partially paid expense can be reconciled"],
      });
    }
    assertExpensePaymentTransition(existing.paymentStatus, "RECONCILED");
    const reference = (input.reference ?? input.reconciliationReference) as string;
    const reconciledAt = input.reconciledAt ?? new Date().toISOString();
    const updated = await this.repository.reconcile(organizationId, id, actorId, { reference, reconciledAt });
    if (!updated) {
      throw new NotFoundError("Expense not found");
    }

    await this.record(organizationId, actorId, "expenses.expense.reconciled", id, meta, {
      expenseId: id,
      reference,
      reconciledAt,
    });
    return this.getExpense(organizationId, id);
  }

  async addAttachment(
    organizationId: string,
    actorId: string,
    id: string,
    input: ExpenseAttachmentInput,
    meta: RequestMeta,
  ) {
    await this.getExpense(organizationId, id);
    const attachment = await this.repository.addAttachment(organizationId, id, actorId, input);
    await this.record(organizationId, actorId, "expenses.expense.attachment.added", id, meta, {
      expenseId: id,
      attachmentId: attachment.id,
      fileName: attachment.fileName,
    });
    return attachment;
  }

  async removeAttachment(
    organizationId: string,
    actorId: string,
    id: string,
    attachmentId: string,
    meta: RequestMeta,
  ) {
    await this.getExpense(organizationId, id);
    const removed = await this.repository.removeAttachment(organizationId, id, attachmentId);
    if (!removed) {
      throw new NotFoundError("Expense attachment not found");
    }
    await this.record(organizationId, actorId, "expenses.expense.attachment.removed", id, meta, {
      expenseId: id,
      attachmentId,
    });
    return { id: attachmentId, deletedAt: new Date().toISOString() };
  }

  async deleteExpense(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getExpense(organizationId, id);
    if (existing.status !== "DRAFT" && existing.status !== "SUBMITTED") {
      throw new ValidationFailedError({ status: ["Only a draft or submitted expense can be deleted"] });
    }
    if (decimal(existing.amountPaid).gt(0)) {
      throw new ValidationFailedError({ status: ["An expense with payments cannot be deleted"] });
    }
    const removed = await this.repository.softDelete(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Expense not found");
    }
    await this.record(organizationId, actorId, "expenses.expense.deleted", id, meta, {
      expenseId: id,
      expenseNumber: existing.expenseNumber,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreExpense(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restore(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted expense not found");
    }
    await this.record(organizationId, actorId, "expenses.expense.restored", id, meta, { expenseId: id });
    return this.getExpense(organizationId, id);
  }

  async postExpense(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const expense = await this.getExpense(organizationId, id);
    assertExpenseTransition(expense.status, "POSTED");
    if (expense.journalEntryId || expense.journalEntry) {
      throw new ValidationFailedError({ status: ["This expense has already been posted"] });
    }
    if (expense.lines.length === 0) {
      throw new ValidationFailedError({ lines: ["An expense requires at least one line"] });
    }

    const partnerType = expense.vendorId ? "PAYABLE" : "EMPLOYEE";
    const partnerId = expense.vendorId ?? expense.employeeId;
    const accountGroups = new Map<string, Prisma.Decimal>();
    for (const line of expense.lines) {
      const accountCode = line.expenseAccount ?? DEFAULT_EXPENSE_ACCOUNT;
      accountGroups.set(accountCode, (accountGroups.get(accountCode) ?? new Prisma.Decimal(0)).add(decimal(line.lineTotal)));
    }
    const postingLines: ExpensePostingLine[] = [...accountGroups.entries()].map(([accountCode, amount], index) => ({
      accountCode,
      accountName: accountCode,
      costCenter: null,
      projectCode: null,
      partnerType,
      partnerId,
      description: `${partnerType} expense posting`,
      debit: amount.toFixed(4),
      credit: "0.0000",
      position: index,
    }));
    postingLines.push({
      accountCode: DEFAULT_LIABILITY_ACCOUNT,
      accountName: DEFAULT_LIABILITY_ACCOUNT,
      costCenter: null,
      projectCode: null,
      partnerType,
      partnerId,
      description: `${partnerType} payable`,
      debit: "0.0000",
      credit: decimal(expense.total).toFixed(4),
      position: postingLines.length,
    });
    const totalDebit = postingLines.reduce((sum, line) => sum.add(decimal(line.debit)), new Prisma.Decimal(0));
    const totalCredit = postingLines.reduce((sum, line) => sum.add(decimal(line.credit)), new Prisma.Decimal(0));
    if (!totalDebit.eq(totalCredit) || !totalCredit.eq(decimal(expense.total))) {
      throw new ValidationFailedError({ lines: ["The journal lines must balance to the expense total"] });
    }

    const posted = await this.repository.postExpenseToJournal(organizationId, id, actorId, {
      status: "POSTED",
      entryDate: expense.expenseDate.toISOString().slice(0, 10),
      description: expense.description,
      currencyCode: expense.currencyCode,
      exchangeRateToBase: expense.exchangeRateToBase?.toString() ?? null,
      baseCurrencyCode: expense.baseCurrencyCode,
      totalDebit: totalDebit.toFixed(4),
      totalCredit: totalCredit.toFixed(4),
      lines: postingLines,
    });
    if (!posted) {
      throw new ValidationFailedError({ status: ["This expense cannot be posted"] });
    }

    await this.record(organizationId, actorId, "expenses.expense.posted", id, meta, {
      expenseId: id,
      expenseNumber: expense.expenseNumber,
      journalEntryId: posted.journalEntry?.id ?? null,
      journalNumber: posted.journalEntry?.journalNumber ?? null,
      status: "POSTED",
    });
    return posted;
  }

  private async buildLines(organizationId: string, input: ExpenseLineInput[]): Promise<ExpenseLineWriteData[]> {
    const productIds = unique(input.flatMap((line) => (line.productId ? [line.productId] : [])));
    const customerIds = unique(input.flatMap((line) => (line.customerId ? [line.customerId] : [])));
    const [products, customers] = await Promise.all([
      this.repository.findProductsByIds(organizationId, productIds),
      this.repository.findCustomersByIds(organizationId, customerIds),
    ]);
    const productMap = new Map(products.map((product) => [product.id, product]));
    const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
    const taxIds = unique(
      input.flatMap((line) => [
        ...(line.taxCodeId ? [line.taxCodeId] : []),
        ...(line.productId ? [productMap.get(line.productId)?.taxCodeId].filter(isString) : []),
      ]),
    );
    const taxCodes = await this.repository.findTaxCodesByIds(organizationId, taxIds);
    const taxMap = new Map(taxCodes.map((taxCode) => [taxCode.id, taxCode]));

    return input.map((line, index) => {
      const product = line.productId ? productMap.get(line.productId) : undefined;
      if (line.productId && !product) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: choose a valid product`] });
      }
      if (line.customerId && !customerMap.has(line.customerId)) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: choose a valid customer`] });
      }
      const taxCodeId = line.taxCodeId ?? product?.taxCodeId ?? null;
      const taxCode = taxCodeId ? taxMap.get(taxCodeId) : undefined;
      if (taxCodeId && !taxCode) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: choose a valid tax code`] });
      }
      const taxRate = line.taxRate ?? taxCode?.rate.toString() ?? "0";
      const quantity = line.quantity ?? "1";
      const unitPrice = line.unitPrice ?? line.amount ?? "0";
      const money = computeLineMoney({
        quantity,
        unitPrice,
        discountPercent: line.discountPercent ?? "0",
        taxRate,
      });
      if (decimal(money.lineTotal).lte(0)) {
        throw new ValidationFailedError({ lines: [`Line ${index + 1}: the amount must be greater than zero`] });
      }
      return {
        productId: line.productId ?? null,
        categoryId: line.categoryId ?? null,
        lineType: line.lineType ?? "EXPENSE",
        description: line.description,
        expenseDate: line.expenseDate ?? null,
        quantity,
        unitPrice,
        discountPercent: line.discountPercent ?? "0",
        taxCodeId,
        taxCode: taxCode?.code ?? null,
        taxRate,
        amount: money.lineTotal,
        lineSubtotal: money.lineSubtotal,
        lineDiscount: money.lineDiscount,
        lineTax: money.lineTax,
        lineTotal: money.lineTotal,
        receiptUrl: line.receiptUrl ?? null,
        receiptNumber: line.receiptNumber ?? null,
        billable: line.billable ?? false,
        reimbursable: line.reimbursable ?? false,
        customerId: line.customerId ?? null,
        position: line.position ?? index,
        expenseAccount: line.expenseAccount ?? null,
      };
    });
  }

  private lineToInput(line: ExpenseRow["lines"][number]): ExpenseLineInput {
    return {
      productId: line.productId ?? undefined,
      categoryId: line.categoryId ?? undefined,
      lineType: "EXPENSE",
      description: line.description,
      quantity: line.quantity.toString(),
      unitPrice: line.unitPrice.toString(),
      amount: line.amount.toString(),
      discountPercent: line.discountPercent.toString(),
      taxCodeId: line.taxCodeId ?? undefined,
      taxRate: line.taxRate.toString(),
      expenseAccount: line.expenseAccount ?? undefined,
      receiptUrl: line.receiptUrl ?? undefined,
      receiptNumber: line.receiptNumber ?? undefined,
      billable: line.billable,
      reimbursable: line.reimbursable,
      customerId: line.customerId ?? undefined,
      position: line.position,
    };
  }

  private async computeSnapshot(
    organizationId: string,
    total: string,
    currencyCode: string,
    asOf: string,
  ) {
    const organization = await this.repository.findOrganization(organizationId);
    if (!organization) {
      throw new NotFoundError("Organization not found");
    }
    return computeCurrencySnapshot(total, currencyCode, organization.baseCurrencyCode, (base, quote) =>
      this.repository.findExchangeRateValue(organizationId, base, quote, dateOnly(asOf)),
    );
  }

  private async baseCurrency(organizationId: string): Promise<string> {
    const organization = await this.repository.findOrganization(organizationId);
    if (!organization) {
      throw new NotFoundError("Organization not found");
    }
    return organization.baseCurrencyCode;
  }

  private async requireEmployee(organizationId: string, employeeId: string) {
    const employee = await this.repository.findEmployee(organizationId, employeeId);
    if (!employee) {
      throw new ValidationFailedError({ employeeId: ["Choose an active employee in this organization"] });
    }
    return employee;
  }

  private async requireVendor(organizationId: string, vendorId: string) {
    const vendor = await this.repository.findVendor(organizationId, vendorId);
    if (!vendor) {
      throw new ValidationFailedError({ vendorId: ["Choose a valid vendor"] });
    }
    if (vendor.status !== "ACTIVE") {
      throw new ValidationFailedError({ vendorId: ["This vendor is not active"] });
    }
    return vendor;
  }

  private async requireCategory(organizationId: string, categoryId: string) {
    const category = await this.repository.findCategory(organizationId, categoryId);
    if (!category) {
      throw new ValidationFailedError({ categoryId: ["Choose a valid expense category"] });
    }
    return category;
  }

  private async requireCurrency(code: string) {
    if (!(await this.repository.currencyIsActive(code))) {
      throw new ValidationFailedError({ currencyCode: ["Choose an active currency"] });
    }
  }

  private async requirePaymentTerm(organizationId: string, paymentTermId: string) {
    const term = await this.repository.findPaymentTerm(organizationId, paymentTermId);
    if (!term) {
      throw new ValidationFailedError({ paymentTermId: ["Choose an active payment term"] });
    }
    return term;
  }

  private record(
    organizationId: string,
    actorId: string,
    action: string,
    entityId: string,
    meta: RequestMeta,
    newValues: Prisma.InputJsonValue,
    oldValues?: Prisma.InputJsonValue,
  ) {
    if (!this.audit) {
      return Promise.resolve();
    }
    return this.audit.record({
      organizationId,
      userId: actorId,
      action,
      module: EXPENSES_MODULE,
      entityType: "expense",
      entityId,
      oldValues,
      newValues,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}
