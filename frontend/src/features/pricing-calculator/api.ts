import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type { Page } from "@/features/sales/shared.tsx";
import type { CalculatorSettings, CalculatorSummary, LineItem } from "./types.ts";

export interface PricingCustomerRef {
  id: string;
  customerNumber: string;
  displayName: string;
}

export interface PricingOwnerRef {
  id: string;
  name: string;
  email: string;
}

export interface PricingCalculation {
  id: string;
  organizationId: string;
  name: string;
  customerId: string | null;
  contactId: string | null;
  opportunityId: string | null;
  ownerUserId: string;
  currencyCode: string;
  settings: CalculatorSettings;
  lines: LineItem[];
  summary: CalculatorSummary;
  notes: string | null;
  quoteId: string | null;
  createdById: string;
  updatedById: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer: PricingCustomerRef | null;
  owner: PricingOwnerRef | null;
}

export interface PricingListParams {
  q?: string;
  customerId?: string;
  ownerUserId?: string;
  includeDeleted?: boolean;
  cursor?: string;
  limit?: number;
}

export interface PricingWrite {
  name: string;
  customerId?: string;
  contactId?: string;
  opportunityId?: string;
  ownerUserId?: string;
  currencyCode?: string;
  notes?: string;
  settings: CalculatorSettings;
  lines: LineItem[];
  summary: CalculatorSummary;
  quoteId?: string;
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listPricing(params: Record<string, string | number | boolean | undefined>): Promise<Page<PricingCalculation>> {
  return data(http.get<ApiSuccess<Page<PricingCalculation>>>("/api/v1/pricing", { params }));
}

export function getPricing(id: string): Promise<PricingCalculation> {
  return data(http.get<ApiSuccess<PricingCalculation>>(`/api/v1/pricing/${id}`));
}

export function savePricing(body: PricingWrite): Promise<PricingCalculation> {
  return data(http.post<ApiSuccess<PricingCalculation>>("/api/v1/pricing", body));
}

export function updatePricing(id: string, body: Partial<PricingWrite>): Promise<PricingCalculation> {
  return data(http.patch<ApiSuccess<PricingCalculation>>(`/api/v1/pricing/${id}`, body));
}

export function duplicatePricing(id: string, name?: string): Promise<PricingCalculation> {
  return data(http.post<ApiSuccess<PricingCalculation>>(`/api/v1/pricing/${id}/duplicate`, name ? { name } : {}));
}

export function deletePricing(id: string): Promise<{ id: string }> {
  return data(http.delete<ApiSuccess<{ id: string }>>(`/api/v1/pricing/${id}`));
}
