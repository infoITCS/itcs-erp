export const PIPELINE_PERIOD_TYPES = ["MONTH", "QUARTER", "YEAR"] as const;
export const PIPELINE_SOURCES = ["RENEWAL", "OPPORTUNITY"] as const;

export type PipelinePeriodType = (typeof PIPELINE_PERIOD_TYPES)[number];
export type PipelineSource = (typeof PIPELINE_SOURCES)[number];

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

export interface PipelineOwnerOption {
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

export interface PipelineTargetInput {
  ownerUserId: string;
  targetAmount: string;
}

export interface PipelineActualInput {
  ownerUserId: string;
  month: string;
  invoicedBase: string;
  paidBase: string;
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

export interface PipelineTargetRow {
  id: string;
  ownerUserId: string;
  periodType: PipelinePeriodType;
  periodYear: number;
  periodNumber: number;
  targetAmount: string;
  currencyCode: string;
  updatedAt: string;
}

export interface PipelineSummary {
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

export interface PipelineDashboard {
  summary: PipelineSummary;
  targets: PipelineTargetRow[];
}
