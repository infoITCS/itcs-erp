export const RENEWALS_MODULE = "renewals" as const;

export const RENEWAL_TYPES = [
  "SUBSCRIPTION",
  "LICENSE",
  "CONTRACT",
  "MAINTENANCE",
  "SUPPORT",
  "WARRANTY",
  "OTHER",
] as const;
export type RenewalTypeValue = (typeof RENEWAL_TYPES)[number];

export const RENEWAL_STATUSES = ["DRAFT", "ACTIVE", "RENEWED", "EXPIRED", "CANCELLED"] as const;
export type RenewalStatusValue = (typeof RENEWAL_STATUSES)[number];

export const RENEWAL_BILLING_CYCLES = [
  "MONTHLY",
  "QUARTERLY",
  "SEMI_ANNUAL",
  "ANNUAL",
  "BIENNIAL",
  "TRIENNIAL",
  "ONE_TIME",
] as const;
export type RenewalBillingCycleValue = (typeof RENEWAL_BILLING_CYCLES)[number];

export const RENEWAL_STATUS_TRANSITIONS: Record<RenewalStatusValue, RenewalStatusValue[]> = {
  DRAFT: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["RENEWED", "EXPIRED", "CANCELLED"],
  RENEWED: ["ACTIVE", "CANCELLED"],
  EXPIRED: ["ACTIVE", "CANCELLED"],
  CANCELLED: ["DRAFT"],
};
