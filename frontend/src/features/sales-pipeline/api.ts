import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";

export const PIPELINE_PERIOD_TYPES = ["MONTH", "QUARTER", "YEAR"] as const;
export const PIPELINE_SOURCES = ["RENEWAL", "OPPORTUNITY"] as const;

export type PipelinePeriodType = (typeof PIPELINE_PERIOD_TYPES)[number];
export type PipelineSource = (typeof PIPELINE_SOURCES)[number];
export type PipelineSourceFilter = "ALL" | PipelineSource;

export interface PipelinePeriod {
  periodType: PipelinePeriodType;
  anchor: string;
  from: string;
  to: string;
  year: number;
  number: number;
  label: string;
  previousAnchor: string;
  nextAnchor: string;
}

export interface PipelineOwner {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface PipelineItem {
  id: string;
  source: PipelineSource;
  reference: string;
  title: string;
  customerId: string | null;
  customerName: string;
  productId: string | null;
  productName: string | null;
  ownerUserId: string;
  ownerName: string;
  ownerEmail: string;
  status: string;
  type: string | null;
  billingCycle: string | null;
  currencyCode: string;
  value: string;
  valueBase: string;
  probabilityPercent: number;
  weightedValueBase: string;
  expectedDate: string;
  daysUntil: number;
  noticeDays: number | null;
  autoRenew: boolean | null;
  nextAction: string | null;
  nextActionDueAt: string | null;
  invoiceId: string | null;
  projectId: string | null;
  reminderDue: boolean;
  conversionMissing: boolean;
}

export interface PipelineReminder {
  id: string;
  source: PipelineSource;
  reference: string;
  title: string;
  customerName: string;
  ownerName: string;
  dueDate: string;
  daysUntil: number;
  reason: "RENEWAL_NOTICE" | "RENEWAL_OVERDUE" | "NEXT_ACTION";
  nextAction: string | null;
}

export interface PipelineSourceSummary {
  source: PipelineSource;
  count: number;
  valueBase: string;
  weightedValueBase: string;
}

export interface PipelineOwnerSummary {
  ownerUserId: string;
  ownerName: string;
  ownerEmail: string;
  pipelineCount: number;
  pipelineValueBase: string;
  weightedValueBase: string;
  renewalValueBase: string;
  opportunityValueBase: string;
  targetBase: string;
  gapBase: string;
  coveragePercent: number;
  actualInvoicedBase: string;
  actualPaidBase: string;
  actualGapBase: string;
}

export interface PipelineMonthSummary {
  month: string;
  label: string;
  pipelineBase: string;
  weightedBase: string;
  actualInvoicedBase: string;
  actualPaidBase: string;
}

export interface PipelineTarget {
  id: string;
  ownerUserId: string;
  periodType: PipelinePeriodType;
  periodYear: number;
  periodNumber: number;
  targetAmount: string;
  currencyCode: string;
  updatedAt: string;
}

export interface SalesPipelineSummary {
  period: PipelinePeriod;
  baseCurrencyCode: string;
  target: {
    configured: boolean;
    targetBase: string;
    weightedGapBase: string;
    coveragePercent: number;
    actualGapBase: string;
  };
  totals: {
    itemCount: number;
    pipelineValueBase: string;
    weightedValueBase: string;
    renewalCount: number;
    renewalValueBase: string;
    renewalWeightedBase: string;
    opportunityCount: number;
    opportunityValueBase: string;
    opportunityWeightedBase: string;
    actualInvoicedBase: string;
    actualPaidBase: string;
    conversionMissingCount: number;
  };
  bySource: PipelineSourceSummary[];
  byOwner: PipelineOwnerSummary[];
  byMonth: PipelineMonthSummary[];
  reminders: PipelineReminder[];
  items: PipelineItem[];
}

export interface SalesPipelineResponse {
  summary: SalesPipelineSummary;
  targets: PipelineTarget[];
}

export interface SalesPipelineOptions {
  owners: PipelineOwner[];
  periodTypes: PipelinePeriodType[];
}

export interface SalesPipelineQuery {
  period: PipelinePeriodType;
  anchor?: string;
  ownerUserId?: string;
  source: PipelineSourceFilter;
  customerId?: string;
  q?: string;
  itemLimit?: number;
}

export interface SalesTargetWrite {
  ownerUserId: string;
  periodType: PipelinePeriodType;
  periodYear: number;
  periodNumber: number;
  targetAmount: string;
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function getSalesPipeline(params: SalesPipelineQuery): Promise<SalesPipelineResponse> {
  return data(http.get<ApiSuccess<SalesPipelineResponse>>("/api/v1/sales-pipeline", { params }));
}

export function getSalesPipelineOptions(): Promise<SalesPipelineOptions> {
  return data(http.get<ApiSuccess<SalesPipelineOptions>>("/api/v1/sales-pipeline/form-options"));
}

export function saveSalesTarget(body: SalesTargetWrite): Promise<PipelineTarget> {
  return data(http.put<ApiSuccess<PipelineTarget>>("/api/v1/sales-pipeline/targets", body));
}

export function deleteSalesTarget(id: string): Promise<{ id: string }> {
  return data(http.delete<ApiSuccess<{ id: string }>>(`/api/v1/sales-pipeline/targets/${id}`));
}
