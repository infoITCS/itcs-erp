export const PRICING_MODULE = "pricing";

export interface PricingListFilters {
  q?: string;
  customerId?: string;
  ownerUserId?: string;
  includeDeleted?: boolean;
}

export interface PricingWriteData {
  name: string;
  customerId?: string | null;
  contactId?: string | null;
  opportunityId?: string | null;
  ownerUserId?: string;
  currencyCode?: string;
  notes?: string | null;
  settings: Record<string, unknown>;
  lines: Record<string, unknown>[];
  summary: Record<string, unknown>;
  quoteId?: string | null;
}
