import { DocumentType, type Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { createdAtRange } from "../../common/pagination/list-query";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";
import type { ExpensePaymentStatusValue, ExpenseStatusValue } from "./types";
import type { ExpenseAttachmentInput, ExpenseListQuery } from "./validation";

export type DecimalLike = string | number | { toString(): string };

interface ModelDelegate {
  findMany(args?: Record<string, unknown>): Promise<unknown[]>;
  findFirst(args?: Record<string, unknown>): Promise<unknown>;
  findUnique(args?: Record<string, unknown>): Promise<unknown>;
  create(args?: Record<string, unknown>): Promise<unknown>;
  createMany(args?: Record<string, unknown>): Promise<unknown>;
  update(args?: Record<string, unknown>): Promise<unknown>;
  updateMany(args?: Record<string, unknown>): Promise<{ count: number }>;
  deleteMany(args?: Record<string, unknown>): Promise<{ count: number }>;
}

interface ExpensesDb {
  expense: ModelDelegate;
  expenseLine: ModelDelegate;
  expenseAttachment: ModelDelegate;
  journalEntry: ModelDelegate;
  journalLine: ModelDelegate;
  user: ModelDelegate;
  vendor: ModelDelegate;
  accountingCategory: ModelDelegate;
  currency: ModelDelegate;
  paymentTerm: ModelDelegate;
  product: ModelDelegate;
  taxCode: ModelDelegate;
  customer: ModelDelegate;
  organization: ModelDelegate;
  exchangeRate: ModelDelegate;
}

interface ExpenseRecord {
  id: string;
  organizationId: string;
  expenseNumber: string;
  ownerUserId: string;
  vendorId: string | null;
  invoiceId: string | null;
  projectId: string | null;
  accountingCategoryId: string | null;
  payee: string;
  notes: string | null;
  status: string;
  paymentStatus: string;
  currencyCode: string;
  expenseDate: Date;
  dueDate: Date | null;
  paidDate: Date | null;
  reconciledAt: Date | null;
  bankReference: string | null;
  reconciliationReference?: string | null;
  exchangeRateToBase: DecimalLike | null;
  baseCurrencyCode: string | null;
  paymentTermId: string | null;
  paymentMethod: string | null;
  subtotal: DecimalLike;
  discountTotal: DecimalLike;
  taxTotal: DecimalLike;
  total: DecimalLike;
  totalBase: DecimalLike | null;
  amountPaid?: DecimalLike;
  journalEntryId?: string | null;
  approvedAt?: Date | null;
  rejectedAt?: Date | null;
  voidedAt?: Date | null;
  createdById: string;
  updatedById: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  lines?: ExpenseLineRecord[];
  attachments?: AttachmentRecord[];
  _count?: { lines?: number; attachments?: number };
  vendor?: NamedReference | null;
  accountingCategory?: NamedReference | null;
  currency?: NamedReference | null;
  paymentTerm?: NamedReference | null;
  owner?: UserReference | null;
}

interface NamedReference {
  id?: string;
  code?: string | null;
  name?: string | null;
  vendorNumber?: string;
  displayName?: string | null;
  status?: string;
  currencyCode?: string;
  paymentTermId?: string | null;
  dueDays?: number;
}

interface UserReference {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

interface ExpenseLineRecord {
  id: string;
  organizationId: string;
  expenseId: string;
  productId: string | null;
  description: string;
  expenseAccount: string | null;
  quantity: DecimalLike;
  unitPrice: DecimalLike;
  discountPercent: DecimalLike;
  taxCodeId: string | null;
  taxCode: string | null;
  taxRate: DecimalLike;
  lineSubtotal: DecimalLike;
  lineDiscount: DecimalLike;
  lineTax: DecimalLike;
  lineTotal: DecimalLike;
  sortOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
}

interface AttachmentRecord {
  id: string;
  organizationId: string;
  expenseId: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedById: string;
  createdAt: Date;
  uploadedBy?: UserReference | null;
}

interface JournalEntryRecord {
  id: string;
  organizationId: string;
  entryNumber: string;
  entryDate: Date;
  sourceType: string;
  sourceId: string;
  description: string | null;
  currencyCode: string;
  status: string;
  debitTotal: DecimalLike;
  creditTotal: DecimalLike;
  postedAt: Date | null;
  createdById: string;
  updatedById: string;
  createdAt: Date;
  updatedAt: Date;
  lines?: Array<{
    id: string;
    journalEntryId: string;
    accountCode: string;
    debit: DecimalLike;
    credit: DecimalLike;
    memo: string | null;
    sortOrder: number;
  }>;
}

export interface ExpenseLineRow {
  id: string;
  organizationId: string;
  expenseId: string;
  productId: string | null;
  categoryId: string | null;
  lineType: string | null;
  description: string;
  expenseDate: Date | null;
  quantity: DecimalLike;
  unitPrice: DecimalLike;
  discountPercent: DecimalLike;
  taxCodeId: string | null;
  taxCode: string | null;
  taxRate: DecimalLike;
  amount: DecimalLike;
  lineSubtotal: DecimalLike;
  lineDiscount: DecimalLike;
  lineTax: DecimalLike;
  lineTotal: DecimalLike;
  receiptUrl: string | null;
  receiptNumber: string | null;
  billable: boolean;
  reimbursable: boolean;
  customerId: string | null;
  position: number;
  sortOrder: number;
  expenseAccount: string | null;
}

export interface ExpenseAttachmentRow {
  id: string;
  organizationId: string;
  expenseId: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  ocrStatus: string | null;
  ocrData: unknown;
  uploadedById: string;
  createdAt: Date;
  uploadedBy?: UserReference | null;
}

export interface ExpenseRow {
  id: string;
  organizationId: string;
  expenseNumber: string;
  reportId: string | null;
  employeeId: string;
  ownerUserId: string;
  vendorId: string | null;
  categoryId: string | null;
  accountingCategoryId: string | null;
  expenseDate: Date;
  paymentDate: Date | null;
  paidDate: Date | null;
  dueDate: Date | null;
  merchant: string;
  payee: string;
  description: string | null;
  notes: string | null;
  status: ExpenseStatusValue;
  currencyCode: string;
  exchangeRateToBase: DecimalLike | null;
  baseCurrencyCode: string | null;
  paymentTermId: string | null;
  paymentMethod: string | null;
  paymentStatus: ExpensePaymentStatusValue;
  reconciliationReference: string | null;
  bankReference: string | null;
  reconciledAt: Date | null;
  subtotal: DecimalLike;
  discountTotal: DecimalLike;
  taxTotal: DecimalLike;
  total: DecimalLike;
  amountPaid: DecimalLike;
  totalBase: DecimalLike | null;
  createdById: string;
  updatedById: string;
  approvedById: string | null;
  postedById: string | null;
  journalEntryId: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  employee?: UserReference | null;
  vendor?: NamedReference | null;
  category?: NamedReference | null;
  currency?: NamedReference | null;
  paymentTerm?: NamedReference | null;
  lines: ExpenseLineRow[];
  attachments: ExpenseAttachmentRow[];
  _count?: { lines?: number; attachments?: number };
}

export interface JournalLineRow {
  id: string;
  organizationId: string;
  journalEntryId: string;
  accountCode: string;
  accountName: string | null;
  costCenter: string | null;
  projectCode: string | null;
  partnerType: string | null;
  partnerId: string | null;
  description: string | null;
  debit: DecimalLike;
  credit: DecimalLike;
  currencyCode: string;
  exchangeRateToBase: DecimalLike | null;
  lineDate: Date | null;
  position: number;
}

export interface JournalEntryRow {
  id: string;
  organizationId: string;
  journalNumber: string;
  sourceDocumentType: string;
  sourceDocumentId: string;
  entryDate: Date;
  reference: string | null;
  description: string | null;
  status: string;
  currencyCode: string;
  exchangeRateToBase: DecimalLike | null;
  baseCurrencyCode: string | null;
  totalDebit: DecimalLike;
  totalCredit: DecimalLike;
  postedById: string | null;
  postedAt: Date | null;
  createdById: string;
  updatedById: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  lines: JournalLineRow[];
}

export interface ExpenseLineWriteData {
  productId?: string | null;
  categoryId?: string | null;
  lineType?: string | null;
  description: string;
  expenseDate?: string | null;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxCodeId?: string | null;
  taxCode?: string | null;
  taxRate: string;
  amount: string;
  lineSubtotal: string;
  lineDiscount: string;
  lineTax: string;
  lineTotal: string;
  receiptUrl?: string | null;
  receiptNumber?: string | null;
  billable?: boolean;
  reimbursable?: boolean;
  customerId?: string | null;
  position: number;
  expenseAccount?: string | null;
}

export interface ExpenseWriteData {
  employeeId: string;
  vendorId?: string | null;
  categoryId?: string | null;
  expenseDate: string;
  paymentDate?: string | null;
  dueDate?: string | null;
  merchant: string;
  description?: string | null;
  currencyCode: string;
  exchangeRateToBase?: string | null;
  baseCurrencyCode?: string | null;
  paymentTermId?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string;
  reconciliationReference?: string | null;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase?: string | null;
  amountPaid?: string;
  lines: ExpenseLineWriteData[];
  attachments?: ExpenseAttachmentInput[];
}

export interface ExpensePaymentWriteData {
  amountPaid: string;
  paymentStatus: string;
  paymentDate?: string;
  paymentMethod?: string;
  reference?: string | null;
}

export interface ExpenseReconcileWriteData {
  reference: string;
  reconciledAt: string;
}

export interface ExpensePostingLine {
  accountCode: string;
  accountName?: string | null;
  costCenter?: string | null;
  projectCode?: string | null;
  partnerType?: string | null;
  partnerId?: string | null;
  description?: string | null;
  debit: string;
  credit: string;
  position: number;
}

export interface ExpensePostingPayload {
  status: ExpenseStatusValue;
  entryDate: string;
  description?: string | null;
  currencyCode: string;
  exchangeRateToBase?: string | null;
  baseCurrencyCode?: string | null;
  totalDebit: string;
  totalCredit: string;
  lines: ExpensePostingLine[];
}

function db(client: PrismaClient | Prisma.TransactionClient): ExpensesDb {
  return client as unknown as ExpensesDb;
}

function documentType(value: string): DocumentType {
  return value as DocumentType;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function mapPaymentStatus(value: string, reconciledAt: Date | null): ExpensePaymentStatusValue {
  if (reconciledAt) {
    return "RECONCILED";
  }
  if (value === "PARTIAL") {
    return "PARTIALLY_PAID";
  }
  return value as ExpensePaymentStatusValue;
}

function mapLine(row: ExpenseLineRecord): ExpenseLineRow {
  return {
    ...row,
    categoryId: null,
    lineType: null,
    expenseDate: null,
    amount: row.lineTotal,
    receiptUrl: null,
    receiptNumber: null,
    billable: false,
    reimbursable: false,
    customerId: null,
    position: row.sortOrder,
  };
}

function mapAttachment(row: AttachmentRecord): ExpenseAttachmentRow {
  return { ...row, ocrStatus: null, ocrData: null };
}

function mapExpense(row: ExpenseRecord, journalEntryId: string | null = null): ExpenseRow {
  return {
    ...row,
    reportId: null,
    employeeId: row.ownerUserId,
    categoryId: row.accountingCategoryId,
    merchant: row.payee,
    description: row.notes,
    paymentDate: row.paidDate,
    status: row.status as ExpenseStatusValue,
    paymentStatus: mapPaymentStatus(row.paymentStatus, row.reconciledAt),
    reconciliationReference: row.reconciliationReference ?? row.bankReference ?? null,
    amountPaid: row.amountPaid ?? "0",
    approvedById: row.approvedAt ? row.updatedById : null,
    postedById: journalEntryId ? row.updatedById : null,
    journalEntryId,
    employee: row.owner ?? null,
    category: row.accountingCategory ?? null,
    lines: (row.lines ?? []).map(mapLine),
    attachments: (row.attachments ?? []).map(mapAttachment),
  };
}

function mapJournal(row: JournalEntryRecord): JournalEntryRow {
  return {
    id: row.id,
    organizationId: row.organizationId,
    journalNumber: row.entryNumber,
    sourceDocumentType: row.sourceType,
    sourceDocumentId: row.sourceId,
    entryDate: row.entryDate,
    reference: row.entryNumber,
    description: row.description,
    status: row.status,
    currencyCode: row.currencyCode,
    exchangeRateToBase: "1.00000000",
    baseCurrencyCode: row.currencyCode,
    totalDebit: row.debitTotal,
    totalCredit: row.creditTotal,
    postedById: row.updatedById,
    postedAt: row.postedAt,
    createdById: row.createdById,
    updatedById: row.updatedById,
    deletedAt: null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lines: (row.lines ?? []).map((line) => ({
      id: line.id,
      organizationId: row.organizationId,
      journalEntryId: line.journalEntryId,
      accountCode: line.accountCode,
      accountName: null,
      costCenter: null,
      projectCode: null,
      partnerType: null,
      partnerId: null,
      description: line.memo,
      debit: line.debit,
      credit: line.credit,
      currencyCode: row.currencyCode,
      exchangeRateToBase: null,
      lineDate: row.entryDate,
      position: line.sortOrder,
    })),
  };
}

const expenseListSelect = {
  id: true,
  organizationId: true,
  expenseNumber: true,
  ownerUserId: true,
  vendorId: true,
  invoiceId: true,
  projectId: true,
  accountingCategoryId: true,
  payee: true,
  status: true,
  paymentStatus: true,
  expenseDate: true,
  dueDate: true,
  paidDate: true,
  reconciledAt: true,
  bankReference: true,
  currencyCode: true,
  paymentTermId: true,
  paymentMethod: true,
  subtotal: true,
  discountTotal: true,
  taxTotal: true,
  total: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  vendor: { select: { id: true, vendorNumber: true, displayName: true, status: true, currencyCode: true } },
  accountingCategory: { select: { id: true, code: true, name: true } },
  currency: { select: { code: true, name: true } },
  paymentTerm: { select: { id: true, code: true, name: true, dueDays: true } },
  owner: { select: { id: true, email: true, firstName: true, lastName: true } },
  _count: { select: { lines: true, attachments: true } },
};

const expenseLineSelect = {
  id: true,
  organizationId: true,
  expenseId: true,
  productId: true,
  description: true,
  expenseAccount: true,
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
  createdAt: true,
  updatedAt: true,
};

const journalEntrySelect = {
  id: true,
  organizationId: true,
  entryNumber: true,
  entryDate: true,
  sourceType: true,
  sourceId: true,
  description: true,
  currencyCode: true,
  status: true,
  debitTotal: true,
  creditTotal: true,
  postedAt: true,
  createdById: true,
  updatedById: true,
  createdAt: true,
  updatedAt: true,
  lines: { orderBy: { sortOrder: "asc" }, select: { id: true, journalEntryId: true, accountCode: true, debit: true, credit: true, memo: true, sortOrder: true } },
};

export class ExpensesRepository extends BaseRepository {
  constructor(client: PrismaClient) {
    super(client);
  }

  async listExpenses(organizationId: string, query: ExpenseListQuery) {
    const decoded = query.cursor ? decodeCursor(query.cursor) : null;
    const range = createdAtRange(query.from, query.to);
    const rows = (await db(this.db).expense.findMany({
      where: {
        organizationId,
        ...(query.includeDeleted ? {} : { deletedAt: null }),
        ...(query.status ? { status: query.status } : {}),
        ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
        ...(query.employeeId ? { ownerUserId: query.employeeId } : {}),
        ...(query.vendorId ? { vendorId: query.vendorId } : {}),
        ...(query.categoryId ? { accountingCategoryId: query.categoryId } : {}),
        ...(range ? { createdAt: range } : {}),
        ...(decoded || query.q
          ? {
              AND: [
                ...(decoded ? [cursorFilter(decoded, query.order)] : []),
                ...(query.q
                  ? [
                      {
                        OR: [
                          { expenseNumber: { contains: query.q, mode: "insensitive" } },
                          { payee: { contains: query.q, mode: "insensitive" } },
                          { vendor: { displayName: { contains: query.q, mode: "insensitive" } } },
                        ],
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: query.order }, { id: query.order }],
      take: query.limit + 1,
      select: expenseListSelect,
    })) as ExpenseRecord[];
    const mapped = rows.map((row) => mapExpense(row));
    return toCursorPage(mapped, query.limit);
  }

  async findExpense(
    organizationId: string,
    id: string,
    includeDeleted = false,
    client: PrismaClient | Prisma.TransactionClient = this.db,
  ) {
    const row = (await db(client).expense.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: {
        ...expenseListSelect,
        notes: true,
        bankAccount: true,
        bankReference: true,
        exchangeRateToBase: true,
        baseCurrencyCode: true,
        totalBase: true,
        approvedAt: true,
        rejectedAt: true,
        voidedAt: true,
        lines: { orderBy: { sortOrder: "asc" }, select: expenseLineSelect },
        attachments: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            organizationId: true,
            expenseId: true,
            fileName: true,
            storageKey: true,
            mimeType: true,
            sizeBytes: true,
            sha256: true,
            uploadedById: true,
            createdAt: true,
            uploadedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
          },
        },
      },
    })) as ExpenseRecord | null;
    if (!row) {
      return null;
    }
    const journal = await this.findJournalForExpense(organizationId, id, client);
    return mapExpense(row, journal?.id ?? null);
  }

  async findJournalForExpense(
    organizationId: string,
    expenseId: string,
    client: PrismaClient | Prisma.TransactionClient = this.db,
  ) {
    const row = (await db(client).journalEntry.findFirst({
      where: { organizationId, sourceType: "EXPENSE", sourceId: expenseId },
      orderBy: { createdAt: "desc" },
      select: journalEntrySelect,
    })) as JournalEntryRecord | null;
    return row ? mapJournal(row) : null;
  }

  async findActiveOrgUser(organizationId: string, userId: string) {
    return (await db(this.db).user.findFirst({
      where: { id: userId, status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      select: { id: true, email: true, firstName: true, lastName: true },
    })) as UserReference | null;
  }

  async findEmployee(organizationId: string, employeeId: string) {
    return this.findActiveOrgUser(organizationId, employeeId);
  }

  async findVendor(organizationId: string, vendorId: string) {
    return (await db(this.db).vendor.findFirst({
      where: { id: vendorId, organizationId, deletedAt: null },
      select: {
        id: true,
        vendorNumber: true,
        displayName: true,
        status: true,
        currencyCode: true,
        paymentTermId: true,
      },
    })) as NamedReference | null;
  }

  async findCategory(organizationId: string, categoryId: string) {
    return (await db(this.db).accountingCategory.findFirst({
      where: { id: categoryId, organizationId, isActive: true },
      select: { id: true, code: true, name: true, isActive: true },
    })) as (NamedReference & { isActive: boolean }) | null;
  }

  async findOrganization(organizationId: string) {
    return (await db(this.db).organization.findUnique({
      where: { id: organizationId },
      select: { baseCurrencyCode: true },
    })) as { baseCurrencyCode: string } | null;
  }

  async currencyIsActive(code: string): Promise<boolean> {
    const row = (await db(this.db).currency.findUnique({
      where: { code },
      select: { isActive: true },
    })) as { isActive: boolean } | null;
    return row?.isActive === true;
  }

  async findCurrency(code: string) {
    return (await db(this.db).currency.findUnique({
      where: { code },
      select: { code: true, name: true, symbol: true, isActive: true },
    })) as (NamedReference & { symbol: string; isActive: boolean }) | null;
  }

  async findExchangeRateValue(
    organizationId: string,
    baseCurrencyCode: string,
    quoteCurrencyCode: string,
    asOf = new Date(),
  ): Promise<string | null> {
    const row = (await db(this.db).exchangeRate.findFirst({
      where: {
        organizationId,
        baseCurrencyCode,
        quoteCurrencyCode,
        isActive: true,
        effectiveDate: { lte: asOf },
      },
      orderBy: { effectiveDate: "desc" },
      select: { rate: true },
    })) as { rate: DecimalLike } | null;
    return row ? row.rate.toString() : null;
  }

  async findPaymentTerm(organizationId: string, paymentTermId: string) {
    return (await db(this.db).paymentTerm.findFirst({
      where: { id: paymentTermId, organizationId, isActive: true },
      select: { id: true, code: true, name: true, dueDays: true },
    })) as NamedReference | null;
  }

  async findProductsByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return (await db(this.db).product.findMany({
      where: { id: { in: ids }, organizationId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        taxCodeId: true,
        unitOfMeasure: { select: { code: true } },
        taxCode: { select: { id: true, code: true, rate: true } },
      },
    })) as Array<{
      id: string;
      code: string;
      name: string;
      taxCodeId: string | null;
      unitOfMeasure?: { code: string } | null;
      taxCode?: { id: string; code: string; rate: DecimalLike } | null;
    }>;
  }

  async findTaxCodesByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return (await db(this.db).taxCode.findMany({
      where: { id: { in: ids }, organizationId, isActive: true },
      select: { id: true, code: true, name: true, rate: true },
    })) as Array<{ id: string; code: string; name: string; rate: DecimalLike }>;
  }

  async findCustomersByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    return (await db(this.db).customer.findMany({
      where: { id: { in: ids }, organizationId, deletedAt: null },
      select: { id: true, customerNumber: true, displayName: true, currencyCode: true },
    })) as Array<{ id: string; customerNumber: string; displayName: string; currencyCode: string }>;
  }

  async formOptions(organizationId: string) {
    const [employees, vendors, categories, currencies, paymentTerms, products, taxCodes, customers] = (await Promise.all([
      db(this.db).user.findMany({
        where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
        take: 500,
        select: { id: true, email: true, firstName: true, lastName: true },
      }),
      db(this.db).vendor.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { displayName: "asc" },
        take: 500,
        select: {
          id: true,
          vendorNumber: true,
          code: true,
          name: true,
          displayName: true,
          status: true,
          currencyCode: true,
          paymentTermId: true,
        },
      }),
      db(this.db).accountingCategory.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, code: true, name: true },
      }),
      db(this.db).currency.findMany({
        where: { isActive: true },
        orderBy: { code: "asc" },
        select: { code: true, name: true, symbol: true },
      }),
      db(this.db).paymentTerm.findMany({
        where: { organizationId, isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, code: true, name: true, dueDays: true },
      }),
      db(this.db).product.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { name: "asc" },
        take: 500,
        select: { id: true, code: true, name: true, taxCodeId: true, taxCode: { select: { id: true, code: true, rate: true } } },
      }),
      db(this.db).taxCode.findMany({
        where: { organizationId, isActive: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, rate: true },
      }),
      db(this.db).customer.findMany({
        where: { organizationId, deletedAt: null, status: "ACTIVE" },
        orderBy: { displayName: "asc" },
        take: 500,
        select: { id: true, customerNumber: true, displayName: true, currencyCode: true },
      }),
    ])) as [
      UserReference[],
      NamedReference[],
      NamedReference[],
      Array<{ code: string; name: string; symbol: string }>,
      NamedReference[],
      Array<{ id: string; code: string; name: string; taxCodeId: string | null; taxCode: { id: string; code: string; rate: DecimalLike } | null }>,
      Array<{ id: string; code: string; name: string; rate: DecimalLike }>,
      Array<{ id: string; customerNumber: string; displayName: string; currencyCode: string }>,
    ];

    return { employees, vendors, categories, currencies, paymentTerms, products, taxCodes, customers };
  }

  async createExpense(organizationId: string, actorId: string, input: ExpenseWriteData) {
    return this.transaction(async (tx) => {
      const client = db(tx);
      const expenseNumber = await allocateDocumentNumberIn(tx, organizationId, documentType("EXPENSE"));
      const created = (await client.expense.create({
        data: {
          organizationId,
          expenseNumber,
          ownerUserId: input.employeeId,
          vendorId: input.vendorId ?? null,
          invoiceId: (input as { invoiceId?: string | null }).invoiceId ?? null,
          projectId: (input as { projectId?: string | null }).projectId ?? null,
          accountingCategoryId: input.categoryId ?? null,
          payee: input.merchant,
          notes: input.description ?? null,
          status: input.paymentStatus === "PAID" ? "APPROVED" : "DRAFT",
          paymentStatus: input.paymentStatus === "PARTIALLY_PAID" ? "PARTIAL" : (input.paymentStatus ?? "UNPAID"),
          expenseDate: dateOnly(input.expenseDate),
          dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
          paidDate: input.paymentDate ? dateOnly(input.paymentDate) : null,
          reconciledAt: input.paymentStatus === "RECONCILED" ? new Date() : null,
          bankReference: input.reconciliationReference ?? null,
          currencyCode: input.currencyCode,
          exchangeRateToBase: input.exchangeRateToBase ?? null,
          baseCurrencyCode: input.baseCurrencyCode ?? null,
          paymentTermId: input.paymentTermId ?? null,
          paymentMethod: input.paymentMethod ?? null,
          subtotal: input.subtotal,
          discountTotal: input.discountTotal,
          taxTotal: input.taxTotal,
          total: input.total,
          totalBase: input.totalBase ?? null,
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: input.lines.map((line) => ({
              organizationId,
              productId: line.productId ?? null,
              description: line.description,
              expenseAccount: line.expenseAccount ?? null,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              discountPercent: line.discountPercent,
              taxCodeId: line.taxCodeId ?? null,
              taxCode: line.taxCode ?? null,
              taxRate: line.taxRate,
              lineSubtotal: line.lineSubtotal,
              lineDiscount: line.lineDiscount,
              lineTax: line.lineTax,
              lineTotal: line.lineTotal,
              sortOrder: line.position,
            })),
          },
          attachments: {
            create: (input.attachments ?? []).map((attachment) => ({
              organizationId,
              fileName: attachment.fileName,
              storageKey: attachment.storageKey,
              mimeType: attachment.mimeType,
              sizeBytes: attachment.sizeBytes,
              sha256: attachment.sha256 ?? "",
              uploadedById: actorId,
            })),
          },
        },
        select: { id: true },
      })) as { id: string };
      return this.findExpense(organizationId, created.id, false, tx);
    });
  }

  async updateExpense(organizationId: string, id: string, actorId: string, input: ExpenseWriteData) {
    return this.transaction(async (tx) => {
      const client = db(tx);
      const existing = (await client.expense.findFirst({
        where: { id, organizationId, deletedAt: null, status: { in: ["DRAFT", "SUBMITTED"] } },
        select: { id: true },
      })) as { id: string } | null;
      if (!existing) {
        return null;
      }
      await client.expenseLine.deleteMany({ where: { organizationId, expenseId: id } });
      await client.expense.update({
        where: { id },
        data: {
          ownerUserId: input.employeeId,
          vendorId: input.vendorId ?? null,
          ...((input as { invoiceId?: string | null }).invoiceId !== undefined
            ? { invoiceId: (input as { invoiceId?: string | null }).invoiceId ?? null }
            : {}),
          ...((input as { projectId?: string | null }).projectId !== undefined
            ? { projectId: (input as { projectId?: string | null }).projectId ?? null }
            : {}),
          accountingCategoryId: input.categoryId ?? null,
          payee: input.merchant,
          notes: input.description ?? null,
          expenseDate: dateOnly(input.expenseDate),
          dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
          paidDate: input.paymentDate ? dateOnly(input.paymentDate) : null,
          bankReference: input.reconciliationReference ?? null,
          currencyCode: input.currencyCode,
          exchangeRateToBase: input.exchangeRateToBase ?? null,
          baseCurrencyCode: input.baseCurrencyCode ?? null,
          paymentTermId: input.paymentTermId ?? null,
          paymentMethod: input.paymentMethod ?? null,
          subtotal: input.subtotal,
          discountTotal: input.discountTotal,
          taxTotal: input.taxTotal,
          total: input.total,
          totalBase: input.totalBase ?? null,
          updatedById: actorId,
          lines: {
            create: input.lines.map((line) => ({
              organizationId,
              productId: line.productId ?? null,
              description: line.description,
              expenseAccount: line.expenseAccount ?? null,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              discountPercent: line.discountPercent,
              taxCodeId: line.taxCodeId ?? null,
              taxCode: line.taxCode ?? null,
              taxRate: line.taxRate,
              lineSubtotal: line.lineSubtotal,
              lineDiscount: line.lineDiscount,
              lineTax: line.lineTax,
              lineTotal: line.lineTotal,
              sortOrder: line.position,
            })),
          },
        },
      });
      return this.findExpense(organizationId, id, false, tx);
    });
  }

  async changeStatus(
    organizationId: string,
    id: string,
    actorId: string,
    status: ExpenseStatusValue,
  ) {
    const result = await db(this.db).expense.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        status,
        updatedById: actorId,
        ...(status === "APPROVED" ? { approvedAt: new Date() } : {}),
        ...(status === "REJECTED" ? { rejectedAt: new Date() } : {}),
        ...(status === "VOID" ? { voidedAt: new Date() } : {}),
      },
    });
    return result.count === 1;
  }

  async recordPayment(
    organizationId: string,
    id: string,
    actorId: string,
    input: ExpensePaymentWriteData,
  ) {
    const result = await db(this.db).expense.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        amountPaid: input.amountPaid,
        paymentStatus: input.paymentStatus,
        paidDate: input.paymentDate ? dateOnly(input.paymentDate) : undefined,
        paymentMethod: input.paymentMethod ?? undefined,
        bankReference: input.reference ?? undefined,
        updatedById: actorId,
      },
    });
    return result.count === 1;
  }

  async reconcile(
    organizationId: string,
    id: string,
    actorId: string,
    input: ExpenseReconcileWriteData,
  ) {
    const result = await db(this.db).expense.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        bankReference: input.reference,
        reconciledAt: new Date(input.reconciledAt),
        paymentStatus: "RECONCILED",
        updatedById: actorId,
      },
    });
    return result.count === 1;
  }

  async addAttachment(
    organizationId: string,
    expenseId: string,
    actorId: string,
    input: ExpenseAttachmentInput,
  ) {
    const row = (await db(this.db).expenseAttachment.create({
      data: {
        organizationId,
        expenseId,
        fileName: input.fileName,
        storageKey: input.storageKey,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        sha256: input.sha256 ?? "",
        uploadedById: actorId,
      },
      select: {
        id: true,
        organizationId: true,
        expenseId: true,
        fileName: true,
        storageKey: true,
        mimeType: true,
        sizeBytes: true,
        sha256: true,
        uploadedById: true,
        createdAt: true,
        uploadedBy: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    })) as AttachmentRecord;
    return mapAttachment(row);
  }

  async removeAttachment(organizationId: string, expenseId: string, attachmentId: string) {
    const result = await db(this.db).expenseAttachment.deleteMany({
      where: { id: attachmentId, organizationId, expenseId },
    });
    return result.count === 1;
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const result = await db(this.db).expense.updateMany({
      where: { id, organizationId, deletedAt: null, status: { in: ["DRAFT", "SUBMITTED"] } },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restore(organizationId: string, id: string, actorId: string) {
    const result = await db(this.db).expense.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1;
  }

  async postExpenseToJournal(
    organizationId: string,
    id: string,
    actorId: string,
    payload: ExpensePostingPayload,
  ) {
    return this.transaction(async (tx) => {
      const client = db(tx);
      const existing = (await client.expense.findFirst({
        where: { id, organizationId, deletedAt: null, status: "APPROVED" },
        select: { id: true },
      })) as { id: string } | null;
      if (!existing) {
        return null;
      }
      const duplicate = (await client.journalEntry.findFirst({
        where: { organizationId, sourceType: "EXPENSE", sourceId: id },
        select: { id: true },
      })) as { id: string } | null;
      if (duplicate) {
        return null;
      }

      const entryNumber = await allocateDocumentNumberIn(tx, organizationId, documentType("JOURNAL_ENTRY"));
      const journal = (await client.journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: dateOnly(payload.entryDate),
          sourceType: "EXPENSE",
          sourceId: id,
          description: payload.description ?? null,
          currencyCode: payload.currencyCode,
          status: "POSTED",
          debitTotal: payload.totalDebit,
          creditTotal: payload.totalCredit,
          postedAt: new Date(),
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: payload.lines.map((line) => ({
              organizationId,
              accountCode: line.accountCode,
              debit: line.debit,
              credit: line.credit,
              memo: line.description ?? null,
              sortOrder: line.position,
            })),
          },
        },
        select: { id: true },
      })) as { id: string };

      await client.expense.update({
        where: { id },
        data: {
          status: payload.status,
          updatedById: actorId,
          journalEntryId: journal.id,
        },
      });
      return {
        expense: await this.findExpense(organizationId, id, false, tx),
        journalEntry: await this.findJournalForExpense(organizationId, id, tx),
      };
    });
  }
}
