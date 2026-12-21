import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { ConflictError, NotFoundError, UnauthorizedError, ValidationFailedError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { addDays, today } from "../../common/sales/totals";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import { validate } from "../../common/validation/validate";
import { requireAnyPermission, requirePermission } from "../../middleware/authorize";

export const BANK_STATEMENT_FORMATS = ["MBL", "AL_BARAKA", "HBL", "FAYSAL", "GENERIC_CSV"] as const;
export type BankStatementFormat = (typeof BANK_STATEMENT_FORMATS)[number];

const importStatementSchema = z.strictObject({
  bankAccountId: z.uuid(),
  format: z.enum(BANK_STATEMENT_FORMATS),
  assignedUserId: z.uuid().optional(),
  csvContent: z.string().trim().min(5, "Paste or upload statement CSV rows").max(500_000),
});

const linkBankTxnSchema = z.strictObject({
  entityType: z.enum(["INVOICE", "EXPENSE", "VENDOR_BILL"]),
  entityId: z.uuid(),
});

const createCreditCardSchema = z.strictObject({
  name: z.string().trim().min(2).max(160),
  issuerBank: z.string().trim().min(2).max(160),
  cardLast4: z.string().trim().min(4).max(8),
  glAccountId: z.uuid().optional(),
  currencyCode: z.string().trim().length(3).optional(),
  creditLimit: z.string().trim().regex(/^\d{1,15}(\.\d{1,4})?$/).optional(),
});

const createCardTxnSchema = z.strictObject({
  cardAccountId: z.uuid(),
  transactionDate: z.iso.date().optional(),
  merchant: z.string().trim().min(2).max(200),
  description: z.string().trim().max(500).optional(),
  reference: z.string().trim().max(120).optional(),
  direction: z.enum(["CHARGE", "SETTLEMENT", "REFUND"]).default("CHARGE"),
  amount: z.string().trim().regex(/^\d{1,15}(\.\d{1,4})?$/).refine((v) => Number(v) > 0, "Amount must be > 0"),
  linkedEntityType: z.enum(["VENDOR_BILL", "INVOICE", "EXPENSE"]).optional(),
  linkedEntityId: z.uuid().optional(),
});

const linkCardTxnSchema = z.strictObject({
  entityType: z.enum(["VENDOR_BILL", "INVOICE", "EXPENSE"]),
  entityId: z.uuid(),
});

const idParamSchema = z.object({ id: z.uuid() });

function orgId(req: Request): string {
  if (!req.auth?.organizationId) throw new UnauthorizedError();
  return req.auth.organizationId;
}

function userId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === "," || ch === "\t") && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseMoney(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  const val = Number.parseFloat(cleaned);
  return Number.isFinite(val) ? val : 0;
}

function parseStatementDate(raw: string | undefined): string {
  if (!raw) return today();
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return today();
}

interface ParsedStatementRow {
  transactionDate: string;
  description: string;
  reference: string | null;
  direction: "DEBIT" | "CREDIT";
  amount: string;
}

function parseBankCsv(csvContent: string, format: BankStatementFormat): ParsedStatementRow[] {
  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new ValidationFailedError({ csvContent: ["Statement must contain a header row and at least one transaction row"] });
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const findCol = (candidates: string[]) => headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const dateCol = findCol(["transactiondate", "valuedate", "postdate", "date"]);
  const descCol = findCol(["description", "particulars", "narration", "details", "memo"]);
  const refCol = findCol(["reference", "cheque", "refno", "ref"]);
  const debitCol = findCol(["debit", "withdrawal", "dr", "paidout"]);
  const creditCol = findCol(["credit", "deposit", "cr", "paidin"]);
  const amountCol = findCol(["amount"]);

  const rows: ParsedStatementRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.every((c) => c === "")) continue;

    const dateVal = parseStatementDate(dateCol >= 0 ? cols[dateCol] : cols[0]);
    const descVal = (descCol >= 0 ? cols[descCol] : cols[1]) || `${format} Statement Entry`;
    const refVal = refCol >= 0 && cols[refCol] ? cols[refCol].slice(0, 120) : null;

    let direction: "DEBIT" | "CREDIT" = "DEBIT";
    let amt = 0;

    if (debitCol >= 0 || creditCol >= 0) {
      const dr = debitCol >= 0 ? Math.abs(parseMoney(cols[debitCol])) : 0;
      const cr = creditCol >= 0 ? Math.abs(parseMoney(cols[creditCol])) : 0;
      if (cr > 0 && dr === 0) {
        direction = "CREDIT";
        amt = cr;
      } else if (dr > 0) {
        direction = "DEBIT";
        amt = dr;
      }
    } else if (amountCol >= 0) {
      const signed = parseMoney(cols[amountCol]);
      direction = signed >= 0 ? "CREDIT" : "DEBIT";
      amt = Math.abs(signed);
    }

    if (amt <= 0) continue;
    rows.push({
      transactionDate: dateVal,
      description: descVal.slice(0, 300),
      reference: refVal,
      direction,
      amount: amt.toFixed(4),
    });
  }

  if (rows.length === 0) {
    throw new ValidationFailedError({ csvContent: ["No valid non-zero transactions found in the uploaded statement"] });
  }
  return rows;
}

export function attachReconciliationAndCreditCardRoutes(router: Router, db: PrismaClient): void {
  router.get(
    "/bank-activity/link-options",
    requirePermission("accounting:read"),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const [invoices, expenses, vendorBills, users] = await Promise.all([
        db.invoice.findMany({
          where: { organizationId, deletedAt: null, status: { not: "VOID" } },
          orderBy: { issueDate: "desc" },
          take: 150,
          select: {
            id: true,
            invoiceNumber: true,
            total: true,
            amountPaid: true,
            currencyCode: true,
            status: true,
            customer: { select: { displayName: true } },
          },
        }),
        db.expense.findMany({
          where: { organizationId, deletedAt: null, status: { not: "VOID" } },
          orderBy: { expenseDate: "desc" },
          take: 150,
          select: {
            id: true,
            expenseNumber: true,
            payee: true,
            total: true,
            currencyCode: true,
            status: true,
          },
        }),
        db.vendorBill.findMany({
          where: { organizationId, deletedAt: null, status: { not: "VOID" } },
          orderBy: { billDate: "desc" },
          take: 150,
          select: {
            id: true,
            billNumber: true,
            total: true,
            amountPaid: true,
            currencyCode: true,
            status: true,
            vendor: { select: { name: true, displayName: true } },
          },
        }),
        db.user.findMany({
          where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
          orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
          select: { id: true, firstName: true, lastName: true, email: true },
        }),
      ]);
      sendSuccess(res, {
        message: "Bank reconciliation link options",
        data: { invoices, expenses, vendorBills, users },
      });
    }),
  );

  router.post(
    "/bank-activity/import",
    requireAnyPermission("accounting:create", "accounting:manage"),
    validate({ body: importStatementSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const actorId = userId(req);
      const body = req.validated?.body as z.infer<typeof importStatementSchema>;
      const parsed = parseBankCsv(body.csvContent, body.format);
      const assigneeId = body.assignedUserId ?? actorId;

      const created = await db.$transaction(async (tx) => {
        const bank = await tx.bankAccount.findFirst({
          where: { id: body.bankAccountId, organizationId, deletedAt: null },
          select: { id: true, name: true, openingBalance: true, currencyCode: true },
        });
        if (!bank) throw new NotFoundError("Bank account not found");

        const latest = await tx.bankTransaction.findFirst({
          where: { organizationId, bankAccountId: bank.id },
          orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
          select: { balanceAfter: true },
        });
        let runningBalance = new Prisma.Decimal(latest?.balanceAfter ?? bank.openingBalance);
        const imported: Array<{ id: string; taskId: string; taskNumber: string }> = [];

        for (const row of parsed) {
          const amt = new Prisma.Decimal(row.amount);
          runningBalance = row.direction === "CREDIT" ? runningBalance.add(amt) : runningBalance.sub(amt);
          const txnId = randomUUID();
          const taskNumber = await allocateDocumentNumberIn(tx, organizationId, "TASK");
          const task = await tx.task.create({
            data: {
              organizationId,
              taskNumber,
              title: `Reconcile ${body.format} ${row.direction}: ${row.description.slice(0, 80)}`,
              description: `Bank Account: ${bank.name} | Format: ${body.format} | Date: ${row.transactionDate} | Amount: ${bank.currencyCode} ${row.amount} | Ref: ${row.reference ?? "N/A"}. Link this transaction to an Invoice, Expense, or Vendor Bill.`,
              status: "TODO",
              priority: "MEDIUM",
              assignedUserId: assigneeId,
              startDate: new Date(`${row.transactionDate}T00:00:00.000Z`),
              dueDate: new Date(`${addDays(row.transactionDate, 2)}T00:00:00.000Z`),
              createdById: actorId,
              updatedById: actorId,
            },
            select: { id: true, taskNumber: true },
          });

          await tx.bankTransaction.create({
            data: {
              id: txnId,
              organizationId,
              bankAccountId: bank.id,
              transactionDate: new Date(`${row.transactionDate}T00:00:00.000Z`),
              description: row.description,
              reference: row.reference,
              direction: row.direction,
              amount: row.amount,
              balanceAfter: runningBalance.toFixed(4),
              category: `${body.format} Import`,
              status: "PENDING",
              sourceType: "BANK_STATEMENT_IMPORT",
              sourceId: txnId,
              bankFormat: body.format,
              taskId: task.id,
              createdById: actorId,
            },
          });

          imported.push({ id: txnId, taskId: task.id, taskNumber: task.taskNumber });
        }

        return imported;
      });

      sendSuccess(
        res,
        {
          message: `Imported ${created.length} bank transactions and generated ${created.length} reconciliation tasks`,
          data: { importedCount: created.length, items: created },
        },
        201,
      );
    }),
  );

  router.post(
    "/bank-activity/:id/link",
    requireAnyPermission("accounting:update", "accounting:manage"),
    validate({ params: idParamSchema, body: linkBankTxnSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const actorId = userId(req);
      const { id } = req.validated?.params as { id: string };
      const body = req.validated?.body as z.infer<typeof linkBankTxnSchema>;

      const updated = await db.$transaction(async (tx) => {
        const txn = await tx.bankTransaction.findFirst({
          where: { id, organizationId },
          select: { id: true, taskId: true },
        });
        if (!txn) throw new NotFoundError("Bank transaction not found");

        let label: string;
        if (body.entityType === "INVOICE") {
          const inv = await tx.invoice.findFirst({
            where: { id: body.entityId, organizationId, deletedAt: null },
            select: { invoiceNumber: true },
          });
          if (!inv) throw new NotFoundError("Invoice not found");
          label = inv.invoiceNumber;
        } else if (body.entityType === "EXPENSE") {
          const exp = await tx.expense.findFirst({
            where: { id: body.entityId, organizationId, deletedAt: null },
            select: { expenseNumber: true },
          });
          if (!exp) throw new NotFoundError("Expense not found");
          label = exp.expenseNumber;
        } else {
          const bill = await tx.vendorBill.findFirst({
            where: { id: body.entityId, organizationId, deletedAt: null },
            select: { billNumber: true },
          });
          if (!bill) throw new NotFoundError("Vendor bill not found");
          label = bill.billNumber;
        }

        const saved = await tx.bankTransaction.update({
          where: { id: txn.id },
          data: {
            linkedEntityType: body.entityType,
            linkedEntityId: body.entityId,
            linkedEntityLabel: label,
            status: "RECONCILED",
            reconciledAt: new Date(),
            reconciledById: actorId,
          },
        });

        if (txn.taskId) {
          await tx.task.updateMany({
            where: { id: txn.taskId, organizationId },
            data: { status: "DONE", completedAt: new Date(), updatedById: actorId },
          });
        }

        return saved;
      });

      sendSuccess(res, { message: "Bank transaction linked and reconciled", data: updated });
    }),
  );

  // Corporate Credit Card Accounts & Transactions
  router.get(
    "/credit-cards",
    requirePermission("accounting:read"),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const cards = await db.creditCardAccount.findMany({
        where: { organizationId, deletedAt: null },
        orderBy: { name: "asc" },
        include: {
          glAccount: { select: { id: true, code: true, name: true } },
          transactions: { select: { direction: true, amount: true } },
          _count: { select: { transactions: true } },
        },
      });
      const data = cards.map((card) => {
        const balance = card.transactions.reduce((sum, txn) => {
          const amt = Number(txn.amount);
          return txn.direction === "CHARGE" ? sum + amt : sum - amt;
        }, 0);
        return {
          id: card.id,
          name: card.name,
          issuerBank: card.issuerBank,
          cardLast4: card.cardLast4,
          currencyCode: card.currencyCode,
          creditLimit: card.creditLimit.toString(),
          currentBalance: balance.toFixed(4),
          isActive: card.isActive,
          glAccount: card.glAccount,
          transactionCount: card._count.transactions,
        };
      });
      sendSuccess(res, { message: "Credit card accounts", data: { items: data } });
    }),
  );

  router.post(
    "/credit-cards",
    requirePermission("accounting:create"),
    validate({ body: createCreditCardSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const actorId = userId(req);
      const body = req.validated?.body as z.infer<typeof createCreditCardSchema>;

      const org = await db.organization.findUnique({
        where: { id: organizationId },
        select: { baseCurrencyCode: true },
      });
      const glAccount = body.glAccountId
        ? await db.accountingAccount.findFirst({ where: { id: body.glAccountId, organizationId } })
        : await db.accountingAccount.findFirst({
            where: { organizationId, deletedAt: null, code: { in: ["21000", "20100"] } },
            orderBy: { code: "desc" },
          });
      if (!glAccount) {
        throw new ValidationFailedError({ glAccountId: ["Create a Liability GL account (e.g. 21000) first"] });
      }

      const card = await db.creditCardAccount.create({
        data: {
          organizationId,
          glAccountId: glAccount.id,
          name: body.name,
          issuerBank: body.issuerBank,
          cardLast4: body.cardLast4,
          currencyCode: (body.currencyCode ?? org?.baseCurrencyCode ?? "PKR").toUpperCase(),
          creditLimit: body.creditLimit ?? "0",
          createdById: actorId,
          updatedById: actorId,
        },
      });
      sendSuccess(res, { message: "Credit card created", data: card }, 201);
    }),
  );

  router.get(
    "/credit-cards/transactions",
    requirePermission("accounting:read"),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const cardAccountId = typeof req.query.cardAccountId === "string" ? req.query.cardAccountId : undefined;
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const items = await db.creditCardTransaction.findMany({
        where: {
          organizationId,
          ...(cardAccountId ? { cardAccountId } : {}),
          ...(status ? { status: status as never } : {}),
        },
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        take: 150,
        include: {
          cardAccount: { select: { id: true, name: true, issuerBank: true, cardLast4: true } },
          journalEntry: { select: { id: true, entryNumber: true } },
        },
      });
      sendSuccess(res, { message: "Credit card transactions", data: { items } });
    }),
  );

  router.post(
    "/credit-cards/transactions",
    requirePermission("accounting:create"),
    validate({ body: createCardTxnSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const actorId = userId(req);
      const body = req.validated?.body as z.infer<typeof createCardTxnSchema>;

      const card = await db.creditCardAccount.findFirst({
        where: { id: body.cardAccountId, organizationId, deletedAt: null },
        select: { id: true, currencyCode: true },
      });
      if (!card) throw new NotFoundError("Credit card account not found");

      let linkedLabel: string | null = null;
      if (body.linkedEntityType && body.linkedEntityId) {
        linkedLabel = await resolveEntityLabel(db, organizationId, body.linkedEntityType, body.linkedEntityId);
      }

      const txn = await db.creditCardTransaction.create({
        data: {
          organizationId,
          cardAccountId: card.id,
          transactionDate: new Date(`${body.transactionDate ?? today()}T00:00:00.000Z`),
          merchant: body.merchant,
          description: body.description ?? null,
          reference: body.reference ?? null,
          direction: body.direction,
          amount: body.amount,
          currencyCode: card.currencyCode,
          linkedEntityType: body.linkedEntityType ?? null,
          linkedEntityId: body.linkedEntityId ?? null,
          linkedEntityLabel: linkedLabel,
          status: linkedLabel ? "LINKED" : "UNLINKED",
          createdById: actorId,
          updatedById: actorId,
        },
        include: {
          cardAccount: { select: { id: true, name: true, issuerBank: true, cardLast4: true } },
          journalEntry: { select: { id: true, entryNumber: true } },
        },
      });
      sendSuccess(res, { message: "Credit card transaction recorded", data: txn }, 201);
    }),
  );

  router.post(
    "/credit-cards/transactions/:id/link",
    requireAnyPermission("accounting:update", "accounting:manage"),
    validate({ params: idParamSchema, body: linkCardTxnSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const actorId = userId(req);
      const { id } = req.validated?.params as { id: string };
      const body = req.validated?.body as z.infer<typeof linkCardTxnSchema>;

      const existing = await db.creditCardTransaction.findFirst({ where: { id, organizationId } });
      if (!existing) throw new NotFoundError("Credit card transaction not found");

      const label = await resolveEntityLabel(db, organizationId, body.entityType, body.entityId);
      const updated = await db.creditCardTransaction.update({
        where: { id },
        data: {
          linkedEntityType: body.entityType,
          linkedEntityId: body.entityId,
          linkedEntityLabel: label,
          status: existing.status === "POSTED" ? "POSTED" : "LINKED",
          updatedById: actorId,
        },
        include: {
          cardAccount: { select: { id: true, name: true, issuerBank: true, cardLast4: true } },
          journalEntry: { select: { id: true, entryNumber: true } },
        },
      });
      sendSuccess(res, { message: "Credit card transaction linked", data: updated });
    }),
  );

  router.post(
    "/credit-cards/transactions/:id/post",
    requireAnyPermission("accounting:post", "accounting:manage"),
    validate({ params: idParamSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = orgId(req);
      const actorId = userId(req);
      const { id } = req.validated?.params as { id: string };

      const posted = await db.$transaction(async (tx) => {
        const txn = await tx.creditCardTransaction.findFirst({
          where: { id, organizationId },
          include: { cardAccount: { include: { glAccount: { select: { code: true } } } } },
        });
        if (!txn) throw new NotFoundError("Credit card transaction not found");
        if (txn.status === "POSTED") {
          throw new ConflictError("Credit card transaction is already posted");
        }

        const cardGl = txn.cardAccount.glAccount.code;
        const counterAccount =
          txn.direction === "SETTLEMENT"
            ? "10100"
            : txn.linkedEntityType === "VENDOR_BILL"
              ? "20100"
              : txn.linkedEntityType === "INVOICE"
                ? "11000"
                : "60000";

        const debitAccount = txn.direction === "CHARGE" ? counterAccount : cardGl;
        const creditAccount = txn.direction === "CHARGE" ? cardGl : counterAccount;

        const entryNumber = await allocateDocumentNumberIn(tx, organizationId, "JOURNAL_ENTRY");
        const journal = await tx.journalEntry.create({
          data: {
            organizationId,
            entryNumber,
            entryDate: txn.transactionDate,
            sourceType: "CREDIT_CARD_TXN",
            sourceId: txn.id,
            description: `Card ${txn.cardAccount.name} (${txn.cardAccount.cardLast4}): ${txn.merchant}`,
            currencyCode: txn.currencyCode,
            status: "POSTED",
            debitTotal: txn.amount,
            creditTotal: txn.amount,
            postedAt: new Date(),
            createdById: actorId,
            updatedById: actorId,
            lines: {
              create: [
                { organizationId, accountCode: debitAccount, debit: txn.amount, credit: 0, memo: txn.merchant, sortOrder: 0 },
                { organizationId, accountCode: creditAccount, debit: 0, credit: txn.amount, memo: txn.merchant, sortOrder: 1 },
              ],
            },
          },
          select: { id: true },
        });

        return tx.creditCardTransaction.update({
          where: { id: txn.id },
          data: { status: "POSTED", postedAt: new Date(), journalEntryId: journal.id, updatedById: actorId },
          include: {
            cardAccount: { select: { id: true, name: true, issuerBank: true, cardLast4: true } },
            journalEntry: { select: { id: true, entryNumber: true } },
          },
        });
      });

      sendSuccess(res, { message: "Credit card transaction posted to GL", data: posted });
    }),
  );
}

async function resolveEntityLabel(
  db: PrismaClient,
  organizationId: string,
  entityType: "VENDOR_BILL" | "INVOICE" | "EXPENSE",
  entityId: string,
): Promise<string> {
  if (entityType === "INVOICE") {
    const inv = await db.invoice.findFirst({
      where: { id: entityId, organizationId, deletedAt: null },
      select: { invoiceNumber: true },
    });
    if (!inv) throw new NotFoundError("Invoice not found");
    return inv.invoiceNumber;
  }
  if (entityType === "EXPENSE") {
    const exp = await db.expense.findFirst({
      where: { id: entityId, organizationId, deletedAt: null },
      select: { expenseNumber: true },
    });
    if (!exp) throw new NotFoundError("Expense not found");
    return exp.expenseNumber;
  }
  const bill = await db.vendorBill.findFirst({
    where: { id: entityId, organizationId, deletedAt: null },
    select: { billNumber: true },
  });
  if (!bill) throw new NotFoundError("Vendor bill not found");
  return bill.billNumber;
}
