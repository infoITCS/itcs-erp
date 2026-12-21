import { Router, type RequestHandler } from "express";
import { withIdempotency, type IdempotencyService } from "../../common/idempotency";
import { validate } from "../../common/validation/validate";
import { authenticate } from "../../middleware/authenticate";
import { requireAnyPermission, requirePermission } from "../../middleware/authorize";
import type { PrismaClient } from "@prisma/client";
import { AccountingController } from "./controller";
import { attachReconciliationAndCreditCardRoutes } from "./reconciliation-creditcard";
import type { AccountingService } from "./service";
import {
  accountListQuerySchema,
  accountingIdParamSchema,
  bankAccountListQuerySchema,
  bankTransactionListQuerySchema,
  createAccountSchema,
  createBankAccountSchema,
  createDepositSchema,
  createJournalSchema,
  createReceiptSchema,
  createTransferSchema,
  depositListQuerySchema,
  journalListQuerySchema,
  postDocumentSchema,
  receiptListQuerySchema,
  transferListQuerySchema,
  updateAccountSchema,
  updateBankAccountSchema,
  updateJournalSchema,
} from "./validation";

export function createAccountingRoutes(
  serviceOrController: AccountingService | AccountingController,
  idempotency?: IdempotencyService,
  db?: PrismaClient,
): Router {
  const controller =
    serviceOrController instanceof AccountingController
      ? serviceOrController
      : new AccountingController(serviceOrController);
  const router = Router();
  router.use(authenticate);
  const idempotent = (scope: string, entityType: string): RequestHandler =>
    idempotency ? withIdempotency(idempotency, scope, entityType) : (_req, _res, next) => next();
  const canPost = () => requireAnyPermission("accounting:post", "accounting:manage");
  const canRestore = () => requireAnyPermission("accounting:restore", "accounting:manage");
  const canDelete = () => requireAnyPermission("accounting:delete", "accounting:manage");

  router.get("/dashboard", requirePermission("accounting:read"), controller.dashboard);
  router.get("/form-options", requirePermission("accounting:read"), controller.formOptions);
  if (db) {
    attachReconciliationAndCreditCardRoutes(router, db);
  }

  router.get(
    "/accounts",
    requirePermission("accounting:read"),
    validate({ query: accountListQuerySchema }),
    controller.listAccounts,
  );
  router.post(
    "/accounts",
    requirePermission("accounting:create"),
    idempotent("accounting-accounts", "ACCOUNTING_ACCOUNT"),
    validate({ body: createAccountSchema }),
    controller.createAccount,
  );
  router.get(
    "/accounts/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getAccount,
  );
  router.patch(
    "/accounts/:id",
    requirePermission("accounting:update"),
    validate({ params: accountingIdParamSchema, body: updateAccountSchema }),
    controller.updateAccount,
  );
  router.delete(
    "/accounts/:id",
    canDelete(),
    validate({ params: accountingIdParamSchema }),
    controller.removeAccount,
  );
  router.post(
    "/accounts/:id/restore",
    canRestore(),
    validate({ params: accountingIdParamSchema }),
    controller.restoreAccount,
  );

  router.get(
    "/bank-accounts",
    requirePermission("accounting:read"),
    validate({ query: bankAccountListQuerySchema }),
    controller.listBankAccounts,
  );
  router.post(
    "/bank-accounts",
    requirePermission("accounting:create"),
    idempotent("accounting-bank-accounts", "BANK_ACCOUNT"),
    validate({ body: createBankAccountSchema }),
    controller.createBankAccount,
  );
  router.get(
    "/bank-accounts/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getBankAccount,
  );
  router.patch(
    "/bank-accounts/:id",
    requirePermission("accounting:update"),
    validate({ params: accountingIdParamSchema, body: updateBankAccountSchema }),
    controller.updateBankAccount,
  );
  router.delete(
    "/bank-accounts/:id",
    canDelete(),
    validate({ params: accountingIdParamSchema }),
    controller.removeBankAccount,
  );
  router.post(
    "/bank-accounts/:id/restore",
    canRestore(),
    validate({ params: accountingIdParamSchema }),
    controller.restoreBankAccount,
  );

  router.get(
    "/bank-activity",
    requirePermission("accounting:read"),
    validate({ query: bankTransactionListQuerySchema }),
    controller.listBankTransactions,
  );
  router.get(
    "/bank-activity/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getBankTransaction,
  );
  router.post(
    "/bank-activity/:id/reconcile",
    requireAnyPermission("accounting:update", "accounting:manage"),
    validate({ params: accountingIdParamSchema }),
    controller.reconcileBankTransaction,
  );

  router.get(
    "/journals",
    requirePermission("accounting:read"),
    validate({ query: journalListQuerySchema }),
    controller.listJournals,
  );
  router.post(
    "/journals",
    requirePermission("accounting:create"),
    idempotent("accounting-journals", "JOURNAL_ENTRY"),
    validate({ body: createJournalSchema }),
    controller.createJournal,
  );
  router.get(
    "/journals/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getJournal,
  );
  router.patch(
    "/journals/:id",
    requirePermission("accounting:update"),
    validate({ params: accountingIdParamSchema, body: updateJournalSchema }),
    controller.updateJournal,
  );
  router.post(
    "/journals/:id/post",
    canPost(),
    idempotent("accounting-journal-postings", "JOURNAL_ENTRY"),
    validate({ params: accountingIdParamSchema }),
    controller.postJournal,
  );
  router.delete(
    "/journals/:id",
    canDelete(),
    validate({ params: accountingIdParamSchema }),
    controller.removeJournal,
  );

  router.get(
    "/deposits",
    requirePermission("accounting:read"),
    validate({ query: depositListQuerySchema }),
    controller.listDeposits,
  );
  router.post(
    "/deposits",
    requirePermission("accounting:create"),
    idempotent("accounting-deposits", "BANK_DEPOSIT"),
    validate({ body: createDepositSchema }),
    controller.createDeposit,
  );
  router.get(
    "/deposits/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getDeposit,
  );
  router.post(
    "/deposits/:id/post",
    canPost(),
    idempotent("accounting-deposit-postings", "BANK_DEPOSIT"),
    validate({ params: accountingIdParamSchema, body: postDocumentSchema }),
    controller.postDeposit,
  );
  router.delete(
    "/deposits/:id",
    canDelete(),
    validate({ params: accountingIdParamSchema }),
    controller.removeDeposit,
  );
  router.post(
    "/deposits/:id/restore",
    canRestore(),
    validate({ params: accountingIdParamSchema }),
    controller.restoreDeposit,
  );

  router.get(
    "/transfers",
    requirePermission("accounting:read"),
    validate({ query: transferListQuerySchema }),
    controller.listTransfers,
  );
  router.post(
    "/transfers",
    requirePermission("accounting:create"),
    idempotent("accounting-transfers", "BANK_TRANSFER"),
    validate({ body: createTransferSchema }),
    controller.createTransfer,
  );
  router.get(
    "/transfers/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getTransfer,
  );
  router.post(
    "/transfers/:id/post",
    canPost(),
    idempotent("accounting-transfer-postings", "BANK_TRANSFER"),
    validate({ params: accountingIdParamSchema, body: postDocumentSchema }),
    controller.postTransfer,
  );
  router.delete(
    "/transfers/:id",
    canDelete(),
    validate({ params: accountingIdParamSchema }),
    controller.removeTransfer,
  );
  router.post(
    "/transfers/:id/restore",
    canRestore(),
    validate({ params: accountingIdParamSchema }),
    controller.restoreTransfer,
  );

  router.get(
    "/receipts",
    requirePermission("accounting:read"),
    validate({ query: receiptListQuerySchema }),
    controller.listReceipts,
  );
  router.post(
    "/receipts",
    requirePermission("accounting:create"),
    idempotent("accounting-receipts", "ACCOUNTING_RECEIPT"),
    validate({ body: createReceiptSchema }),
    controller.createReceipt,
  );
  router.get(
    "/receipts/:id",
    requirePermission("accounting:read"),
    validate({ params: accountingIdParamSchema }),
    controller.getReceipt,
  );
  router.post(
    "/receipts/:id/post",
    canPost(),
    idempotent("accounting-receipt-postings", "ACCOUNTING_RECEIPT"),
    validate({ params: accountingIdParamSchema, body: postDocumentSchema }),
    controller.postReceipt,
  );
  router.delete(
    "/receipts/:id",
    canDelete(),
    validate({ params: accountingIdParamSchema }),
    controller.removeReceipt,
  );
  router.post(
    "/receipts/:id/restore",
    canRestore(),
    validate({ params: accountingIdParamSchema }),
    controller.restoreReceipt,
  );

  return router;
}

export const createAccountingRouter = createAccountingRoutes;
