import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { AccountingService } from "./service";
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
  PostDocumentInput,
  ReceiptListQuery,
  TransferListQuery,
  UpdateAccountInput,
  UpdateBankAccountInput,
  UpdateJournalInput,
} from "./validation";

function organizationId(req: Request): string {
  if (!req.auth?.organizationId) {
    throw new UnauthorizedError();
  }
  return req.auth.organizationId;
}

function actorId(req: Request): string {
  if (!req.auth?.userId) {
    throw new UnauthorizedError();
  }
  return req.auth.userId;
}

function meta(req: Request): RequestMeta {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

function permissions(req: Request): string[] {
  return req.auth?.permissions ?? [];
}

function id(req: Request): string {
  return (req.validated?.params as { id: string }).id;
}

function query<T>(req: Request): T {
  return req.validated?.query as T;
}

function body<T>(req: Request): T {
  return req.validated?.body as T;
}

export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  dashboard = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.dashboard(organizationId(req));
    sendSuccess(res, { message: "Accounting dashboard", data });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.formOptions(organizationId(req));
    sendSuccess(res, { message: "Accounting form options", data });
  });

  listAccounts = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listAccounts(
      organizationId(req),
      query<AccountListQuery>(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Chart of accounts", data });
  });

  getAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getAccount(organizationId(req), id(req));
    sendSuccess(res, { message: "Account", data });
  });

  createAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.createAccount(
      organizationId(req),
      actorId(req),
      body<CreateAccountInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Account created", data }, 201);
  });

  updateAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.updateAccount(
      organizationId(req),
      actorId(req),
      id(req),
      body<UpdateAccountInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Account updated", data });
  });

  removeAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.removeAccount(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Account deleted", data });
  });

  restoreAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.restoreAccount(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Account restored", data });
  });

  listBankAccounts = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listBankAccounts(
      organizationId(req),
      query<BankAccountListQuery>(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Bank accounts", data });
  });

  getBankAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getBankAccount(organizationId(req), id(req));
    sendSuccess(res, { message: "Bank account", data });
  });

  createBankAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.createBankAccount(
      organizationId(req),
      actorId(req),
      body<CreateBankAccountInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank account created", data }, 201);
  });

  updateBankAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.updateBankAccount(
      organizationId(req),
      actorId(req),
      id(req),
      body<UpdateBankAccountInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank account updated", data });
  });

  removeBankAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.removeBankAccount(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Bank account deleted", data });
  });

  restoreBankAccount = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.restoreBankAccount(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Bank account restored", data });
  });

  listBankTransactions = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listBankTransactions(
      organizationId(req),
      query<BankTransactionListQuery>(req),
    );
    sendSuccess(res, { message: "Bank activity", data });
  });

  getBankTransaction = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getBankTransaction(organizationId(req), id(req));
    sendSuccess(res, { message: "Bank transaction", data });
  });

  reconcileBankTransaction = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.reconcileBankTransaction(
      organizationId(req),
      actorId(req),
      id(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank transaction reconciled", data });
  });

  listJournals = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listJournals(organizationId(req), query<JournalListQuery>(req));
    sendSuccess(res, { message: "Accounting transactions", data });
  });

  getJournal = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getJournal(organizationId(req), id(req));
    sendSuccess(res, { message: "Accounting transaction", data });
  });

  createJournal = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.createJournal(
      organizationId(req),
      actorId(req),
      body<CreateJournalInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Accounting transaction created", data }, 201);
  });

  updateJournal = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.updateJournal(
      organizationId(req),
      actorId(req),
      id(req),
      body<UpdateJournalInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Accounting transaction updated", data });
  });

  postJournal = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.postJournal(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Accounting transaction posted", data });
  });

  removeJournal = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.removeJournal(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Accounting transaction deleted", data });
  });

  listDeposits = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listDeposits(
      organizationId(req),
      query<DepositListQuery>(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Bank deposits", data });
  });

  getDeposit = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getDeposit(organizationId(req), id(req));
    sendSuccess(res, { message: "Bank deposit", data });
  });

  createDeposit = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.createDeposit(
      organizationId(req),
      actorId(req),
      body<CreateDepositInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank deposit created", data }, 201);
  });

  postDeposit = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.postDeposit(
      organizationId(req),
      actorId(req),
      id(req),
      body<PostDocumentInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank deposit posted", data });
  });

  removeDeposit = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.removeDeposit(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Bank deposit deleted", data });
  });

  restoreDeposit = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.restoreDeposit(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Bank deposit restored", data });
  });

  listTransfers = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listTransfers(
      organizationId(req),
      query<TransferListQuery>(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Bank transfers", data });
  });

  getTransfer = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getTransfer(organizationId(req), id(req));
    sendSuccess(res, { message: "Bank transfer", data });
  });

  createTransfer = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.createTransfer(
      organizationId(req),
      actorId(req),
      body<CreateTransferInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank transfer created", data }, 201);
  });

  postTransfer = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.postTransfer(
      organizationId(req),
      actorId(req),
      id(req),
      body<PostDocumentInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Bank transfer posted", data });
  });

  removeTransfer = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.removeTransfer(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Bank transfer deleted", data });
  });

  restoreTransfer = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.restoreTransfer(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Bank transfer restored", data });
  });

  listReceipts = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.listReceipts(
      organizationId(req),
      query<ReceiptListQuery>(req),
      permissions(req),
    );
    sendSuccess(res, { message: "Accounting receipts", data });
  });

  getReceipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.getReceipt(organizationId(req), id(req));
    sendSuccess(res, { message: "Accounting receipt", data });
  });

  createReceipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.createReceipt(
      organizationId(req),
      actorId(req),
      body<CreateReceiptInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Accounting receipt created", data }, 201);
  });

  postReceipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.postReceipt(
      organizationId(req),
      actorId(req),
      id(req),
      body<PostDocumentInput>(req),
      meta(req),
    );
    sendSuccess(res, { message: "Accounting receipt posted", data });
  });

  removeReceipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.removeReceipt(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Accounting receipt deleted", data });
  });

  restoreReceipt = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.accountingService.restoreReceipt(organizationId(req), actorId(req), id(req), meta(req));
    sendSuccess(res, { message: "Accounting receipt restored", data });
  });
}
