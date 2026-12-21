import type { PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";

export class ReportsRepository extends BaseRepository {
  constructor(db: PrismaClient, protected readonly readDb: PrismaClient) {
    super(db);
  }

  protected getReadClient(): PrismaClient {
    return this.readDb;
  }

  async salesSummary(organizationId: string) {
    const db = this.getReadClient();
    const now = new Date();
    const in30Days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 30));

    const [invoices, quotesCount, ordersCount, resellers, renewals, openOpportunities] = await Promise.all([
      db.invoice.findMany({
        where: { organizationId, deletedAt: null, status: { not: "VOID" } },
        select: {
          id: true,
          invoiceNumber: true,
          saleCategory: true,
          currencyCode: true,
          total: true,
          totalBase: true,
          amountPaid: true,
          status: true,
          issueDate: true,
          resellerId: true,
          reseller: { select: { id: true, displayName: true, defaultCommissionPercent: true } },
          customer: { select: { id: true, displayName: true } },
        },
      }),
      db.quote.count({ where: { organizationId, deletedAt: null } }),
      db.salesOrder.count({ where: { organizationId, deletedAt: null } }),
      db.reseller.findMany({
        where: { organizationId, deletedAt: null },
        select: {
          id: true,
          resellerNumber: true,
          displayName: true,
          status: true,
          defaultCommissionPercent: true,
          _count: { select: { customers: true } },
        },
      }),
      db.renewal.findMany({
        where: { organizationId, deletedAt: null, status: { not: "CANCELLED" } },
        select: {
          id: true,
          status: true,
          expiryDate: true,
          totalValue: true,
        },
      }),
      db.opportunity.findMany({
        where: { organizationId, deletedAt: null, stage: { notIn: ["WON", "LOST"] } },
        select: { estimatedValueBase: true, estimatedValue: true, stage: true },
      }),
    ]);

    let totalInvoicedBase = 0;
    let totalPaid = 0;
    const categoryMap = new Map<string, { code: string; count: number; totalBase: number }>();
    const currencyMap = new Map<string, { currencyCode: string; count: number; total: number }>();
    const monthMap = new Map<string, number>();
    const resellerStats = new Map<string, { invoiceCount: number; revenueBase: number }>();

    for (const inv of invoices) {
      const baseAmt = Number(inv.totalBase ?? inv.total);
      const origAmt = Number(inv.total);
      totalInvoicedBase += baseAmt;
      totalPaid += Number(inv.amountPaid);

      const cat = categoryMap.get(inv.saleCategory) ?? { code: inv.saleCategory, count: 0, totalBase: 0 };
      cat.count += 1;
      cat.totalBase += baseAmt;
      categoryMap.set(inv.saleCategory, cat);

      const cur = currencyMap.get(inv.currencyCode) ?? { currencyCode: inv.currencyCode, count: 0, total: 0 };
      cur.count += 1;
      cur.total += origAmt;
      currencyMap.set(inv.currencyCode, cur);

      const month = inv.issueDate.toISOString().slice(0, 7);
      monthMap.set(month, (monthMap.get(month) ?? 0) + baseAmt);

      if (inv.resellerId) {
        const rs = resellerStats.get(inv.resellerId) ?? { invoiceCount: 0, revenueBase: 0 };
        rs.invoiceCount += 1;
        rs.revenueBase += baseAmt;
        resellerStats.set(inv.resellerId, rs);
      }
    }

    const resellerPerformance = resellers
      .map((r) => {
        const stat = resellerStats.get(r.id) ?? { invoiceCount: 0, revenueBase: 0 };
        const commissionPct = Number(r.defaultCommissionPercent ?? 0);
        const estimatedReward = (stat.revenueBase * commissionPct) / 100;
        const rewardTier =
          stat.revenueBase >= 5_000_000
            ? "Platinum"
            : stat.revenueBase >= 1_500_000
              ? "Gold"
              : stat.revenueBase > 0
                ? "Silver"
                : "Starter";
        return {
          id: r.id,
          resellerNumber: r.resellerNumber,
          displayName: r.displayName,
          status: r.status,
          customerCount: r._count.customers,
          invoiceCount: stat.invoiceCount,
          revenueBase: stat.revenueBase,
          commissionPercent: commissionPct,
          estimatedReward,
          rewardTier,
        };
      })
      .sort((a, b) => b.revenueBase - a.revenueBase);

    const pipelineValueBase = openOpportunities.reduce(
      (sum, o) => sum + Number(o.estimatedValueBase ?? o.estimatedValue ?? 0),
      0,
    );

    const expiringSoonCount = renewals.filter(
      (r) => r.expiryDate <= in30Days && r.status === "ACTIVE",
    ).length;

    return {
      totals: {
        invoiceCount: invoices.length,
        quotesCount,
        ordersCount,
        totalInvoicedBase,
        totalPaid,
        outstandingBase: Math.max(0, totalInvoicedBase - totalPaid),
        pipelineValueBase,
        openOpportunitiesCount: openOpportunities.length,
      },
      bySaleCategory: Array.from(categoryMap.values()).sort((a, b) => b.totalBase - a.totalBase),
      byCurrency: Array.from(currencyMap.values()),
      monthlyRevenue: Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-6)
        .map(([month, totalBase]) => ({ month, totalBase })),
      resellerPerformance,
      renewalSummary: {
        totalCount: renewals.length,
        expiringSoon30d: expiringSoonCount,
        totalAnnualValue: renewals.reduce((sum, r) => sum + Number(r.totalValue), 0),
      },
    };
  }

  async financeSummary(organizationId: string) {
    const now = new Date();
    const [invoices, vendorBills, expenses, bankAccounts] = await Promise.all([
      this.db.invoice.findMany({
        where: { organizationId, deletedAt: null, status: { not: "VOID" } },
        select: { total: true, totalBase: true, amountPaid: true, dueDate: true, status: true, salesTaxSubmitted: true },
      }),
      this.db.vendorBill.findMany({
        where: { organizationId, deletedAt: null, status: { not: "VOID" } },
        select: { total: true, amountPaid: true, dueDate: true, status: true },
      }),
      this.db.expense.findMany({
        where: { organizationId, deletedAt: null, status: { not: "VOID" } },
        select: { total: true, totalBase: true, paymentStatus: true, invoiceId: true },
      }),
      this.db.bankAccount.findMany({
        where: { organizationId, deletedAt: null, isActive: true },
        select: { id: true, accountName: true, bankName: true, currencyCode: true, currentBalance: true },
      }),
    ]);

    let arTotal = 0;
    let arOverdue = 0;
    let taxSubmittedCount = 0;
    let taxPendingCount = 0;
    for (const inv of invoices) {
      const total = Number(inv.totalBase ?? inv.total);
      const paid = Number(inv.amountPaid);
      const balance = Math.max(0, total - paid);
      arTotal += balance;
      if (balance > 0 && inv.dueDate && inv.dueDate < now) {
        arOverdue += balance;
      }
      if (inv.salesTaxSubmitted) taxSubmittedCount += 1;
      else taxPendingCount += 1;
    }

    let apTotal = 0;
    let apOverdue = 0;
    for (const bill of vendorBills) {
      const balance = Math.max(0, Number(bill.total) - Number(bill.amountPaid));
      apTotal += balance;
      if (balance > 0 && bill.dueDate && bill.dueDate < now) {
        apOverdue += balance;
      }
    }

    let totalExpenses = 0;
    let whtExpensesTotal = 0;
    for (const exp of expenses) {
      const val = Number(exp.totalBase ?? exp.total);
      totalExpenses += val;
      if (exp.invoiceId) whtExpensesTotal += val;
    }

    const totalBankBalance = bankAccounts.reduce((sum, b) => sum + Number(b.currentBalance), 0);

    return {
      accountsReceivable: Number(arTotal.toFixed(2)),
      overdueReceivable: Number(arOverdue.toFixed(2)),
      accountsPayable: Number(apTotal.toFixed(2)),
      overduePayable: Number(apOverdue.toFixed(2)),
      taxSubmittedCount,
      taxPendingCount,
      totalExpenses: Number(totalExpenses.toFixed(2)),
      whtExpensesTotal: Number(whtExpensesTotal.toFixed(2)),
      totalBankBalance: Number(totalBankBalance.toFixed(2)),
      bankAccounts: bankAccounts.map((b) => ({
        id: b.id,
        accountName: b.accountName,
        bankName: b.bankName,
        currencyCode: b.currencyCode,
        currentBalance: Number(b.currentBalance),
      })),
    };
  }

  async inventorySummary(organizationId: string) {
    const [products, purchaseOrders] = await Promise.all([
      this.db.product.findMany({
        where: { organizationId, deletedAt: null, isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          productType: true,
          trackInventory: true,
          onHandQuantity: true,
          availableQuantity: true,
          reorderPoint: true,
          costPrice: true,
        },
      }),
      this.db.purchaseOrder.findMany({
        where: { organizationId, deletedAt: null, status: { not: "CANCELLED" } },
        select: { total: true, status: true },
      }),
    ]);

    let stockedCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalValuation = 0;
    const lowStockItems: Array<{ id: string; code: string; name: string; available: number; reorderPoint: number }> = [];

    for (const p of products) {
      if (!p.trackInventory) continue;
      stockedCount += 1;
      const onHand = Number(p.onHandQuantity);
      const available = Number(p.availableQuantity);
      const reorder = Number(p.reorderPoint);
      const cost = Number(p.costPrice ?? 0);
      totalValuation += onHand * cost;
      if (available <= 0) {
        outOfStockCount += 1;
      }
      if (available <= reorder) {
        lowStockCount += 1;
        lowStockItems.push({ id: p.id, code: p.code, name: p.name, available, reorderPoint: reorder });
      }
    }

    const totalPoValue = purchaseOrders.reduce((sum, po) => sum + Number(po.total), 0);

    return {
      totalProducts: products.length,
      stockedCount,
      lowStockCount,
      outOfStockCount,
      totalValuation: Number(totalValuation.toFixed(2)),
      purchaseOrdersCount: purchaseOrders.length,
      purchaseOrdersValue: Number(totalPoValue.toFixed(2)),
      lowStockItems: lowStockItems.slice(0, 20),
    };
  }
}
