import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { ConflictError, ValidationFailedError } from "../src/common/errors/app-error";
import type { AuditEntry } from "../src/modules/audit-logs/types";
import type { InvoicesService } from "../src/modules/invoices/service";
import type { CreateInvoiceInput } from "../src/modules/invoices/validation";
import type { RenewalsRepository, RenewalView } from "../src/modules/renewals/repository";
import { RenewalsService } from "../src/modules/renewals/service";
import { convertRenewalInvoiceSchema, updateRenewalSchema } from "../src/modules/renewals/validation";

const orgId = "8d6c1b2a-4e3f-4a1b-9c2d-1a2b3c4d5e6f";
const actorId = "6f0b9c3e-1c0a-4f0a-9c1e-6d5b2a9e8f11";
const renewalId = "33333333-3333-4333-8333-333333333333";
const customerId = "44444444-4444-4444-8444-444444444444";
const invoiceId = "77777777-7777-4777-8777-777777777777";
const meta = { ipAddress: "127.0.0.1", userAgent: "test" };

function renewal(overrides: Partial<RenewalView> = {}): RenewalView {
  return {
    id: renewalId,
    organizationId: orgId,
    renewalNumber: "REN-00001",
    title: "Firewall support renewal",
    description: "Annual support for the perimeter firewall",
    type: "SUPPORT",
    status: "ACTIVE",
    customerId,
    contactId: null,
    projectId: null,
    productId: null,
    invoiceId: null,
    ownerUserId: actorId,
    currencyCode: "PKR",
    quantity: new Prisma.Decimal("2.0000"),
    unitPrice: new Prisma.Decimal("1200.0000"),
    totalValue: new Prisma.Decimal("2400.0000"),
    billingCycle: "ANNUAL",
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    expiryDate: new Date("2026-12-31T00:00:00.000Z"),
    noticeDays: 30,
    autoRenew: true,
    lastRenewedAt: null,
    createdById: actorId,
    updatedById: actorId,
    deletedAt: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    owner: { id: actorId, firstName: "Ayesha", lastName: "Khan", email: "ayesha@example.com" },
    customer: { id: customerId, customerNumber: "CUS-00001", displayName: "Northwind" },
    contact: null,
    project: null,
    product: null,
    invoice: null,
    ...overrides,
  };
}

function fakeRepository(source: RenewalView) {
  const updates: Array<{ invoiceId?: string | null }> = [];
  const repository = {
    findById: async () => source,
    update: async (_organizationId: string, _id: string, _actorId: string, input: { invoiceId?: string | null }) => {
      updates.push(input);
      return { ...source, invoiceId: input.invoiceId ?? null };
    },
  } as unknown as RenewalsRepository;
  return { repository, updates };
}

function fakeInvoices() {
  const inputs: CreateInvoiceInput[] = [];
  const service = {
    create: async (
      _organizationId: string,
      _actorId: string,
      input: CreateInvoiceInput,
    ) => {
      inputs.push(input);
      return {
        id: invoiceId,
        invoiceNumber: "INV-00042",
        status: "DRAFT",
        total: new Prisma.Decimal("2400.0000"),
        currencyCode: "PKR",
        customerId,
      };
    },
  } as unknown as InvoicesService;
  return { service, inputs };
}

function fakeAudit(entries: AuditEntry[]) {
  return {
    record: async (entry: AuditEntry) => {
      entries.push(entry);
    },
  };
}

describe("renewal invoice conversion", () => {
  it("creates a draft invoice from the renewal and links it back", async () => {
    const { repository, updates } = fakeRepository(renewal());
    const { service: invoices, inputs } = fakeInvoices();
    const entries: AuditEntry[] = [];
    const service = new RenewalsService(repository, fakeAudit(entries) as never, invoices);

    const result = await service.createInvoice(
      orgId,
      actorId,
      renewalId,
      { issueDate: "2026-12-01", notes: "Renewal billing" },
      meta,
    );

    assert.equal(inputs.length, 1);
    assert.equal(inputs[0].customerId, customerId);
    assert.equal(inputs[0].customerReference, "REN-00001");
    assert.equal(inputs[0].ownerUserId, actorId);
    assert.equal(inputs[0].currencyCode, "PKR");
    assert.equal(inputs[0].notes, "Renewal billing");
    assert.equal(inputs[0].lines[0].quantity, "2");
    assert.equal(inputs[0].lines[0].unitPrice, "1200");
    assert.equal(inputs[0].lines[0].productName, "Firewall support renewal");

    assert.equal(updates.length, 1);
    assert.equal(updates[0].invoiceId, invoiceId);
    assert.equal(result.invoice.invoiceNumber, "INV-00042");
    assert.equal(result.renewal.invoiceId, invoiceId);
    assert.equal(entries[0].action, "renewals.invoice_created");
    assert.equal(entries[0].newValues && entries[0].newValues.invoiceId, invoiceId);
  });

  it("rejects a renewal that is already linked to an invoice", async () => {
    const { repository } = fakeRepository(renewal({ invoiceId }));
    const { service: invoices } = fakeInvoices();
    const service = new RenewalsService(repository, fakeAudit([]) as never, invoices);

    await assert.rejects(
      () => service.createInvoice(orgId, actorId, renewalId, {}, meta),
      (error: unknown) => error instanceof ConflictError,
    );
  });

  it("rejects a cancelled renewal", async () => {
    const { repository } = fakeRepository(renewal({ status: "CANCELLED" }));
    const { service: invoices } = fakeInvoices();
    const service = new RenewalsService(repository, fakeAudit([]) as never, invoices);

    await assert.rejects(
      () => service.createInvoice(orgId, actorId, renewalId, {}, meta),
      (error: unknown) => error instanceof ValidationFailedError,
    );
  });
});

describe("renewal invoice validation", () => {
  it("accepts an empty body and rejects a reversed due date", () => {
    assert.equal(convertRenewalInvoiceSchema.safeParse({}).success, true);
    assert.equal(convertRenewalInvoiceSchema.safeParse(undefined).success, true);
    assert.equal(
      convertRenewalInvoiceSchema.safeParse({ issueDate: "2026-12-10", dueDate: "2026-12-01" }).success,
      false,
    );
  });

  it("keeps quick edit status and pricing validation aligned", () => {
    assert.equal(
      updateRenewalSchema.safeParse({
        title: "Updated renewal",
        status: "RENEWED",
        quantity: "3",
        unitPrice: "1500",
        noticeDays: 45,
        autoRenew: false,
      }).success,
      true,
    );
    assert.equal(updateRenewalSchema.safeParse({ noticeDays: 400 }).success, false);
  });
});
