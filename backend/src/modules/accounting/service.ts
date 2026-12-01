import type { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import type { AuditWriter } from "../audit-logs/types";
import type { RequestMeta } from "../auth/types";
import type { AccountRecord, BankAccountRecord, JournalPostingLine, AccountingRepository } from "./repository";
import { ACCOUNTING_MODULE } from "./types";
import type { AccountTypeValue, NormalBalanceValue } from "./types";
import { fixed } from "./money";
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
  JournalLineInput,
  JournalListQuery,
  PostDocumentInput,
  ReceiptListQuery,
  TransferListQuery,
  UpdateAccountInput,
  UpdateBankAccountInput,
  UpdateJournalInput,
} from "./validation";

type PermissionSet = string[];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultNormalBalance(accountType: AccountTypeValue): NormalBalanceValue {
  return accountType === "LIABILITY" || accountType === "EQUITY" || accountType === "REVENUE" ? "CREDIT" : "DEBIT";
}

function twoLinePosting(debitCode: string, creditCode: string, amount: string, memo?: string | null): JournalPostingLine[] {
  const value = fixed(amount);
  return [
    { accountCode: debitCode, debit: value, credit: "0.0000", memo },
    { accountCode: creditCode, debit: "0.0000", credit: value, memo },
  ];
}

function canSeeDeleted(permissions: PermissionSet): boolean {
  return permissions.includes("accounting:delete") || permissions.includes("accounting:restore") || permissions.includes("accounting:manage");
}

export class AccountingService {
  constructor(
    private readonly repository: AccountingRepository,
    private readonly audit?: AuditWriter,
  ) {}

  async dashboard(organizationId: string) {
    return this.repository.dashboard(organizationId);
  }

  async formOptions(organizationId: string) {
    return this.repository.formOptions(organizationId);
  }

  async listAccounts(organizationId: string, query: AccountListQuery, permissions: PermissionSet = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listAccounts(organizationId, query);
  }

  async getAccount(organizationId: string, id: string) {
    const account = await this.repository.findAccount(organizationId, id);
    if (!account) {
      throw new NotFoundError("Account not found");
    }
    return account;
  }

  async createAccount(organizationId: string, actorId: string, input: CreateAccountInput, meta: RequestMeta) {
    if (input.parentId) {
      await this.requireAccount(organizationId, input.parentId);
    }
    if (input.isBank && input.accountType !== "ASSET") {
      throw new ValidationFailedError({ accountType: ["A bank account must be an asset account"] });
    }
    if (input.isCash && input.accountType !== "ASSET") {
      throw new ValidationFailedError({ accountType: ["A cash account must be an asset account"] });
    }
    const account = await this.repository.createAccount(organizationId, actorId, {
      ...input,
      normalBalance: input.normalBalance ?? defaultNormalBalance(input.accountType),
      code: input.code.toUpperCase(),
    });
    await this.record(organizationId, actorId, "accounting.account.created", "account", account.id, meta, {
      accountId: account.id,
      code: account.code,
      name: account.name,
      accountType: account.accountType,
    });
    return account;
  }

  async updateAccount(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateAccountInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getAccount(organizationId, id);
    if (input.parentId) {
      await this.requireAccount(organizationId, input.parentId);
    }
    const nextType = existing.accountType;
    const nextIsBank = input.isBank ?? existing.isBank;
    const nextIsCash = input.isCash ?? existing.isCash;
    if (nextIsBank && nextIsCash) {
      throw new ValidationFailedError({ isBank: ["An account cannot be both a bank and a cash account"] });
    }
    if ((nextIsBank || nextIsCash) && nextType !== "ASSET") {
      throw new ValidationFailedError({ accountType: ["Bank and cash accounts must be asset accounts"] });
    }
    const updated = await this.repository.updateAccount(organizationId, id, actorId, input);
    if (!updated) {
      throw new NotFoundError("Account not found");
    }
    await this.record(organizationId, actorId, "accounting.account.updated", "account", id, meta, {
      accountId: id,
      fields: Object.keys(input),
    });
    return updated;
  }

  async removeAccount(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getAccount(organizationId, id);
    if (existing.isSystem) {
      throw new ValidationFailedError({ id: ["System accounts cannot be deleted"] });
    }
    if (await this.repository.accountHasPostings(organizationId, existing.code)) {
      throw new ValidationFailedError({ id: ["An account with journal postings cannot be deleted"] });
    }
    const removed = await this.repository.removeAccount(organizationId, id, actorId);
    if (!removed) {
      throw new ValidationFailedError({ id: ["This account is linked to a bank account and cannot be deleted"] });
    }
    await this.record(organizationId, actorId, "accounting.account.deleted", "account", id, meta, {
      accountId: id,
      code: existing.code,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreAccount(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restoreAccount(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted account not found");
    }
    await this.record(organizationId, actorId, "accounting.account.restored", "account", id, meta, { accountId: id });
    return restored;
  }

  async listBankAccounts(organizationId: string, query: BankAccountListQuery, permissions: PermissionSet = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listBankAccounts(organizationId, query);
  }

  async getBankAccount(organizationId: string, id: string) {
    const bankAccount = await this.repository.findBankAccount(organizationId, id);
    if (!bankAccount) {
      throw new NotFoundError("Bank account not found");
    }
    return bankAccount;
  }

  async createBankAccount(
    organizationId: string,
    actorId: string,
    input: CreateBankAccountInput,
    meta: RequestMeta,
  ) {
    const glAccount = await this.requireAccount(organizationId, input.glAccountId);
    if (!glAccount.isBank) {
      throw new ValidationFailedError({ glAccountId: ["Choose an account marked as a bank account"] });
    }
    const currencyCode = input.currencyCode ?? glAccount.currencyCode;
    if (currencyCode !== glAccount.currencyCode) {
      throw new ValidationFailedError({ currencyCode: ["The bank account currency must match its GL account"] });
    }
    await this.requireCurrency(currencyCode);
    const bankAccount = await this.repository.createBankAccount(organizationId, actorId, {
      ...input,
      currencyCode,
    });
    await this.record(organizationId, actorId, "accounting.bank-account.created", "bank-account", bankAccount.id, meta, {
      bankAccountId: bankAccount.id,
      name: bankAccount.name,
      accountNumber: bankAccount.accountNumber,
    });
    return bankAccount;
  }

  async updateBankAccount(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateBankAccountInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getBankAccount(organizationId, id);
    if (existing.deletedAt) {
      throw new ValidationFailedError({ id: ["Restore the bank account before editing it"] });
    }
    const updated = await this.repository.updateBankAccount(organizationId, id, actorId, input);
    if (!updated) {
      throw new NotFoundError("Bank account not found");
    }
    await this.record(organizationId, actorId, "accounting.bank-account.updated", "bank-account", id, meta, {
      bankAccountId: id,
      name: existing.name,
      fields: Object.keys(input),
    });
    return updated;
  }

  async removeBankAccount(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getBankAccount(organizationId, id);
    if (await this.repository.bankAccountHasActivity(organizationId, id)) {
      throw new ValidationFailedError({ id: ["A bank account with activity cannot be deleted"] });
    }
    const removed = await this.repository.removeBankAccount(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Bank account not found");
    }
    await this.record(organizationId, actorId, "accounting.bank-account.deleted", "bank-account", id, meta, {
      bankAccountId: id,
      name: existing.name,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreBankAccount(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restoreBankAccount(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted bank account not found");
    }
    await this.record(organizationId, actorId, "accounting.bank-account.restored", "bank-account", id, meta, {
      bankAccountId: id,
    });
    return restored;
  }

  async listBankTransactions(organizationId: string, query: BankTransactionListQuery) {
    return this.repository.listBankTransactions(organizationId, query);
  }

  async getBankTransaction(organizationId: string, id: string) {
    const transaction = await this.repository.findBankTransaction(organizationId, id);
    if (!transaction) {
      throw new NotFoundError("Bank transaction not found");
    }
    return transaction;
  }

  async reconcileBankTransaction(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getBankTransaction(organizationId, id);
    if (existing.status !== "PENDING") {
      throw new ValidationFailedError({ status: ["Only a pending transaction can be reconciled"] });
    }
    const reconciled = await this.repository.reconcileBankTransaction(organizationId, id);
    if (!reconciled) {
      throw new NotFoundError("Bank transaction not found");
    }
    await this.record(organizationId, actorId, "accounting.bank-transaction.reconciled", "bank-transaction", id, meta, {
      bankTransactionId: id,
      reference: existing.reference,
    });
    return reconciled;
  }

  async listJournals(organizationId: string, query: JournalListQuery) {
    return this.repository.listJournals(organizationId, query);
  }

  async getJournal(organizationId: string, id: string) {
    const journal = await this.repository.findJournal(organizationId, id);
    if (!journal) {
      throw new NotFoundError("Journal entry not found");
    }
    return journal;
  }

  async createJournal(organizationId: string, actorId: string, input: CreateJournalInput, meta: RequestMeta) {
    await this.requireAccountCodes(organizationId, input.lines.map((line) => line.accountCode));
    const currencyCode = input.currencyCode ?? (await this.repository.formOptions(organizationId)).currencies[0] ?? "USD";
    await this.requireCurrency(currencyCode);
    const journal = await this.repository.createJournal(organizationId, actorId, {
      ...input,
      entryDate: input.entryDate ?? today(),
      currencyCode,
      lines: input.lines.map((line) => this.normalizeLine(line)),
    });
    await this.record(organizationId, actorId, "accounting.journal.created", "journal-entry", journal.id, meta, {
      journalEntryId: journal.id,
      entryNumber: journal.entryNumber,
      status: journal.status,
      debitTotal: journal.debitTotal,
    });
    return journal;
  }

  async updateJournal(
    organizationId: string,
    actorId: string,
    id: string,
    input: UpdateJournalInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getJournal(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft journal can be edited"] });
    }
    if (input.lines) {
      await this.requireAccountCodes(organizationId, input.lines.map((line) => line.accountCode));
    }
    const updated = await this.repository.updateJournal(organizationId, id, actorId, {
      ...input,
      ...(input.lines ? { lines: input.lines.map((line) => this.normalizeLine(line)) } : {}),
    });
    if (!updated) {
      throw new NotFoundError("Journal entry not found");
    }
    await this.record(organizationId, actorId, "accounting.journal.updated", "journal-entry", id, meta, {
      journalEntryId: id,
      fields: Object.keys(input),
    });
    return updated;
  }

  async postJournal(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getJournal(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft journal can be posted"] });
    }
    const posted = await this.repository.postJournal(organizationId, id, actorId);
    if (!posted) {
      throw new NotFoundError("Journal entry not found");
    }
    await this.record(organizationId, actorId, "accounting.journal.posted", "journal-entry", id, meta, {
      journalEntryId: id,
      entryNumber: posted.entryNumber,
      status: posted.status,
    });
    return posted;
  }

  async removeJournal(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getJournal(organizationId, id);
    if (existing.status !== "DRAFT" || existing.sourceType !== "MANUAL_JOURNAL") {
      throw new ValidationFailedError({ id: ["Only a draft manual journal can be deleted"] });
    }
    const removed = await this.repository.removeJournal(organizationId, id);
    if (!removed) {
      throw new NotFoundError("Journal entry not found");
    }
    await this.record(organizationId, actorId, "accounting.journal.deleted", "journal-entry", id, meta, {
      journalEntryId: id,
      entryNumber: existing.entryNumber,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async listDeposits(organizationId: string, query: DepositListQuery, permissions: PermissionSet = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listDeposits(organizationId, query);
  }

  async getDeposit(organizationId: string, id: string) {
    const deposit = await this.repository.findDeposit(organizationId, id);
    if (!deposit) {
      throw new NotFoundError("Bank deposit not found");
    }
    return deposit;
  }

  async createDeposit(organizationId: string, actorId: string, input: CreateDepositInput, meta: RequestMeta) {
    const bank = await this.requireBankAccount(organizationId, input.bankAccountId);
    const account = await this.requireAccount(organizationId, input.accountId);
    const currencyCode = input.currencyCode ?? bank.currencyCode;
    if (currencyCode !== account.currencyCode) {
      throw new ValidationFailedError({ currencyCode: ["The deposit currency must match the account currency"] });
    }
    await this.requireCurrency(currencyCode);
    const deposit = await this.repository.createDeposit(organizationId, actorId, {
      ...input,
      depositDate: input.depositDate ?? today(),
      currencyCode,
    });
    await this.record(organizationId, actorId, "accounting.deposit.created", "bank-deposit", deposit.id, meta, {
      bankDepositId: deposit.id,
      depositNumber: deposit.depositNumber,
      amount: deposit.amount,
      status: deposit.status,
    });
    return deposit;
  }

  async postDeposit(
    organizationId: string,
    actorId: string,
    id: string,
    input: PostDocumentInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getDeposit(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft deposit can be posted"] });
    }
    const bank = await this.requireBankAccount(organizationId, existing.bankAccountId);
    const account = await this.requireAccount(organizationId, existing.accountId);
    const payload = input ?? {};
    const lines = payload.lines ?? twoLinePosting(bank.glAccount.code, account.code, existing.amount, existing.reference);
    await this.requireAccountCodes(organizationId, lines.map((line) => line.accountCode));
    const posted = await this.repository.postDeposit(organizationId, actorId, id, {
      lines,
      bankCode: bank.glAccount.code,
      description: payload.description ?? `Bank deposit ${existing.depositNumber}`,
    });
    if (!posted) {
      throw new NotFoundError("Bank deposit not found");
    }
    await this.record(organizationId, actorId, "accounting.deposit.posted", "bank-deposit", id, meta, {
      bankDepositId: id,
      depositNumber: posted.depositNumber,
      journalEntryId: posted.journalEntryId,
      status: posted.status,
    });
    return posted;
  }

  async removeDeposit(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getDeposit(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft deposit can be deleted"] });
    }
    const removed = await this.repository.removeDeposit(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Bank deposit not found");
    }
    await this.record(organizationId, actorId, "accounting.deposit.deleted", "bank-deposit", id, meta, {
      bankDepositId: id,
      depositNumber: existing.depositNumber,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreDeposit(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restoreDeposit(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted bank deposit not found");
    }
    await this.record(organizationId, actorId, "accounting.deposit.restored", "bank-deposit", id, meta, {
      bankDepositId: id,
    });
    return restored;
  }

  async listTransfers(organizationId: string, query: TransferListQuery, permissions: PermissionSet = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listTransfers(organizationId, query);
  }

  async getTransfer(organizationId: string, id: string) {
    const transfer = await this.repository.findTransfer(organizationId, id);
    if (!transfer) {
      throw new NotFoundError("Bank transfer not found");
    }
    return transfer;
  }

  async createTransfer(organizationId: string, actorId: string, input: CreateTransferInput, meta: RequestMeta) {
    const fromBank = await this.requireBankAccount(organizationId, input.fromBankAccountId);
    const toBank = await this.requireBankAccount(organizationId, input.toBankAccountId);
    if (fromBank.currencyCode !== toBank.currencyCode) {
      throw new ValidationFailedError({ toBankAccountId: ["Both bank accounts must use the same currency"] });
    }
    const currencyCode = input.currencyCode ?? fromBank.currencyCode;
    if (currencyCode !== fromBank.currencyCode) {
      throw new ValidationFailedError({ currencyCode: ["The transfer currency must match the bank accounts"] });
    }
    await this.requireCurrency(currencyCode);
    const transfer = await this.repository.createTransfer(organizationId, actorId, {
      ...input,
      transferDate: input.transferDate ?? today(),
      currencyCode,
    });
    await this.record(organizationId, actorId, "accounting.transfer.created", "bank-transfer", transfer.id, meta, {
      bankTransferId: transfer.id,
      transferNumber: transfer.transferNumber,
      amount: transfer.amount,
      status: transfer.status,
    });
    return transfer;
  }

  async postTransfer(
    organizationId: string,
    actorId: string,
    id: string,
    input: PostDocumentInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getTransfer(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft transfer can be posted"] });
    }
    const fromBank = await this.requireBankAccount(organizationId, existing.fromBankAccountId);
    const toBank = await this.requireBankAccount(organizationId, existing.toBankAccountId);
    const payload = input ?? {};
    const lines =
      payload.lines ??
      twoLinePosting(toBank.glAccount.code, fromBank.glAccount.code, existing.amount, existing.reference);
    await this.requireAccountCodes(organizationId, lines.map((line) => line.accountCode));
    const posted = await this.repository.postTransfer(organizationId, actorId, id, {
      lines,
      fromCode: fromBank.glAccount.code,
      toCode: toBank.glAccount.code,
      description: payload.description ?? `Bank transfer ${existing.transferNumber}`,
    });
    if (!posted) {
      throw new NotFoundError("Bank transfer not found");
    }
    await this.record(organizationId, actorId, "accounting.transfer.posted", "bank-transfer", id, meta, {
      bankTransferId: id,
      transferNumber: posted.transferNumber,
      journalEntryId: posted.journalEntryId,
      status: posted.status,
    });
    return posted;
  }

  async removeTransfer(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getTransfer(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft transfer can be deleted"] });
    }
    const removed = await this.repository.removeTransfer(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Bank transfer not found");
    }
    await this.record(organizationId, actorId, "accounting.transfer.deleted", "bank-transfer", id, meta, {
      bankTransferId: id,
      transferNumber: existing.transferNumber,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreTransfer(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restoreTransfer(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted bank transfer not found");
    }
    await this.record(organizationId, actorId, "accounting.transfer.restored", "bank-transfer", id, meta, {
      bankTransferId: id,
    });
    return restored;
  }

  async listReceipts(organizationId: string, query: ReceiptListQuery, permissions: PermissionSet = []) {
    if (query.includeDeleted && !canSeeDeleted(permissions)) {
      throw new ForbiddenError();
    }
    return this.repository.listReceipts(organizationId, query);
  }

  async getReceipt(organizationId: string, id: string) {
    const receipt = await this.repository.findReceipt(organizationId, id);
    if (!receipt) {
      throw new NotFoundError("Accounting receipt not found");
    }
    return receipt;
  }

  async createReceipt(organizationId: string, actorId: string, input: CreateReceiptInput, meta: RequestMeta) {
    const account = await this.requireAccount(organizationId, input.accountId);
    const bank = input.bankAccountId ? await this.requireBankAccount(organizationId, input.bankAccountId) : null;
    if (input.method === "BANK_TRANSFER" && !bank) {
      throw new ValidationFailedError({ bankAccountId: ["Choose a bank account for a bank transfer receipt"] });
    }
    const currencyCode = input.currencyCode ?? bank?.currencyCode ?? account.currencyCode;
    if (currencyCode !== account.currencyCode) {
      throw new ValidationFailedError({ currencyCode: ["The receipt currency must match the account currency"] });
    }
    await this.requireCurrency(currencyCode);
    const receipt = await this.repository.createReceipt(organizationId, actorId, {
      ...input,
      receiptDate: input.receiptDate ?? today(),
      currencyCode,
    });
    await this.record(organizationId, actorId, "accounting.receipt.created", "accounting-receipt", receipt.id, meta, {
      accountingReceiptId: receipt.id,
      receiptNumber: receipt.receiptNumber,
      amount: receipt.amount,
      method: receipt.method,
      status: receipt.status,
    });
    return receipt;
  }

  async postReceipt(
    organizationId: string,
    actorId: string,
    id: string,
    input: PostDocumentInput,
    meta: RequestMeta,
  ) {
    const existing = await this.getReceipt(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft receipt can be posted"] });
    }
    const account = await this.requireAccount(organizationId, existing.accountId);
    const bank = existing.bankAccountId ? await this.requireBankAccount(organizationId, existing.bankAccountId) : null;
    const debitCode = bank?.glAccount.code ?? (await this.cashAccountCode(organizationId));
    const payload = input ?? {};
    const lines = payload.lines ?? twoLinePosting(debitCode, account.code, existing.amount, existing.reference);
    await this.requireAccountCodes(organizationId, lines.map((line) => line.accountCode));
    const posted = await this.repository.postReceipt(organizationId, actorId, id, {
      lines,
      debitCode,
      bankAccountId: bank?.id ?? null,
      description: payload.description ?? `Accounting receipt ${existing.receiptNumber}`,
    });
    if (!posted) {
      throw new NotFoundError("Accounting receipt not found");
    }
    await this.record(organizationId, actorId, "accounting.receipt.posted", "accounting-receipt", id, meta, {
      accountingReceiptId: id,
      receiptNumber: posted.receiptNumber,
      journalEntryId: posted.journalEntryId,
      status: posted.status,
    });
    return posted;
  }

  async removeReceipt(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.getReceipt(organizationId, id);
    if (existing.status !== "DRAFT") {
      throw new ValidationFailedError({ status: ["Only a draft receipt can be deleted"] });
    }
    const removed = await this.repository.removeReceipt(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Accounting receipt not found");
    }
    await this.record(organizationId, actorId, "accounting.receipt.deleted", "accounting-receipt", id, meta, {
      accountingReceiptId: id,
      receiptNumber: existing.receiptNumber,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async restoreReceipt(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const restored = await this.repository.restoreReceipt(organizationId, id, actorId);
    if (!restored) {
      throw new NotFoundError("Deleted accounting receipt not found");
    }
    await this.record(organizationId, actorId, "accounting.receipt.restored", "accounting-receipt", id, meta, {
      accountingReceiptId: id,
    });
    return restored;
  }

  private normalizeLine(line: JournalLineInput): JournalPostingLine {
    return {
      accountCode: line.accountCode.toUpperCase(),
      debit: line.debit,
      credit: line.credit,
      memo: line.memo ?? null,
    };
  }

  private async requireAccount(organizationId: string, id: string): Promise<AccountRecord> {
    const account = await this.repository.findAccountRecord(organizationId, id);
    if (!account || account.deletedAt || !account.isActive) {
      throw new ValidationFailedError({ accountId: ["Choose an active account"] });
    }
    return account;
  }

  private async requireBankAccount(organizationId: string, id: string): Promise<BankAccountRecord> {
    const bank = await this.repository.findBankAccountRecord(organizationId, id);
    if (!bank || bank.deletedAt || !bank.isActive) {
      throw new ValidationFailedError({ bankAccountId: ["Choose an active bank account"] });
    }
    return bank;
  }

  private async requireAccountCodes(organizationId: string, codes: string[]) {
    const uniqueCodes = [...new Set(codes.map((code) => code.toUpperCase()))];
    const accounts = await this.repository.findAccountsByCodes(organizationId, uniqueCodes);
    if (accounts.length !== uniqueCodes.length) {
      throw new ValidationFailedError({ lines: ["One or more journal lines reference an unknown account"] });
    }
    if (accounts.some((account) => account.deletedAt || !account.isActive)) {
      throw new ValidationFailedError({ lines: ["Journal lines can only use active accounts"] });
    }
    return accounts;
  }

  private async requireCurrency(code: string) {
    if (!(await this.repository.currencyExists(code))) {
      throw new ValidationFailedError({ currencyCode: ["Choose an active currency"] });
    }
  }

  private async cashAccountCode(organizationId: string): Promise<string> {
    const options = await this.repository.formOptions(organizationId);
    const cash =
      options.accounts.find((account) => account.isCash && account.accountType === "ASSET") ??
      options.accounts.find((account) => account.code === "10000");
    if (!cash) {
      throw new ValidationFailedError({ bankAccountId: ["Configure an active cash account before posting receipts"] });
    }
    return cash.code;
  }

  private record(
    organizationId: string,
    actorId: string,
    action: string,
    entityType: string,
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
      module: ACCOUNTING_MODULE,
      entityType,
      entityId,
      oldValues,
      newValues,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}
