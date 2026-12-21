import { randomUUID } from "node:crypto";
import { DocumentType, Prisma, type PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { cursorFilter, decodeCursor, toCursorPage } from "../../common/pagination/cursor";

import { createdAtRange } from "../../common/pagination/list-query";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { assertBalanced, decimal, fixed } from "./money";
import {
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPES,
  BANK_TRANSACTION_STATUSES,
  DOCUMENT_STATUSES,
  NORMAL_BALANCES,
  RECEIPT_METHOD_LABELS,
  RECEIPT_METHODS,
  labelize,
} from "./types";
import type {
  AccountBalanceView,
  AccountView,
  BankAccountView,
  BankTransactionView,
  DashboardSummary,
  DepositView,
  FormOptions,
  JournalView,
  ReceiptView,
  TransferView,
} from "./types";
import type {
  AccountListQuery,
  BankAccountListQuery,
  BankTransactionListQuery,
  CreateAccountInput,
  CreateBankAccountInput,
  CreateDepositInput,
  CreateJournalInput,
  CreateReceiptInput,
  CreateTransferInput,
  DepositListQuery,
  JournalListQuery,
  ReceiptListQuery,
  TransferListQuery,
  UpdateAccountInput,
  UpdateBankAccountInput,
  UpdateJournalInput,
} from "./validation";

type Database = PrismaClient | Prisma.TransactionClient;

function client(db: Database): PrismaClient {
  return db as PrismaClient;
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function documentType(value: string): DocumentType {
  return value as DocumentType;
}

function searchWhere(query: { q?: string }, fields: string[]) {
  if (!query.q) {
    return undefined;
  }
  return {
    OR: fields.map((field) => ({ [field]: { contains: query.q, mode: "insensitive" } })),
  };
}

function withSearch<T extends object>(where: T, ...conditions: Array<object | undefined>) {
  const active = conditions.filter((condition): condition is object => Boolean(condition));
  if (active.length === 0) {
    return where;
  }
  const current = (where as { AND?: object[] }).AND ?? [];
  return { ...where, AND: [...current, ...active] } as T;
}

function pageQuery(query: {
  cursor?: string;
  limit: number;
  order: "asc" | "desc";
  from?: string;
  to?: string;
}) {
  const decoded = query.cursor ? decodeCursor(query.cursor) : null;
  const range = createdAtRange(query.from, query.to);
  return {
    take: query.limit + 1,
    orderBy: [{ createdAt: query.order }, { id: query.order }],
    where: {
      ...(range ? { createdAt: range } : {}),
      ...(decoded ? { AND: [cursorFilter(decoded, query.order)] } : {}),
    },
  };
}

function cursorPage<TRow extends { id: string; createdAt: Date }, TView>(
  rows: TRow[],
  limit: number,
  map: (row: TRow) => TView,
) {
  const page = toCursorPage(rows, limit);
  return { items: page.items.map(map), pageInfo: page.pageInfo };
}

function signedBalance(debit: Prisma.Decimal, credit: Prisma.Decimal, normalBalance: "DEBIT" | "CREDIT") {
  return fixed(normalBalance === "DEBIT" ? debit.sub(credit) : credit.sub(debit));
}

export interface AccountRecord {
  id: string;
  code: string;
  name: string;
  accountType: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
  normalBalance: "DEBIT" | "CREDIT";
  currencyCode: string;
  isBank: boolean;
  isCash: boolean;
  isActive: boolean;
  deletedAt: Date | null;
}

export interface BankAccountRecord {
  id: string;
  glAccountId: string;
  name: string;
  bankName: string;
  accountNumber: string;
  currencyCode: string;
  openingBalance: Prisma.Decimal;
  isActive: boolean;
  deletedAt: Date | null;
  glAccount: { code: string; name: string };
}

export interface JournalPostingLine {
  accountCode: string;
  debit: string;
  credit: string;
  memo?: string | null;
}

export interface BankActivityPosting {
  bankAccountId: string;
  transactionDate: string;
  description: string;
  reference?: string | null;
  direction: "DEBIT" | "CREDIT";
  amount: string;
  category?: string | null;
}

const accountSelect = {
  id: true,
  organizationId: true,
  code: true,
  name: true,
  accountType: true,
  normalBalance: true,
  parentId: true,
  description: true,
  currencyCode: true,
  isBank: true,
  isCash: true,
  isActive: true,
  isSystem: true,
  deletedAt: true,
  createdAt: true,
  parent: { select: { name: true } },
};

const bankAccountSelect = {
  id: true,
  organizationId: true,
  glAccountId: true,
  name: true,
  bankName: true,
  accountNumber: true,
  iban: true,
  branch: true,
  currencyCode: true,
  openingBalance: true,
  isActive: true,
  deletedAt: true,
  createdAt: true,
  glAccount: { select: { code: true, name: true } },
};

const journalSelect = {
  id: true,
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
  createdAt: true,
  lines: { select: { id: true, accountCode: true, debit: true, credit: true, memo: true, sortOrder: true }, orderBy: { sortOrder: "asc" as const } },
};

const transactionSelect = {
  id: true,
  bankAccountId: true,
  journalEntryId: true,
  transactionDate: true,
  description: true,
  reference: true,
  direction: true,
  amount: true,
  balanceAfter: true,
  category: true,
  status: true,
  sourceType: true,
  sourceId: true,
  bankFormat: true,
  linkedEntityType: true,
  linkedEntityId: true,
  linkedEntityLabel: true,
  taskId: true,
  reconciledAt: true,
  createdAt: true,
  bankAccount: { select: { name: true } },
  journalEntry: { select: { entryNumber: true } },
};

const depositSelect = {
  id: true,
  depositNumber: true,
  bankAccountId: true,
  accountId: true,
  journalEntryId: true,
  depositDate: true,
  payerName: true,
  amount: true,
  currencyCode: true,
  reference: true,
  notes: true,
  status: true,
  postedAt: true,
  deletedAt: true,
  createdAt: true,
  bankAccount: { select: { name: true } },
  account: { select: { code: true, name: true } },
  journalEntry: { select: { entryNumber: true } },
};

const transferSelect = {
  id: true,
  transferNumber: true,
  fromBankAccountId: true,
  toBankAccountId: true,
  journalEntryId: true,
  transferDate: true,
  amount: true,
  currencyCode: true,
  reference: true,
  notes: true,
  status: true,
  postedAt: true,
  deletedAt: true,
  createdAt: true,
  fromBankAccount: { select: { name: true, glAccount: { select: { code: true } } } },
  toBankAccount: { select: { name: true, glAccount: { select: { code: true } } } },
  journalEntry: { select: { entryNumber: true } },
};

const receiptSelect = {
  id: true,
  receiptNumber: true,
  accountId: true,
  bankAccountId: true,
  journalEntryId: true,
  receiptDate: true,
  payerName: true,
  method: true,
  amount: true,
  currencyCode: true,
  reference: true,
  notes: true,
  status: true,
  postedAt: true,
  deletedAt: true,
  createdAt: true,
  account: { select: { code: true, name: true } },
  bankAccount: { select: { name: true } },
  journalEntry: { select: { entryNumber: true } },
};

type AccountRow = Prisma.AccountingAccountGetPayload<{ select: typeof accountSelect }>;
type BankAccountRow = Prisma.BankAccountGetPayload<{ select: typeof bankAccountSelect }>;
type JournalRow = Prisma.JournalEntryGetPayload<{ select: typeof journalSelect }>;
type TransactionRow = Prisma.BankTransactionGetPayload<{ select: typeof transactionSelect }>;
type DepositRow = Prisma.BankDepositGetPayload<{ select: typeof depositSelect }>;
type TransferRow = Prisma.BankTransferGetPayload<{ select: typeof transferSelect }>;
type ReceiptRow = Prisma.AccountingReceiptGetPayload<{ select: typeof receiptSelect }>;

export class AccountingRepository extends BaseRepository {
  private async balanceMap(organizationId: string, db: Database = this.db) {
    const grouped = await client(db).journalLine.groupBy({
      by: ["accountCode"],
      where: { organizationId },
      _sum: { debit: true, credit: true },
    });
    return new Map(
      grouped.map((row) => [
        row.accountCode,
        { debit: row._sum.debit ?? new Prisma.Decimal(0), credit: row._sum.credit ?? new Prisma.Decimal(0) },
      ]),
    );
  }

  private async accountNames(organizationId: string, codes: string[], db: Database = this.db) {
    if (codes.length === 0) {
      return new Map<string, string>();
    }
    const rows = await client(db).accountingAccount.findMany({
      where: { organizationId, code: { in: codes } },
      select: { code: true, name: true },
    });
    return new Map(rows.map((row) => [row.code, row.name]));
  }

  private mapAccount(row: AccountRow, balances: Awaited<ReturnType<AccountingRepository["balanceMap"]>>): AccountView {
    const totals = balances.get(row.code) ?? { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0) };
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      accountType: row.accountType,
      normalBalance: row.normalBalance,
      parentId: row.parentId,
      parentName: row.parent?.name ?? null,
      description: row.description,
      currencyCode: row.currencyCode,
      isBank: row.isBank,
      isCash: row.isCash,
      isActive: row.isActive,
      isSystem: row.isSystem,
      deletedAt: iso(row.deletedAt),
      balance: signedBalance(totals.debit, totals.credit, row.normalBalance),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapBankAccount(row: BankAccountRow, balances: Map<string, string>): BankAccountView {
    return {
      id: row.id,
      glAccountId: row.glAccountId,
      glAccountCode: row.glAccount.code,
      name: row.name,
      bankName: row.bankName,
      accountNumber: row.accountNumber,
      iban: row.iban,
      branch: row.branch,
      currencyCode: row.currencyCode,
      openingBalance: fixed(row.openingBalance),
      balance: balances.get(row.id) ?? fixed(row.openingBalance),
      isActive: row.isActive,
      deletedAt: iso(row.deletedAt),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapJournal(row: JournalRow, names: Map<string, string>): JournalView {
    return {
      id: row.id,
      entryNumber: row.entryNumber,
      entryDate: row.entryDate.toISOString().slice(0, 10),
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      description: row.description,
      currencyCode: row.currencyCode,
      status: row.status,
      debitTotal: fixed(row.debitTotal),
      creditTotal: fixed(row.creditTotal),
      postedAt: iso(row.postedAt),
      createdAt: row.createdAt.toISOString(),
      lines: row.lines.map((line) => ({
        id: line.id,
        accountCode: line.accountCode,
        accountName: names.get(line.accountCode) ?? null,
        debit: fixed(line.debit),
        credit: fixed(line.credit),
        memo: line.memo,
        sortOrder: line.sortOrder,
      })),
    };
  }

  private mapTransaction(row: TransactionRow): BankTransactionView {
    return {
      id: row.id,
      bankAccountId: row.bankAccountId,
      bankAccountName: row.bankAccount.name,
      journalEntryId: row.journalEntryId,
      journalNumber: row.journalEntry?.entryNumber ?? null,
      transactionDate: row.transactionDate.toISOString().slice(0, 10),
      description: row.description,
      reference: row.reference,
      direction: row.direction,
      amount: fixed(row.amount),
      balanceAfter: fixed(row.balanceAfter),
      category: row.category,
      status: row.status,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapDeposit(row: DepositRow): DepositView {
    return {
      id: row.id,
      depositNumber: row.depositNumber,
      bankAccountId: row.bankAccountId,
      bankAccountName: row.bankAccount.name,
      accountId: row.accountId,
      accountCode: row.account.code,
      accountName: row.account.name,
      journalEntryId: row.journalEntryId,
      journalNumber: row.journalEntry?.entryNumber ?? null,
      depositDate: row.depositDate.toISOString().slice(0, 10),
      payerName: row.payerName,
      amount: fixed(row.amount),
      currencyCode: row.currencyCode,
      reference: row.reference,
      notes: row.notes,
      status: row.status,
      postedAt: iso(row.postedAt),
      deletedAt: iso(row.deletedAt),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapTransfer(row: TransferRow): TransferView {
    return {
      id: row.id,
      transferNumber: row.transferNumber,
      fromBankAccountId: row.fromBankAccountId,
      fromBankAccountName: row.fromBankAccount.name,
      fromAccountCode: row.fromBankAccount.glAccount.code,
      toBankAccountId: row.toBankAccountId,
      toBankAccountName: row.toBankAccount.name,
      toAccountCode: row.toBankAccount.glAccount.code,
      journalEntryId: row.journalEntryId,
      journalNumber: row.journalEntry?.entryNumber ?? null,
      transferDate: row.transferDate.toISOString().slice(0, 10),
      amount: fixed(row.amount),
      currencyCode: row.currencyCode,
      reference: row.reference,
      notes: row.notes,
      status: row.status,
      postedAt: iso(row.postedAt),
      deletedAt: iso(row.deletedAt),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapReceipt(row: ReceiptRow): ReceiptView {
    return {
      id: row.id,
      receiptNumber: row.receiptNumber,
      accountId: row.accountId,
      accountCode: row.account.code,
      accountName: row.account.name,
      bankAccountId: row.bankAccountId,
      bankAccountName: row.bankAccount?.name ?? null,
      journalEntryId: row.journalEntryId,
      journalNumber: row.journalEntry?.entryNumber ?? null,
      receiptDate: row.receiptDate.toISOString().slice(0, 10),
      payerName: row.payerName,
      method: row.method,
      amount: fixed(row.amount),
      currencyCode: row.currencyCode,
      reference: row.reference,
      notes: row.notes,
      status: row.status,
      postedAt: iso(row.postedAt),
      deletedAt: iso(row.deletedAt),
      createdAt: row.createdAt.toISOString(),
    };
  }

  async accountBalances(organizationId: string): Promise<AccountBalanceView[]> {
    const [accounts, balances] = await Promise.all([
      client(this.db).accountingAccount.findMany({
        where: { organizationId, deletedAt: null, isActive: true },
        select: accountSelect,
        orderBy: { code: "asc" },
      }),
      this.balanceMap(organizationId),
    ]);
    return accounts.map((row) => {
      const totals = balances.get(row.code) ?? { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0) };
      return {
        code: row.code,
        name: row.name,
        accountType: row.accountType,
        normalBalance: row.normalBalance,
        isCash: row.isCash,
        debit: fixed(totals.debit),
        credit: fixed(totals.credit),
        balance: signedBalance(totals.debit, totals.credit, row.normalBalance),
      };
    });
  }

  async currencyExists(code: string): Promise<boolean> {
    const currency = await client(this.db).currency.findUnique({
      where: { code },
      select: { isActive: true },
    });
    return currency?.isActive ?? false;
  }

  async listAccounts(organizationId: string, query: AccountListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["code", "name", "description"]);
    const rows = (await client(this.db).accountingAccount.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.includeDeleted ? {} : { deletedAt: null }),
          ...(query.accountType ? { accountType: query.accountType } : {}),
          ...(query.active === undefined ? {} : { isActive: query.active }),
          ...paging.where,
        },
        search,
      ),
      select: accountSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as AccountRow[];
    const balances = await this.balanceMap(organizationId);
    return cursorPage(rows, query.limit, (row) => this.mapAccount(row, balances));
  }

  async findAccount(organizationId: string, id: string): Promise<AccountView | null> {
    const row = (await client(this.db).accountingAccount.findFirst({
      where: { id, organizationId },
      select: accountSelect,
    })) as AccountRow | null;
    if (!row) {
      return null;
    }
    const balances = await this.balanceMap(organizationId);
    return this.mapAccount(row, balances);
  }

  async findAccountRecord(organizationId: string, id: string): Promise<AccountRecord | null> {
    return (await client(this.db).accountingAccount.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        accountType: true,
        normalBalance: true,
        currencyCode: true,
        isBank: true,
        isCash: true,
        isActive: true,
        deletedAt: true,
      },
    })) as AccountRecord | null;
  }

  async findAccountByCode(organizationId: string, code: string): Promise<AccountRecord | null> {
    return (await client(this.db).accountingAccount.findFirst({
      where: { organizationId, code },
      select: {
        id: true,
        code: true,
        name: true,
        accountType: true,
        normalBalance: true,
        currencyCode: true,
        isBank: true,
        isCash: true,
        isActive: true,
        deletedAt: true,
      },
    })) as AccountRecord | null;
  }

  async findAccountsByCodes(organizationId: string, codes: string[]): Promise<AccountRecord[]> {
    return (await client(this.db).accountingAccount.findMany({
      where: { organizationId, code: { in: codes } },
      select: {
        id: true,
        code: true,
        name: true,
        accountType: true,
        normalBalance: true,
        currencyCode: true,
        isBank: true,
        isCash: true,
        isActive: true,
        deletedAt: true,
      },
    })) as AccountRecord[];
  }

  async accountHasPostings(organizationId: string, code: string): Promise<boolean> {
    const count = await client(this.db).journalLine.count({ where: { organizationId, accountCode: code } });
    return count > 0;
  }

  async createAccount(organizationId: string, actorId: string, input: CreateAccountInput): Promise<AccountView> {
    const row = (await client(this.db).accountingAccount.create({
      data: {
        organizationId,
        code: input.code.toUpperCase(),
        name: input.name,
        accountType: input.accountType,
        normalBalance: input.normalBalance ?? "DEBIT",
        parentId: input.parentId,
        description: input.description,
        currencyCode: input.currencyCode ?? (await this.baseCurrency(organizationId)),
        isBank: input.isBank ?? false,
        isCash: input.isCash ?? false,
        createdById: actorId,
        updatedById: actorId,
      },
      select: accountSelect,
    })) as AccountRow;
    return this.mapAccount(row, new Map());
  }

  async updateAccount(organizationId: string, id: string, actorId: string, input: UpdateAccountInput): Promise<AccountView | null> {
    const updated = await client(this.db).accountingAccount.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        name: input.name,
        normalBalance: input.normalBalance,
        parentId: input.parentId === null ? null : input.parentId ?? undefined,
        description: input.description === null ? null : input.description ?? undefined,
        isActive: input.isActive,
        isBank: input.isBank,
        isCash: input.isCash,
        updatedById: actorId,
      },
    });
    if (updated.count === 0) {
      return null;
    }
    return this.findAccount(organizationId, id);
  }

  async removeAccount(organizationId: string, id: string, actorId: string): Promise<boolean> {
    const result = await client(this.db).accountingAccount.updateMany({
      where: { id, organizationId, deletedAt: null, isSystem: false, bankAccounts: { none: {} } },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restoreAccount(organizationId: string, id: string, actorId: string): Promise<AccountView | null> {
    const result = await client(this.db).accountingAccount.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1 ? this.findAccount(organizationId, id) : null;
  }

  private async baseCurrency(organizationId: string, db: Database = this.db): Promise<string> {
    const organization = await client(db).organization.findUnique({
      where: { id: organizationId },
      select: { baseCurrencyCode: true },
    });
    return organization?.baseCurrencyCode ?? "USD";
  }

  private async bankBalanceMap(organizationId: string, db: Database = this.db) {
    const [accounts, balances] = await Promise.all([
      client(db).bankAccount.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, glAccountId: true, openingBalance: true, glAccount: { select: { code: true, normalBalance: true } } },
      }),
      this.balanceMap(organizationId, db),
    ]);
    const map = new Map<string, string>();
    for (const account of accounts) {
      const totals = balances.get(account.glAccount.code) ?? { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0) };
      const movement = signedBalance(totals.debit, totals.credit, account.glAccount.normalBalance);
      map.set(account.id, fixed(decimal(account.openingBalance).add(decimal(movement))));
    }
    return map;
  }

  async listBankAccounts(organizationId: string, query: BankAccountListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["name", "bankName", "accountNumber"]);
    const rows = (await client(this.db).bankAccount.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.includeDeleted ? {} : { deletedAt: null }),
          ...(query.active === undefined ? {} : { isActive: query.active }),
          ...paging.where,
        },
        search,
      ),
      select: bankAccountSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as BankAccountRow[];
    const balances = await this.bankBalanceMap(organizationId);
    return cursorPage(rows, query.limit, (row) => this.mapBankAccount(row, balances));
  }

  async findBankAccount(organizationId: string, id: string, db: Database = this.db): Promise<BankAccountView | null> {
    const row = (await client(db).bankAccount.findFirst({
      where: { id, organizationId },
      select: bankAccountSelect,
    })) as BankAccountRow | null;
    if (!row) {
      return null;
    }
    const balances = await this.bankBalanceMap(organizationId, db);
    return this.mapBankAccount(row, balances);
  }

  async findBankAccountRecord(organizationId: string, id: string, db: Database = this.db): Promise<BankAccountRecord | null> {
    return (await client(db).bankAccount.findFirst({
      where: { id, organizationId, deletedAt: null, isActive: true },
      select: {
        id: true,
        glAccountId: true,
        name: true,
        bankName: true,
        accountNumber: true,
        currencyCode: true,
        openingBalance: true,
        isActive: true,
        deletedAt: true,
        glAccount: { select: { code: true, name: true } },
      },
    })) as BankAccountRecord | null;
  }

  async createBankAccount(organizationId: string, actorId: string, input: CreateBankAccountInput): Promise<BankAccountView> {
    const row = (await client(this.db).bankAccount.create({
      data: {
        organizationId,
        glAccountId: input.glAccountId,
        name: input.name,
        bankName: input.bankName,
        accountNumber: input.accountNumber,
        iban: input.iban,
        branch: input.branch,
        currencyCode: input.currencyCode ?? (await this.baseCurrency(organizationId)),
        openingBalance: input.openingBalance ?? "0",
        createdById: actorId,
        updatedById: actorId,
      },
      select: bankAccountSelect,
    })) as BankAccountRow;
    return this.mapBankAccount(row, new Map());
  }

  async updateBankAccount(organizationId: string, id: string, actorId: string, input: UpdateBankAccountInput): Promise<BankAccountView | null> {
    const result = await client(this.db).bankAccount.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        name: input.name,
        bankName: input.bankName,
        iban: input.iban === null ? null : input.iban ?? undefined,
        branch: input.branch === null ? null : input.branch ?? undefined,
        isActive: input.isActive,
        updatedById: actorId,
      },
    });
    return result.count === 1 ? this.findBankAccount(organizationId, id) : null;
  }

  async bankAccountHasActivity(organizationId: string, id: string): Promise<boolean> {
    const [transactions, deposits, transfers] = await Promise.all([
      client(this.db).bankTransaction.count({ where: { organizationId, bankAccountId: id } }),
      client(this.db).bankDeposit.count({ where: { organizationId, bankAccountId: id } }),
      client(this.db).bankTransfer.count({
        where: { organizationId, OR: [{ fromBankAccountId: id }, { toBankAccountId: id }] },
      }),
    ]);
    return transactions + deposits + transfers > 0;
  }

  async removeBankAccount(organizationId: string, id: string, actorId: string): Promise<boolean> {
    const result = await client(this.db).bankAccount.updateMany({
      where: { id, organizationId, deletedAt: null, transactions: { none: {} }, deposits: { none: {} } },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restoreBankAccount(organizationId: string, id: string, actorId: string): Promise<BankAccountView | null> {
    const result = await client(this.db).bankAccount.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1 ? this.findBankAccount(organizationId, id) : null;
  }

  async listBankTransactions(organizationId: string, query: BankTransactionListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["description", "reference", "category"]);
    const rows = (await client(this.db).bankTransaction.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.bankAccountId ? { bankAccountId: query.bankAccountId } : {}),
          ...(query.direction ? { direction: query.direction } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.sourceType ? { sourceType: query.sourceType } : {}),
          ...paging.where,
        },
        search,
      ),
      select: transactionSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as TransactionRow[];
    return cursorPage(rows, query.limit, (row) => this.mapTransaction(row));
  }

  async findBankTransaction(organizationId: string, id: string): Promise<BankTransactionView | null> {
    const row = (await client(this.db).bankTransaction.findFirst({
      where: { id, organizationId },
      select: transactionSelect,
    })) as TransactionRow | null;
    return row ? this.mapTransaction(row) : null;
  }

  async reconcileBankTransaction(organizationId: string, id: string): Promise<BankTransactionView | null> {
    const result = await client(this.db).bankTransaction.updateMany({
      where: { id, organizationId, status: "PENDING" },
      data: { status: "RECONCILED" },
    });
    return result.count === 1 ? this.findBankTransaction(organizationId, id) : null;
  }

  private async createJournalNumber(organizationId: string, db: Database): Promise<string> {
    return allocateDocumentNumberIn(
      client(db) as Prisma.TransactionClient,
      organizationId,
      documentType("JOURNAL_ENTRY"),
    );
  }

  private async writePostedJournal(
    organizationId: string,
    actorId: string,
    input: {
      sourceType: string;
      sourceId: string;
      entryDate: string;
      description?: string | null;
      currencyCode: string;
      lines: JournalPostingLine[];
    },
    db: Database,
  ) {
    const totals = assertBalanced(input.lines);
    const entryNumber = await this.createJournalNumber(organizationId, db);
    const journal = await client(db).journalEntry.create({
      data: {
        organizationId,
        entryNumber,
        entryDate: dateOnly(input.entryDate),
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        description: input.description ?? null,
        currencyCode: input.currencyCode,
        status: "POSTED",
        debitTotal: totals.debitTotal,
        creditTotal: totals.creditTotal,
        postedAt: new Date(),
        createdById: actorId,
        updatedById: actorId,
        lines: {
          create: input.lines.map((line, index) => ({
            organizationId,
            accountCode: line.accountCode,
            debit: line.debit,
            credit: line.credit,
            memo: line.memo ?? null,
            sortOrder: index,
          })),
        },
      },
      select: { id: true, entryNumber: true },
    });
    return journal;
  }

  private async writeBankActivity(
    organizationId: string,
    actorId: string,
    postings: BankActivityPosting[],
    journalEntryId: string,
    db: Database,
  ) {
    for (const posting of postings) {
      const bankAccount = await client(db).bankAccount.findFirst({
        where: { id: posting.bankAccountId, organizationId },
        select: { openingBalance: true },
      });
      if (!bankAccount) {
        continue;
      }
      const last = await client(db).bankTransaction.findFirst({
        where: { organizationId, bankAccountId: posting.bankAccountId },
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        select: { balanceAfter: true },
      });
      const starting = last ? last.balanceAfter : bankAccount.openingBalance;
      const change = posting.direction === "CREDIT" ? decimal(posting.amount) : decimal(posting.amount).negated();
      const balanceAfter = decimal(starting).add(change);
      await client(db).bankTransaction.create({
        data: {
          organizationId,
          bankAccountId: posting.bankAccountId,
          journalEntryId,
          transactionDate: dateOnly(posting.transactionDate),
          description: posting.description,
          reference: posting.reference ?? null,
          direction: posting.direction,
          amount: posting.amount,
          balanceAfter: balanceAfter.toFixed(4),
          category: posting.category ?? null,
          status: "PENDING",
          sourceType: "JOURNAL_ENTRY",
          sourceId: journalEntryId,
          createdById: actorId,
        },
      });
    }
  }

  async listJournals(organizationId: string, query: JournalListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["entryNumber", "description", "sourceType"]);
    const rows = (await client(this.db).journalEntry.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.sourceType ? { sourceType: query.sourceType } : {}),
          ...paging.where,
        },
        search,
      ),
      select: journalSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as JournalRow[];
    const codes = [...new Set(rows.flatMap((row) => row.lines.map((line) => line.accountCode)))];
    const names = await this.accountNames(organizationId, codes);
    return cursorPage(rows, query.limit, (row) => this.mapJournal(row, names));
  }

  async findJournal(organizationId: string, id: string, db: Database = this.db): Promise<JournalView | null> {
    const row = (await client(db).journalEntry.findFirst({
      where: { id, organizationId },
      select: journalSelect,
    })) as JournalRow | null;
    if (!row) {
      return null;
    }
    const names = await this.accountNames(
      organizationId,
      row.lines.map((line) => line.accountCode),
      db,
    );
    return this.mapJournal(row, names);
  }

  async createJournal(organizationId: string, actorId: string, input: CreateJournalInput): Promise<JournalView> {
    return this.transaction(async (tx) => {
      const sourceId = randomUUID();
      const totals = assertBalanced(input.lines);
      const entryNumber = await this.createJournalNumber(organizationId, tx);
      const journal = await client(tx).journalEntry.create({
        data: {
          organizationId,
          entryNumber,
          entryDate: dateOnly(input.entryDate ?? new Date().toISOString().slice(0, 10)),
          sourceType: "MANUAL_JOURNAL",
          sourceId,
          description: input.description ?? null,
          currencyCode: input.currencyCode ?? (await this.baseCurrency(organizationId, tx)),
          status: "DRAFT",
          debitTotal: totals.debitTotal,
          creditTotal: totals.creditTotal,
          createdById: actorId,
          updatedById: actorId,
          lines: {
            create: input.lines.map((line, index) => ({
              organizationId,
              accountCode: line.accountCode,
              debit: line.debit,
              credit: line.credit,
              memo: line.memo ?? null,
              sortOrder: index,
            })),
          },
        },
        select: { id: true },
      });
      return (await this.findJournal(organizationId, journal.id, tx)) as JournalView;
    });
  }

  async updateJournal(
    organizationId: string,
    id: string,
    actorId: string,
    input: UpdateJournalInput,
  ): Promise<JournalView | null> {
    return this.transaction(async (tx) => {
      const existing = await client(tx).journalEntry.findFirst({
        where: { id, organizationId, status: "DRAFT" },
        select: { id: true, currencyCode: true, sourceId: true },
      });
      if (!existing) {
        return null;
      }
      const lines = input.lines ?? [];
      const totals = input.lines ? assertBalanced(lines) : null;
      await client(tx).journalLine.deleteMany({ where: { organizationId, journalEntryId: id } });
      await client(tx).journalEntry.update({
        where: { id },
        data: {
          entryDate: input.entryDate ? dateOnly(input.entryDate) : undefined,
          description: input.description === null ? null : input.description ?? undefined,
          debitTotal: totals?.debitTotal,
          creditTotal: totals?.creditTotal,
          updatedById: actorId,
          ...(input.lines
            ? {
                lines: {
                  create: lines.map((line, index) => ({
                    organizationId,
                    accountCode: line.accountCode,
                    debit: line.debit,
                    credit: line.credit,
                    memo: line.memo ?? null,
                    sortOrder: index,
                  })),
                },
              }
            : {}),
        },
      });
      return this.findJournal(organizationId, id, tx);
    });
  }

  async postJournal(organizationId: string, id: string, actorId: string): Promise<JournalView | null> {
    return this.transaction(async (tx) => {
      const journal = await client(tx).journalEntry.findFirst({
        where: { id, organizationId, status: "DRAFT" },
        select: journalSelect,
      });
      if (!journal) {
        return null;
      }
      const lines = journal.lines.map((line) => ({
        accountCode: line.accountCode,
        debit: fixed(line.debit),
        credit: fixed(line.credit),
      }));
      const totals = assertBalanced(lines);
      await client(tx).journalEntry.update({
        where: { id },
        data: { status: "POSTED", postedAt: new Date(), debitTotal: totals.debitTotal, creditTotal: totals.creditTotal, updatedById: actorId },
      });
      return this.findJournal(organizationId, id, tx);
    });
  }

  async removeJournal(organizationId: string, id: string): Promise<boolean> {
    const result = await client(this.db).journalEntry.deleteMany({
      where: { id, organizationId, status: "DRAFT", sourceType: "MANUAL_JOURNAL" },
    });
    return result.count === 1;
  }

  async listDeposits(organizationId: string, query: DepositListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["depositNumber", "payerName", "reference"]);
    const rows = (await client(this.db).bankDeposit.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.includeDeleted ? {} : { deletedAt: null }),
          ...(query.bankAccountId ? { bankAccountId: query.bankAccountId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...paging.where,
        },
        search,
      ),
      select: depositSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as DepositRow[];
    return cursorPage(rows, query.limit, (row) => this.mapDeposit(row));
  }

  async findDeposit(organizationId: string, id: string, db: Database = this.db): Promise<DepositView | null> {
    const row = (await client(db).bankDeposit.findFirst({
      where: { id, organizationId },
      select: depositSelect,
    })) as DepositRow | null;
    return row ? this.mapDeposit(row) : null;
  }

  async createDeposit(organizationId: string, actorId: string, input: CreateDepositInput): Promise<DepositView> {
    const number = await allocateDocumentNumberIn(this.db, organizationId, documentType("BANK_DEPOSIT"));
    const row = (await client(this.db).bankDeposit.create({
      data: {
        organizationId,
        depositNumber: number,
        bankAccountId: input.bankAccountId,
        accountId: input.accountId,
        depositDate: dateOnly(input.depositDate ?? new Date().toISOString().slice(0, 10)),
        payerName: input.payerName,
        amount: input.amount,
        currencyCode: input.currencyCode ?? (await this.baseCurrency(organizationId)),
        reference: input.reference,
        notes: input.notes,
        createdById: actorId,
        updatedById: actorId,
      },
      select: depositSelect,
    })) as DepositRow;
    return this.mapDeposit(row);
  }

  async postDeposit(
    organizationId: string,
    actorId: string,
    id: string,
    payload: { lines: JournalPostingLine[]; bankCode: string; description: string },
  ): Promise<DepositView | null> {
    return this.transaction(async (tx) => {
      const deposit = await client(tx).bankDeposit.findFirst({
        where: { id, organizationId, status: "DRAFT", deletedAt: null },
        select: { id: true, bankAccountId: true, depositDate: true, amount: true, currencyCode: true, payerName: true, reference: true },
      });
      if (!deposit) {
        return null;
      }
      const duplicate = await client(tx).journalEntry.findFirst({
        where: { organizationId, sourceType: "BANK_DEPOSIT", sourceId: id },
        select: { id: true },
      });
      if (!duplicate) {
        const journal = await this.writePostedJournal(
          organizationId,
          actorId,
          {
            sourceType: "BANK_DEPOSIT",
            sourceId: id,
            entryDate: deposit.depositDate.toISOString().slice(0, 10),
            description: payload.description,
            currencyCode: deposit.currencyCode,
            lines: payload.lines,
          },
          tx,
        );
        await client(tx).bankDeposit.update({
          where: { id },
          data: { status: "POSTED", postedAt: new Date(), journalEntryId: journal.id, updatedById: actorId },
        });
        await this.writeBankActivity(
          organizationId,
          actorId,
          [
            {
              bankAccountId: deposit.bankAccountId,
              transactionDate: deposit.depositDate.toISOString().slice(0, 10),
              description: `Deposit from ${deposit.payerName ?? "customer"}`,
              reference: deposit.reference,
              direction: "CREDIT",
              amount: fixed(deposit.amount),
              category: payload.bankCode,
            },
          ],
          journal.id,
          tx,
        );
      }
      return this.findDeposit(organizationId, id, tx);
    });
  }

  async removeDeposit(organizationId: string, id: string, actorId: string): Promise<boolean> {
    const result = await client(this.db).bankDeposit.updateMany({
      where: { id, organizationId, status: "DRAFT", deletedAt: null },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restoreDeposit(organizationId: string, id: string, actorId: string): Promise<DepositView | null> {
    const result = await client(this.db).bankDeposit.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1 ? this.findDeposit(organizationId, id) : null;
  }

  async listTransfers(organizationId: string, query: TransferListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["transferNumber", "reference", "notes"]);
    const rows = (await client(this.db).bankTransfer.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.includeDeleted ? {} : { deletedAt: null }),
          ...(query.bankAccountId
            ? { OR: [{ fromBankAccountId: query.bankAccountId }, { toBankAccountId: query.bankAccountId }] }
            : {}),
          ...(query.status ? { status: query.status } : {}),
          ...paging.where,
        },
        search,
      ),
      select: transferSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as TransferRow[];
    return cursorPage(rows, query.limit, (row) => this.mapTransfer(row));
  }

  async findTransfer(organizationId: string, id: string, db: Database = this.db): Promise<TransferView | null> {
    const row = (await client(db).bankTransfer.findFirst({
      where: { id, organizationId },
      select: transferSelect,
    })) as TransferRow | null;
    return row ? this.mapTransfer(row) : null;
  }

  async createTransfer(organizationId: string, actorId: string, input: CreateTransferInput): Promise<TransferView> {
    const number = await allocateDocumentNumberIn(this.db, organizationId, documentType("BANK_TRANSFER"));
    const row = (await client(this.db).bankTransfer.create({
      data: {
        organizationId,
        transferNumber: number,
        fromBankAccountId: input.fromBankAccountId,
        toBankAccountId: input.toBankAccountId,
        transferDate: dateOnly(input.transferDate ?? new Date().toISOString().slice(0, 10)),
        amount: input.amount,
        currencyCode: input.currencyCode ?? (await this.baseCurrency(organizationId)),
        reference: input.reference,
        notes: input.notes,
        createdById: actorId,
        updatedById: actorId,
      },
      select: transferSelect,
    })) as TransferRow;
    return this.mapTransfer(row);
  }

  async postTransfer(
    organizationId: string,
    actorId: string,
    id: string,
    payload: { lines: JournalPostingLine[]; fromCode: string; toCode: string; description: string },
  ): Promise<TransferView | null> {
    return this.transaction(async (tx) => {
      const transfer = await client(tx).bankTransfer.findFirst({
        where: { id, organizationId, status: "DRAFT", deletedAt: null },
        select: {
          id: true,
          fromBankAccountId: true,
          toBankAccountId: true,
          transferDate: true,
          amount: true,
          currencyCode: true,
          reference: true,
        },
      });
      if (!transfer) {
        return null;
      }
      const duplicate = await client(tx).journalEntry.findFirst({
        where: { organizationId, sourceType: "BANK_TRANSFER", sourceId: id },
        select: { id: true },
      });
      if (!duplicate) {
        const journal = await this.writePostedJournal(
          organizationId,
          actorId,
          {
            sourceType: "BANK_TRANSFER",
            sourceId: id,
            entryDate: transfer.transferDate.toISOString().slice(0, 10),
            description: payload.description,
            currencyCode: transfer.currencyCode,
            lines: payload.lines,
          },
          tx,
        );
        await client(tx).bankTransfer.update({
          where: { id },
          data: { status: "POSTED", postedAt: new Date(), journalEntryId: journal.id, updatedById: actorId },
        });
        const date = transfer.transferDate.toISOString().slice(0, 10);
        const amount = fixed(transfer.amount);
        await this.writeBankActivity(
          organizationId,
          actorId,
          [
            {
              bankAccountId: transfer.fromBankAccountId,
              transactionDate: date,
              description: `Transfer to ${payload.toCode}`,
              reference: transfer.reference,
              direction: "DEBIT",
              amount,
              category: payload.fromCode,
            },
            {
              bankAccountId: transfer.toBankAccountId,
              transactionDate: date,
              description: `Transfer from ${payload.fromCode}`,
              reference: transfer.reference,
              direction: "CREDIT",
              amount,
              category: payload.toCode,
            },
          ],
          journal.id,
          tx,
        );
      }
      return this.findTransfer(organizationId, id, tx);
    });
  }

  async removeTransfer(organizationId: string, id: string, actorId: string): Promise<boolean> {
    const result = await client(this.db).bankTransfer.updateMany({
      where: { id, organizationId, status: "DRAFT", deletedAt: null },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restoreTransfer(organizationId: string, id: string, actorId: string): Promise<TransferView | null> {
    const result = await client(this.db).bankTransfer.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1 ? this.findTransfer(organizationId, id) : null;
  }

  async listReceipts(organizationId: string, query: ReceiptListQuery) {
    const paging = pageQuery(query);
    const search = searchWhere(query, ["receiptNumber", "payerName", "reference"]);
    const rows = (await client(this.db).accountingReceipt.findMany({
      where: withSearch(
        {
          organizationId,
          ...(query.includeDeleted ? {} : { deletedAt: null }),
          ...(query.bankAccountId ? { bankAccountId: query.bankAccountId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.method ? { method: query.method } : {}),
          ...paging.where,
        },
        search,
      ),
      select: receiptSelect,
      orderBy: paging.orderBy,
      take: paging.take,
    })) as unknown as ReceiptRow[];
    return cursorPage(rows, query.limit, (row) => this.mapReceipt(row));
  }

  async findReceipt(organizationId: string, id: string, db: Database = this.db): Promise<ReceiptView | null> {
    const row = (await client(db).accountingReceipt.findFirst({
      where: { id, organizationId },
      select: receiptSelect,
    })) as ReceiptRow | null;
    return row ? this.mapReceipt(row) : null;
  }

  async createReceipt(organizationId: string, actorId: string, input: CreateReceiptInput): Promise<ReceiptView> {
    const number = await allocateDocumentNumberIn(this.db, organizationId, documentType("ACCOUNTING_RECEIPT"));
    const row = (await client(this.db).accountingReceipt.create({
      data: {
        organizationId,
        receiptNumber: number,
        accountId: input.accountId,
        bankAccountId: input.bankAccountId,
        receiptDate: dateOnly(input.receiptDate ?? new Date().toISOString().slice(0, 10)),
        payerName: input.payerName,
        method: input.method,
        amount: input.amount,
        currencyCode: input.currencyCode ?? (await this.baseCurrency(organizationId)),
        reference: input.reference,
        notes: input.notes,
        createdById: actorId,
        updatedById: actorId,
      },
      select: receiptSelect,
    })) as ReceiptRow;
    return this.mapReceipt(row);
  }

  async postReceipt(
    organizationId: string,
    actorId: string,
    id: string,
    payload: { lines: JournalPostingLine[]; debitCode: string; bankAccountId: string | null; description: string },
  ): Promise<ReceiptView | null> {
    return this.transaction(async (tx) => {
      const receipt = await client(tx).accountingReceipt.findFirst({
        where: { id, organizationId, status: "DRAFT", deletedAt: null },
        select: { id: true, receiptDate: true, amount: true, currencyCode: true, payerName: true, reference: true },
      });
      if (!receipt) {
        return null;
      }
      const duplicate = await client(tx).journalEntry.findFirst({
        where: { organizationId, sourceType: "ACCOUNTING_RECEIPT", sourceId: id },
        select: { id: true },
      });
      if (!duplicate) {
        const journal = await this.writePostedJournal(
          organizationId,
          actorId,
          {
            sourceType: "ACCOUNTING_RECEIPT",
            sourceId: id,
            entryDate: receipt.receiptDate.toISOString().slice(0, 10),
            description: payload.description,
            currencyCode: receipt.currencyCode,
            lines: payload.lines,
          },
          tx,
        );
        await client(tx).accountingReceipt.update({
          where: { id },
          data: { status: "POSTED", postedAt: new Date(), journalEntryId: journal.id, updatedById: actorId },
        });
        if (payload.bankAccountId) {
          await this.writeBankActivity(
            organizationId,
            actorId,
            [
              {
                bankAccountId: payload.bankAccountId,
                transactionDate: receipt.receiptDate.toISOString().slice(0, 10),
                description: `Receipt from ${receipt.payerName}`,
                reference: receipt.reference,
                direction: "CREDIT",
                amount: fixed(receipt.amount),
                category: payload.debitCode,
              },
            ],
            journal.id,
            tx,
          );
        }
      }
      return this.findReceipt(organizationId, id, tx);
    });
  }

  async removeReceipt(organizationId: string, id: string, actorId: string): Promise<boolean> {
    const result = await client(this.db).accountingReceipt.updateMany({
      where: { id, organizationId, status: "DRAFT", deletedAt: null },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  async restoreReceipt(organizationId: string, id: string, actorId: string): Promise<ReceiptView | null> {
    const result = await client(this.db).accountingReceipt.updateMany({
      where: { id, organizationId, deletedAt: { not: null } },
      data: { deletedAt: null, updatedById: actorId },
    });
    return result.count === 1 ? this.findReceipt(organizationId, id) : null;
  }

  async formOptions(organizationId: string): Promise<FormOptions> {
    const [accounts, bankAccounts, currencies] = await Promise.all([
      client(this.db).accountingAccount.findMany({
        where: { organizationId, deletedAt: null, isActive: true },
        select: { id: true, code: true, name: true, accountType: true, isBank: true, isCash: true },
        orderBy: { code: "asc" },
      }),
      client(this.db).bankAccount.findMany({
        where: { organizationId, deletedAt: null, isActive: true },
        select: { id: true, name: true, accountNumber: true, currencyCode: true, glAccount: { select: { code: true } } },
        orderBy: { name: "asc" },
      }),
      client(this.db).currency.findMany({ where: { isActive: true }, select: { code: true }, orderBy: { code: "asc" } }),
    ]);
    return {
      accounts,
      bankAccounts: bankAccounts.map((bank) => ({
        id: bank.id,
        name: bank.name,
        accountNumber: bank.accountNumber,
        currencyCode: bank.currencyCode,
        glAccountCode: bank.glAccount.code,
      })),
      currencies: [...new Set([...currencies.map((currency) => currency.code), await this.baseCurrency(organizationId)])].sort(),
      accountTypes: ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] })),
      normalBalances: NORMAL_BALANCES.map((value) => ({ value, label: labelize(value) })),
      statuses: DOCUMENT_STATUSES.map((value) => ({ value, label: labelize(value) })),
      transactionStatuses: BANK_TRANSACTION_STATUSES.map((value) => ({ value, label: labelize(value) })),
      receiptMethods: RECEIPT_METHODS.map((value) => ({ value, label: RECEIPT_METHOD_LABELS[value] })),
    };
  }

  async dashboard(organizationId: string): Promise<DashboardSummary> {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [bankAccounts, accountBalances, journalCount, pendingCount, depositSum, receiptSum, transferSum, recent, monthlyRows] =
      await Promise.all([
        client(this.db).bankAccount.findMany({
          where: { organizationId, deletedAt: null, isActive: true },
          select: bankAccountSelect,
          orderBy: { name: "asc" },
        }),
        this.accountBalances(organizationId),
        client(this.db).journalEntry.count({ where: { organizationId, status: "POSTED" } }),
        client(this.db).bankTransaction.count({ where: { organizationId, status: "PENDING" } }),
        client(this.db).bankDeposit.aggregate({ where: { organizationId, depositDate: { gte: monthStart }, status: "POSTED" }, _sum: { amount: true } }),
        client(this.db).accountingReceipt.aggregate({ where: { organizationId, receiptDate: { gte: monthStart }, status: "POSTED" }, _sum: { amount: true } }),
        client(this.db).bankTransfer.aggregate({ where: { organizationId, transferDate: { gte: monthStart }, status: "POSTED" }, _sum: { amount: true } }),
        client(this.db).bankTransaction.findMany({
          where: { organizationId },
          select: transactionSelect,
          orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
          take: 8,
        }),
        client(this.db).journalLine.findMany({
          where: { organizationId, journalEntry: { status: "POSTED", entryDate: { gte: new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)) } } },
          select: { debit: true, credit: true, journalEntry: { select: { entryDate: true } } },
        }),
      ]);
    const balances = await this.bankBalanceMap(organizationId);
    const bankBalance = bankAccounts.reduce((sum, bank) => sum.add(decimal(balances.get(bank.id) ?? bank.openingBalance)), new Prisma.Decimal(0));
    const cashBalance = accountBalances
      .filter((account) => account.accountType === "ASSET" && account.isCash)
      .reduce((sum, account) => sum.add(decimal(account.balance)), new Prisma.Decimal(0));
    const monthlyMap = new Map<string, { debits: Prisma.Decimal; credits: Prisma.Decimal }>();
    for (const row of monthlyRows) {
      const key = row.journalEntry.entryDate.toISOString().slice(0, 7);
      const current = monthlyMap.get(key) ?? { debits: new Prisma.Decimal(0), credits: new Prisma.Decimal(0) };
      current.debits = current.debits.add(row.debit);
      current.credits = current.credits.add(row.credit);
      monthlyMap.set(key, current);
    }
    const monthly = [...monthlyMap.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .slice(-12)
      .map(([month, totals]) => ({ month, debits: totals.debits.toFixed(4), credits: totals.credits.toFixed(4) }));
    return {
      generatedAt: now.toISOString(),
      currencyCode: await this.baseCurrency(organizationId),
      totals: {
        bankBalance: bankBalance.toFixed(4),
        cashBalance: cashBalance.toFixed(4),
        postedJournals: journalCount,
        pendingTransactions: pendingCount,
        depositsThisMonth: fixed(depositSum._sum.amount ?? new Prisma.Decimal(0)),
        receiptsThisMonth: fixed(receiptSum._sum.amount ?? new Prisma.Decimal(0)),
        transfersThisMonth: fixed(transferSum._sum.amount ?? new Prisma.Decimal(0)),
      },
      accountBalances,
      monthly,
      recentActivity: (recent as TransactionRow[]).map((row) => this.mapTransaction(row)),
      bankAccounts: (bankAccounts as BankAccountRow[]).map((row) => this.mapBankAccount(row, balances)),
    };
  }
}

export function accountingIdempotencyScopeFor(type: string): { scope: string; entityType: string } {
  const scopes: Record<string, { scope: string; entityType: string }> = {
    account: { scope: "accounting-accounts", entityType: "ACCOUNTING_ACCOUNT" },
    bankAccount: { scope: "accounting-bank-accounts", entityType: "BANK_ACCOUNT" },
    journal: { scope: "accounting-journals", entityType: "JOURNAL_ENTRY" },
    deposit: { scope: "accounting-deposits", entityType: "BANK_DEPOSIT" },
    transfer: { scope: "accounting-transfers", entityType: "BANK_TRANSFER" },
    receipt: { scope: "accounting-receipts", entityType: "ACCOUNTING_RECEIPT" },
  };
  return scopes[type] ?? { scope: "accounting", entityType: "ACCOUNTING_DOCUMENT" };
}
