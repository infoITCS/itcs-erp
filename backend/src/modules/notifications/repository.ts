import { BaseRepository } from "../../common/database/base-repository";

export interface ErpNotificationItem {
  id: string;
  category: "RENEWAL" | "FINANCE" | "SALES" | "PURCHASING" | "TASK" | "INVENTORY";
  severity: "CRITICAL" | "WARNING" | "INFO";
  title: string;
  message: string;
  link: string;
  createdAt: string;
}

export class NotificationsRepository extends BaseRepository {
  async listForOrganization(organizationId: string, _userId?: string): Promise<ErpNotificationItem[]> {
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      renewals,
      overdueInvoices,
      draftInvoices,
      taxPendingInvoices,
      expiringQuotes,
      pendingOrders,
      overdueBills,
      openTasks,
      lowStockProducts,
    ] = await Promise.all([
      this.db.renewal.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["ACTIVE", "EXPIRED"] },
          expiryDate: { lte: in30Days },
        },
        select: { id: true, renewalNumber: true, title: true, expiryDate: true, status: true },
        orderBy: { expiryDate: "asc" },
        take: 15,
      }),
      this.db.invoice.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["SENT", "PARTIALLY_PAID"] },
          dueDate: { lt: now },
        },
        select: { id: true, invoiceNumber: true, dueDate: true, total: true, currencyCode: true },
        orderBy: { dueDate: "asc" },
        take: 15,
      }),
      this.db.invoice.findMany({
        where: { organizationId, deletedAt: null, status: "DRAFT" },
        select: { id: true, invoiceNumber: true, total: true, currencyCode: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      this.db.invoice.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["SENT", "PAID", "PARTIALLY_PAID"] },
          salesTaxSubmitted: false,
        },
        select: { id: true, invoiceNumber: true, issueDate: true },
        orderBy: { issueDate: "desc" },
        take: 10,
      }),
      this.db.quote.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: "SENT",
          validUntil: { lte: in7Days },
        },
        select: { id: true, quoteNumber: true, validUntil: true, total: true, currencyCode: true },
        orderBy: { validUntil: "asc" },
        take: 10,
      }),
      this.db.salesOrder.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: "CONFIRMED",
        },
        select: { id: true, salesOrderNumber: true, total: true, currencyCode: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      this.db.vendorBill.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["APPROVED", "PARTIALLY_PAID"] },
          dueDate: { lt: now },
        },
        select: { id: true, billNumber: true, dueDate: true, total: true, currencyCode: true },
        orderBy: { dueDate: "asc" },
        take: 10,
      }),
      this.db.task.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["TODO", "IN_PROGRESS"] },
        },
        select: { id: true, title: true, priority: true, dueDate: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      this.db.product.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: "ACTIVE",
        },
        select: {
          id: true,
          code: true,
          name: true,
          minimumStockQuantity: true,
          updatedAt: true,
          inventoryBalances: { select: { quantity: true } },
        },
        take: 50,
      }),
    ]);

    const items: ErpNotificationItem[] = [];

    for (const r of renewals) {
      const expired = r.expiryDate < now || r.status === "EXPIRED";
      items.push({
        id: `renewal-${r.id}`,
        category: "RENEWAL",
        severity: expired ? "CRITICAL" : "WARNING",
        title: expired ? `Renewal Expired: ${r.renewalNumber}` : `Renewal Due Soon: ${r.renewalNumber}`,
        message: `${r.title} (${r.expiryDate.toISOString().slice(0, 10)})`,
        link: "/renewals",
        createdAt: r.expiryDate.toISOString(),
      });
    }

    for (const inv of overdueInvoices) {
      items.push({
        id: `inv-overdue-${inv.id}`,
        category: "FINANCE",
        severity: "CRITICAL",
        title: `Overdue Invoice: ${inv.invoiceNumber}`,
        message: `Due ${inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : ""} · ${inv.currencyCode} ${Number(inv.total).toLocaleString()}`,
        link: `/invoices/${inv.id}`,
        createdAt: (inv.dueDate ?? now).toISOString(),
      });
    }

    for (const inv of draftInvoices) {
      items.push({
        id: `inv-draft-${inv.id}`,
        category: "FINANCE",
        severity: "INFO",
        title: `Draft Invoice Pending: ${inv.invoiceNumber}`,
        message: `${inv.currencyCode} ${Number(inv.total).toLocaleString()} — awaiting Finance review/send.`,
        link: `/invoices/${inv.id}`,
        createdAt: inv.createdAt.toISOString(),
      });
    }

    for (const inv of taxPendingInvoices) {
      items.push({
        id: `inv-tax-${inv.id}`,
        category: "FINANCE",
        severity: "WARNING",
        title: `Sales Tax Pending: ${inv.invoiceNumber}`,
        message: `Issued ${inv.issueDate.toISOString().slice(0, 10)} — mark Sales Tax Submitted once filed.`,
        link: `/invoices/${inv.id}`,
        createdAt: inv.issueDate.toISOString(),
      });
    }

    for (const q of expiringQuotes) {
      const expired = q.validUntil ? q.validUntil < now : false;
      items.push({
        id: `quote-${q.id}`,
        category: "SALES",
        severity: expired ? "CRITICAL" : "WARNING",
        title: expired ? `Quote Expired: ${q.quoteNumber}` : `Quote Expiring Soon: ${q.quoteNumber}`,
        message: `${q.currencyCode} ${Number(q.total).toLocaleString()} · Valid until ${q.validUntil ? q.validUntil.toISOString().slice(0, 10) : "—"}`,
        link: `/quotes/${q.id}`,
        createdAt: (q.validUntil ?? now).toISOString(),
      });
    }

    for (const so of pendingOrders) {
      items.push({
        id: `so-${so.id}`,
        category: "SALES",
        severity: "INFO",
        title: `Active Sales Order: ${so.salesOrderNumber}`,
        message: `${so.currencyCode} ${Number(so.total).toLocaleString()} — ready for delivery/invoicing.`,
        link: `/orders/${so.id}`,
        createdAt: so.createdAt.toISOString(),
      });
    }

    for (const bill of overdueBills) {
      items.push({
        id: `bill-overdue-${bill.id}`,
        category: "PURCHASING",
        severity: "CRITICAL",
        title: `Overdue Vendor Bill: ${bill.billNumber}`,
        message: `Due ${bill.dueDate ? bill.dueDate.toISOString().slice(0, 10) : ""} · ${bill.currencyCode} ${Number(bill.total).toLocaleString()}`,
        link: `/bills/${bill.id}`,
        createdAt: (bill.dueDate ?? now).toISOString(),
      });
    }

    for (const t of openTasks) {
      items.push({
        id: `task-${t.id}`,
        category: "TASK",
        severity: t.priority === "CRITICAL" || t.priority === "HIGH" ? "WARNING" : "INFO",
        title: `Task: ${t.title}`,
        message: `Priority: ${t.priority}${t.dueDate ? ` · Due ${t.dueDate.toISOString().slice(0, 10)}` : ""}`,
        link: "/tasks",
        createdAt: t.createdAt.toISOString(),
      });
    }

    for (const p of lowStockProducts) {
      if (p.inventoryBalances.length === 0) continue;
      const avail = p.inventoryBalances.reduce((sum, b) => sum + Number(b.quantity), 0);
      const reorder = Number(p.minimumStockQuantity);
      if (avail <= reorder) {
        items.push({
          id: `stock-${p.id}`,
          category: "INVENTORY",
          severity: avail <= 0 ? "CRITICAL" : "WARNING",
          title: avail <= 0 ? `Out of Stock: ${p.code}` : `Low Stock: ${p.code}`,
          message: `${p.name} — Available: ${avail} (Reorder at ${reorder})`,
          link: "/inventory",
          createdAt: p.updatedAt.toISOString(),
        });
      }
    }

    return items;
  }
}
