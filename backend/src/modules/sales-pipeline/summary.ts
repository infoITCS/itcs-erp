import { Prisma } from "@prisma/client";
import { daysBetween, isoDate, parseAnchor, todayIsoDate } from "./period";
import type {
  PipelineActualInput,
  PipelineItem,
  PipelineMonthSummary,
  PipelineOwnerOption,
  PipelineOwnerSummary,
  PipelinePeriod,
  PipelineReminder,
  PipelineSourceSummary,
  PipelineSummary,
  PipelineTargetInput,
} from "./types";

const AMOUNT_SCALE = 4;
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function decimal(value: Prisma.Decimal | string | number): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

function money(value: Prisma.Decimal | string | number): string {
  return decimal(value).toFixed(AMOUNT_SCALE);
}

function sum(values: Array<string | number>): string {
  return values.reduce((total, value) => total.add(decimal(value)), decimal(0)).toFixed(AMOUNT_SCALE);
}

function percent(numerator: string, denominator: string): number {
  const base = decimal(denominator);
  if (base.isZero()) {
    return 0;
  }
  return Number(decimal(numerator).div(base).mul(100).toFixed(1));
}

function ownerName(owner: PipelineOwnerOption | undefined): string {
  if (!owner) {
    return "Unassigned";
  }
  const name = `${owner.firstName} ${owner.lastName}`.trim();
  return name || owner.email;
}

function monthKeys(period: PipelinePeriod): string[] {
  const start = parseAnchor(period.from);
  const end = parseAnchor(period.to);
  const months: string[] = [];
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (cursor.getTime() < end.getTime()) {
    months.push(isoDate(cursor).slice(0, 7));
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  return months;
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-");
  return `${MONTH_LABELS[Number(month) - 1]} ${year}`;
}

export function buildSalesPipelineSummary(input: {
  period: PipelinePeriod;
  baseCurrencyCode: string;
  items: PipelineItem[];
  targets: PipelineTargetInput[];
  actuals: PipelineActualInput[];
  owners: PipelineOwnerOption[];
}): PipelineSummary {
  const { period, baseCurrencyCode, items, targets, actuals, owners } = input;
  const ownerById = new Map(owners.map((owner) => [owner.id, owner]));
  const today = todayIsoDate();

  const targetByOwner = new Map<string, Prisma.Decimal>();
  for (const target of targets) {
    targetByOwner.set(
      target.ownerUserId,
      (targetByOwner.get(target.ownerUserId) ?? decimal(0)).add(decimal(target.targetAmount)),
    );
  }

  const actualTotalsByOwner = new Map<string, { invoiced: Prisma.Decimal; paid: Prisma.Decimal }>();
  for (const actual of actuals) {
    const current = actualTotalsByOwner.get(actual.ownerUserId) ?? {
      invoiced: decimal(0),
      paid: decimal(0),
    };
    current.invoiced = current.invoiced.add(decimal(actual.invoicedBase));
    current.paid = current.paid.add(decimal(actual.paidBase));
    actualTotalsByOwner.set(actual.ownerUserId, current);
  }

  const ownerIds = new Set<string>([
    ...items.map((item) => item.ownerUserId),
    ...targets.map((target) => target.ownerUserId),
    ...actuals.map((actual) => actual.ownerUserId),
  ]);

  const byOwner: PipelineOwnerSummary[] = Array.from(ownerIds)
    .map((ownerUserId) => {
      const owner = ownerById.get(ownerUserId);
      const ownerItems = items.filter((item) => item.ownerUserId === ownerUserId);
      const renewalValue = sum(ownerItems.filter((item) => item.source === "RENEWAL").map((item) => item.valueBase));
      const opportunityValue = sum(
        ownerItems.filter((item) => item.source === "OPPORTUNITY").map((item) => item.valueBase),
      );
      const pipelineValue = sum(ownerItems.map((item) => item.valueBase));
      const weightedValue = sum(ownerItems.map((item) => item.weightedValueBase));
      const targetBase = (targetByOwner.get(ownerUserId) ?? decimal(0)).toFixed(AMOUNT_SCALE);
      const actual = actualTotalsByOwner.get(ownerUserId) ?? { invoiced: decimal(0), paid: decimal(0) };
      const invoicedBase = actual.invoiced.toFixed(AMOUNT_SCALE);
      const paidBase = actual.paid.toFixed(AMOUNT_SCALE);
      return {
        ownerUserId,
        ownerName: ownerName(owner),
        ownerEmail: owner?.email ?? "",
        pipelineCount: ownerItems.length,
        pipelineValueBase: pipelineValue,
        weightedValueBase: weightedValue,
        renewalValueBase: renewalValue,
        opportunityValueBase: opportunityValue,
        targetBase,
        gapBase: decimal(targetBase).sub(decimal(weightedValue)).toFixed(AMOUNT_SCALE),
        coveragePercent: percent(weightedValue, targetBase),
        actualInvoicedBase: invoicedBase,
        actualPaidBase: paidBase,
        actualGapBase: decimal(targetBase).sub(decimal(invoicedBase)).toFixed(AMOUNT_SCALE),
      };
    })
    .sort((a, b) => decimal(b.weightedValueBase).comparedTo(a.weightedValueBase));

  const pipelineValue = sum(items.map((item) => item.valueBase));
  const weightedValue = sum(items.map((item) => item.weightedValueBase));
  const targetValue = sum(targets.map((target) => target.targetAmount));
  const invoiceValue = sum(actuals.map((actual) => actual.invoicedBase));
  const paidValue = sum(actuals.map((actual) => actual.paidBase));

  const bySource: PipelineSourceSummary[] = (["RENEWAL", "OPPORTUNITY"] as const).map((source) => {
    const sourceItems = items.filter((item) => item.source === source);
    return {
      source,
      count: sourceItems.length,
      valueBase: sum(sourceItems.map((item) => item.valueBase)),
      weightedValueBase: sum(sourceItems.map((item) => item.weightedValueBase)),
    };
  });

  const byMonth: PipelineMonthSummary[] = monthKeys(period).map((month) => {
    const monthItems = items.filter((item) => item.expectedDate.slice(0, 7) === month);
    const monthActuals = actuals.filter((actual) => actual.month === month);
    return {
      month,
      label: monthLabel(month),
      pipelineBase: sum(monthItems.map((item) => item.valueBase)),
      weightedBase: sum(monthItems.map((item) => item.weightedValueBase)),
      actualInvoicedBase: sum(monthActuals.map((actual) => actual.invoicedBase)),
      actualPaidBase: sum(monthActuals.map((actual) => actual.paidBase)),
    };
  });

  const reminders: PipelineReminder[] = [];
  for (const item of items) {
    if (item.source === "RENEWAL" && item.daysUntil < 0) {
      reminders.push({
        id: item.id,
        source: item.source,
        reference: item.reference,
        title: item.title,
        customerName: item.customerName,
        ownerName: item.ownerName,
        dueDate: item.expectedDate,
        daysUntil: item.daysUntil,
        reason: "RENEWAL_OVERDUE",
        nextAction: item.nextAction,
      });
      continue;
    }
    if (item.source === "RENEWAL" && item.reminderDue) {
      reminders.push({
        id: item.id,
        source: item.source,
        reference: item.reference,
        title: item.title,
        customerName: item.customerName,
        ownerName: item.ownerName,
        dueDate: item.expectedDate,
        daysUntil: item.daysUntil,
        reason: "RENEWAL_NOTICE",
        nextAction: item.nextAction,
      });
      continue;
    }
    if (item.source === "OPPORTUNITY" && item.nextActionDueAt) {
      const dueDate = item.nextActionDueAt.slice(0, 10);
      const daysUntil = daysBetween(today, dueDate);
      if (daysUntil <= 7) {
        reminders.push({
          id: item.id,
          source: item.source,
          reference: item.reference,
          title: item.title,
          customerName: item.customerName,
          ownerName: item.ownerName,
          dueDate,
          daysUntil,
          reason: "NEXT_ACTION",
          nextAction: item.nextAction,
        });
      }
    }
  }
  reminders.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    period,
    baseCurrencyCode,
    target: {
      configured: targets.length > 0,
      targetBase: targetValue,
      weightedGapBase: decimal(targetValue).sub(decimal(weightedValue)).toFixed(AMOUNT_SCALE),
      coveragePercent: percent(weightedValue, targetValue),
      actualGapBase: decimal(targetValue).sub(decimal(invoiceValue)).toFixed(AMOUNT_SCALE),
    },
    totals: {
      itemCount: items.length,
      pipelineValueBase: pipelineValue,
      weightedValueBase: weightedValue,
      renewalCount: items.filter((item) => item.source === "RENEWAL").length,
      renewalValueBase: bySource[0].valueBase,
      renewalWeightedBase: bySource[0].weightedValueBase,
      opportunityCount: items.filter((item) => item.source === "OPPORTUNITY").length,
      opportunityValueBase: bySource[1].valueBase,
      opportunityWeightedBase: bySource[1].weightedValueBase,
      actualInvoicedBase: invoiceValue,
      actualPaidBase: paidValue,
      conversionMissingCount: items.filter((item) => item.conversionMissing).length,
    },
    bySource,
    byOwner,
    byMonth,
    reminders: reminders.slice(0, 12),
    items,
  };
}

export function amountToBase(input: {
  amount: string;
  currencyCode: string;
  baseCurrencyCode: string;
  rates: Map<string, string>;
}): { valueBase: string; conversionMissing: boolean } {
  const { amount, currencyCode, baseCurrencyCode, rates } = input;
  if (currencyCode === baseCurrencyCode) {
    return { valueBase: money(amount), conversionMissing: false };
  }

  const direct = rates.get(`${currencyCode}:${baseCurrencyCode}`);
  if (direct) {
    return { valueBase: money(decimal(amount).mul(decimal(direct))), conversionMissing: false };
  }

  const inverse = rates.get(`${baseCurrencyCode}:${currencyCode}`);
  if (inverse) {
    return { valueBase: money(decimal(amount).div(decimal(inverse))), conversionMissing: false };
  }

  return { valueBase: money(amount), conversionMissing: true };
}
