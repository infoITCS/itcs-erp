export const VENDOR_CREDIT_MEMOS_MODULE = "vendor_credit_memos";

export const VENDOR_CREDIT_MEMO_STATUSES = ["DRAFT", "POSTED", "APPLIED", "VOID"] as const;
export type VendorCreditMemoStatusValue = (typeof VENDOR_CREDIT_MEMO_STATUSES)[number];
