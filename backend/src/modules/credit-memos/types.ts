export const CREDIT_MEMOS_MODULE = "credit_memos";

export const CREDIT_MEMO_STATUSES = ["DRAFT", "POSTED", "APPLIED", "VOID"] as const;
export type CreditMemoStatusValue = (typeof CREDIT_MEMO_STATUSES)[number];
