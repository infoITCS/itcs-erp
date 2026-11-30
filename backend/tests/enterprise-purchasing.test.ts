import assert from "node:assert/strict";
import { describe, it } from "node:test";
import express from "express";
import request from "supertest";
import { ValidationFailedError } from "../src/common/errors/app-error";
import { withIdempotency } from "../src/common/idempotency";
import {
  assertExpensePaymentTransition,
  assertExpenseTransition,
  expensePaymentStatusFromAmount,
} from "../src/modules/expenses/types";
import { PurchasingService } from "../src/modules/purchasing/service";
import { assertPurchaseOrderTransition } from "../src/modules/purchasing/types";
import { assertVendorQuoteTransition } from "../src/modules/vendor-quotes/types";

const meta = { ipAddress: null, userAgent: null };
const audit = { async record() {} };

describe("enterprise purchasing rules", () => {
  it("blocks purchase orders moving directly from sent to billed", () => {
    assert.doesNotThrow(() => assertPurchaseOrderTransition("RECEIVED", "PARTIALLY_BILLED"));
    assert.doesNotThrow(() => assertPurchaseOrderTransition("PARTIALLY_BILLED", "BILLED"));
    assert.throws(() => assertPurchaseOrderTransition("SENT", "BILLED"));
    assert.throws(() => assertPurchaseOrderTransition("DRAFT", "RECEIVED"));
  });

  it("blocks vendor quote conversion before acceptance", () => {
    assert.doesNotThrow(() => assertVendorQuoteTransition("ACCEPTED", "CONVERTED"));
    assert.throws(() => assertVendorQuoteTransition("DRAFT", "CONVERTED"));
    assert.throws(() => assertVendorQuoteTransition("CONVERTED", "SENT"));
  });

  it("enforces expense approval and payment states", () => {
    assert.doesNotThrow(() => assertExpenseTransition("APPROVED", "POSTED"));
    assert.throws(() => assertExpenseTransition("DRAFT", "POSTED"));
    assert.doesNotThrow(() => assertExpensePaymentTransition("PAID", "RECONCILED"));
    assert.throws(() => assertExpensePaymentTransition("RECONCILED", "UNPAID"));
    assert.equal(expensePaymentStatusFromAmount("0", "100"), "UNPAID");
    assert.equal(expensePaymentStatusFromAmount("40", "100"), "PARTIALLY_PAID");
    assert.equal(expensePaymentStatusFromAmount("100", "100"), "PAID");
  });

  it("requires a posted receiving note before a purchase-order bill", async () => {
    const service = new PurchasingService(
      {
        async findVendor() {
          return { id: "v1", status: "ACTIVE", currencyCode: "USD" };
        },
        async findOrder() {
          return {
            id: "po-1",
            purchaseOrderNumber: "PO-1",
            vendorId: "v1",
            status: "RECEIVED",
            currencyCode: "USD",
            amountReceived: "0",
            amountBilled: "0",
            receipts: [],
            lines: [],
          };
        },
      } as never,
      audit as never,
    );

    await assert.rejects(
      service.createBill(
        "org-1",
        "actor-1",
        {
          vendorId: "v1",
          purchaseOrderId: "po-1",
          lines: [{ productId: "p1", productName: "Widget", quantity: "1", unitPrice: "10" }],
        } as never,
        meta,
      ),
      (error: unknown) => {
        assert.ok(error instanceof ValidationFailedError);
        assert.match(error.errors?.purchaseOrderId?.[0] ?? "", /Post a receiving note before creating a vendor bill/);
        return true;
      },
    );
  });

  it("flags billed quantities beyond the received quantity", async () => {
    let payload: Record<string, unknown> | null = null;
    const service = new PurchasingService(
      {
        async findBill() {
          return {
            id: "bill-1",
            billNumber: "BILL-1",
            status: "DRAFT",
            purchaseOrderId: "po-1",
            currencyCode: "USD",
            total: "1200",
            amountPaid: "0",
            lines: [{ id: "bl-1", productId: "p1", quantity: "12", unitPrice: "100" }],
          };
        },
        async findOrder() {
          return {
            id: "po-1",
            status: "RECEIVED",
            currencyCode: "USD",
            amountBilled: "0",
            lines: [
              {
                id: "pol-1",
                productId: "p1",
                quantity: "10",
                receivedQuantity: "10",
                billedQuantity: "0",
                unitPrice: "100",
              },
            ],
          };
        },
        async findOrganization() {
          return { purchaseQuantityTolerancePercent: "2", purchasePriceTolerancePercent: "5" };
        },
        async approveBill(_organizationId: string, _actorId: string, _id: string, data: Record<string, unknown>) {
          payload = data;
          return { id: "bill-1", status: "APPROVED" };
        },
      } as never,
      audit as never,
    );

    await assert.rejects(
      service.approveBill("org-1", "actor-1", "bill-1", meta),
      (error: unknown) => {
        assert.ok(error instanceof ValidationFailedError);
        assert.match(error.errors?.lines?.[0] ?? "", /exceed the received quantities/);
        return true;
      },
    );
    assert.equal(payload, null);
  });

  it("marks an order partially billed when the bill covers only received stock", async () => {
    let payload: Record<string, unknown> | null = null;
    const service = new PurchasingService(
      {
        async findBill() {
          return {
            id: "bill-1",
            billNumber: "BILL-1",
            status: "DRAFT",
            purchaseOrderId: "po-1",
            currencyCode: "USD",
            total: "400",
            amountPaid: "0",
            lines: [{ id: "bl-1", productId: "p1", quantity: "4", unitPrice: "100" }],
          };
        },
        async findOrder() {
          return {
            id: "po-1",
            status: "RECEIVED",
            currencyCode: "USD",
            amountBilled: "0",
            lines: [
              {
                id: "pol-1",
                productId: "p1",
                quantity: "10",
                receivedQuantity: "10",
                billedQuantity: "0",
                unitPrice: "100",
              },
            ],
          };
        },
        async findOrganization() {
          return { purchaseQuantityTolerancePercent: "2", purchasePriceTolerancePercent: "5" };
        },
        async approveBill(_organizationId: string, _actorId: string, _id: string, data: Record<string, unknown>) {
          payload = data;
          return { id: "bill-1", status: "APPROVED" };
        },
      } as never,
      audit as never,
    );

    await service.approveBill("org-1", "actor-1", "bill-1", meta);
    assert.deepEqual(payload?.lineUpdates, [{ id: "pol-1", billedQuantity: "4.0000" }]);
    assert.equal(payload?.orderStatus, "PARTIALLY_BILLED");
    assert.equal(payload?.amountBilled, "400.0000");
  });

  it("replays an idempotent create response without saving twice", async () => {
    let saved = 0;
    let stored: { response: unknown; statusCode: number; requestHash: string } | null = null;
    const idempotency = {
      async find() {
        return stored;
      },
      async save(input: { response: unknown; statusCode: number; requestHash: string }) {
        saved += 1;
        stored = { response: input.response, statusCode: input.statusCode, requestHash: input.requestHash };
      },
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.auth = { organizationId: "org-1", userId: "actor-1" } as never;
      next();
    });
    app.post(
      "/vendor-quotes",
      withIdempotency(idempotency as never, "vendor-quotes", "VENDOR_QUOTE"),
      (_req, res) => {
        res.status(201).json({ success: true, data: { id: "quote-1" }, message: "Vendor quote created" });
      },
    );

    const first = await request(app)
      .post("/vendor-quotes")
      .set("idempotency-key", "key-1")
      .send({ vendorId: "v1" });
    const second = await request(app)
      .post("/vendor-quotes")
      .set("idempotency-key", "key-1")
      .send({ vendorId: "v1" });

    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.deepEqual(second.body, first.body);
    assert.equal(saved, 1);
  });
});
