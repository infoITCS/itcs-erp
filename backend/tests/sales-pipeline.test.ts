import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolvePipelinePeriod } from "../src/modules/sales-pipeline/period";
import { amountToBase, buildSalesPipelineSummary } from "../src/modules/sales-pipeline/summary";
import type { PipelineItem, PipelineOwnerOption } from "../src/modules/sales-pipeline/types";
import { salesTargetSchema } from "../src/modules/sales-pipeline/validation";

const owners: PipelineOwnerOption[] = [
  { id: "11111111-1111-4111-8111-111111111111", firstName: "Ayesha", lastName: "Khan", email: "ayesha@example.com" },
  { id: "22222222-2222-4222-8222-222222222222", firstName: "Bilal", lastName: "Ahmed", email: "bilal@example.com" },
];

const renewalItem: PipelineItem = {
  id: "33333333-3333-4333-8333-333333333333",
  source: "RENEWAL",
  reference: "REN-00001",
  title: "Firewall support renewal",
  customerId: "44444444-4444-4444-8444-444444444444",
  customerName: "Northwind",
  productId: null,
  productName: "Firewall support",
  ownerUserId: owners[0].id,
  ownerName: "Ayesha Khan",
  ownerEmail: owners[0].email,
  status: "ACTIVE",
  type: "SUPPORT",
  billingCycle: "ANNUAL",
  currencyCode: "PKR",
  value: "1000.0000",
  valueBase: "1000.0000",
  probabilityPercent: 90,
  weightedValueBase: "900.0000",
  expectedDate: "2026-12-20",
  daysUntil: 10,
  noticeDays: 30,
  autoRenew: true,
  nextAction: null,
  nextActionDueAt: null,
  invoiceId: null,
  projectId: null,
  reminderDue: true,
  conversionMissing: false,
};

const opportunityItem: PipelineItem = {
  ...renewalItem,
  id: "55555555-5555-4555-8555-555555555555",
  source: "OPPORTUNITY",
  reference: "OPP-00001",
  title: "Security upgrade",
  productName: "Managed security",
  ownerUserId: owners[1].id,
  ownerName: "Bilal Ahmed",
  ownerEmail: owners[1].email,
  status: "PROPOSAL",
  type: null,
  billingCycle: null,
  value: "2000.0000",
  valueBase: "2000.0000",
  probabilityPercent: 50,
  weightedValueBase: "1000.0000",
  expectedDate: "2026-12-28",
  daysUntil: 18,
  noticeDays: null,
  autoRenew: null,
  nextAction: "Send revised proposal",
  nextActionDueAt: "2020-01-01T00:00:00.000Z",
  reminderDue: false,
};

describe("sales pipeline periods", () => {
  it("resolves month boundaries and navigation anchors", () => {
    const period = resolvePipelinePeriod("MONTH", "2026-12-15");
    assert.equal(period.label, "December 2026");
    assert.equal(period.from, "2026-12-01");
    assert.equal(period.to, "2027-01-01");
    assert.equal(period.previousAnchor, "2026-11-01");
    assert.equal(period.nextAnchor, "2027-01-01");
  });

  it("resolves quarters and years", () => {
    const quarter = resolvePipelinePeriod("QUARTER", "2026-12-15");
    assert.equal(quarter.label, "Q4 2026");
    assert.equal(quarter.from, "2026-10-01");
    assert.equal(quarter.to, "2027-01-01");
    assert.equal(quarter.previousAnchor, "2026-07-01");

    const year = resolvePipelinePeriod("YEAR", "2026-12-15");
    assert.equal(year.label, "2026");
    assert.equal(year.from, "2026-01-01");
    assert.equal(year.to, "2027-01-01");
    assert.equal(year.previousAnchor, "2025-01-01");
  });
});

describe("sales pipeline summary", () => {
  it("combines renewals and opportunities against targets and actuals", () => {
    const summary = buildSalesPipelineSummary({
      period: resolvePipelinePeriod("MONTH", "2026-12-15"),
      baseCurrencyCode: "PKR",
      items: [renewalItem, opportunityItem],
      targets: [{ ownerUserId: owners[0].id, targetAmount: "2500.0000" }],
      actuals: [
        {
          ownerUserId: owners[0].id,
          month: "2026-12",
          invoicedBase: "1200.0000",
          paidBase: "500.0000",
        },
      ],
      owners,
    });

    assert.equal(summary.totals.itemCount, 2);
    assert.equal(summary.totals.pipelineValueBase, "3000.0000");
    assert.equal(summary.totals.weightedValueBase, "1900.0000");
    assert.equal(summary.totals.renewalWeightedBase, "900.0000");
    assert.equal(summary.totals.opportunityWeightedBase, "1000.0000");
    assert.equal(summary.totals.actualInvoicedBase, "1200.0000");
    assert.equal(summary.totals.actualPaidBase, "500.0000");
    assert.equal(summary.target.targetBase, "2500.0000");
    assert.equal(summary.target.weightedGapBase, "600.0000");
    assert.equal(summary.target.coveragePercent, 76);
    assert.equal(summary.byMonth[0].weightedBase, "1900.0000");
    assert.equal(
      summary.byOwner.find((owner) => owner.ownerUserId === owners[0].id)?.ownerName,
      "Ayesha Khan",
    );
    assert.equal(summary.reminders.length, 2);
  });

  it("converts renewal currency into the base currency with direct, inverse, and missing rates", () => {
    const direct = amountToBase({
      amount: "100",
      currencyCode: "USD",
      baseCurrencyCode: "PKR",
      rates: new Map([["USD:PKR", "280"]]),
    });
    assert.equal(direct.valueBase, "28000.0000");
    assert.equal(direct.conversionMissing, false);

    const inverse = amountToBase({
      amount: "100",
      currencyCode: "USD",
      baseCurrencyCode: "PKR",
      rates: new Map([["PKR:USD", "0.005"]]),
    });
    assert.equal(inverse.valueBase, "20000.0000");
    assert.equal(inverse.conversionMissing, false);

    const missing = amountToBase({
      amount: "100",
      currencyCode: "EUR",
      baseCurrencyCode: "PKR",
      rates: new Map(),
    });
    assert.equal(missing.valueBase, "100.0000");
    assert.equal(missing.conversionMissing, true);
  });
});

describe("sales target validation", () => {
  it("accepts one target shape per period and rejects invalid period numbers", () => {
    assert.equal(
      salesTargetSchema.safeParse({
        ownerUserId: owners[0].id,
        periodType: "MONTH",
        periodYear: 2026,
        periodNumber: 12,
        targetAmount: "250000.00",
      }).success,
      true,
    );
    assert.equal(
      salesTargetSchema.safeParse({
        ownerUserId: owners[0].id,
        periodType: "MONTH",
        periodYear: 2026,
        periodNumber: 13,
        targetAmount: "250000.00",
      }).success,
      false,
    );
    assert.equal(
      salesTargetSchema.safeParse({
        ownerUserId: owners[0].id,
        periodType: "YEAR",
        periodYear: 2026,
        periodNumber: 1,
        targetAmount: "250000.00",
      }).success,
      false,
    );
  });
});
