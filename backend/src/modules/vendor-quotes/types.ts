import { ValidationFailedError } from "../../common/errors/app-error";

export const VENDOR_QUOTE_MODULE = "vendor-quotes" as const;

export const VENDOR_QUOTE_STATUSES = [
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "CONVERTED",
  "EXPIRED",
  "CANCELLED",
] as const;
export type VendorQuoteStatusValue = (typeof VENDOR_QUOTE_STATUSES)[number];

export const VENDOR_QUOTE_MANUAL_STATUSES = ["SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"] as const;

export const VENDOR_QUOTE_STATUS_TRANSITIONS: Record<VendorQuoteStatusValue, readonly VendorQuoteStatusValue[]> = {
  DRAFT: ["SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"],
  SENT: ["ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"],
  ACCEPTED: ["CONVERTED", "CANCELLED"],
  REJECTED: [],
  CONVERTED: [],
  EXPIRED: [],
  CANCELLED: [],
};

export const VENDOR_QUOTE_STATUS_LABELS: Record<VendorQuoteStatusValue, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  CONVERTED: "Converted",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

export function assertVendorQuoteTransition(
  current: VendorQuoteStatusValue,
  next: VendorQuoteStatusValue,
): void {
  if (!VENDOR_QUOTE_STATUS_TRANSITIONS[current]?.includes(next)) {
    throw new ValidationFailedError({
      status: [`A ${VENDOR_QUOTE_STATUS_LABELS[current]} vendor quote cannot move to ${VENDOR_QUOTE_STATUS_LABELS[next]}`],
    });
  }
}
