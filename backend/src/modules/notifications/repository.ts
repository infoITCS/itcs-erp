import { BaseRepository } from "../../common/database/base-repository";

export interface ErpNotificationItem {
  id: string;
  category: "RENEWAL" | "FINANCE" | "TASK" | "INVENTORY";
  severity: "CRITICAL" | "WARNING" | "INFO";
  title: string;
  message: string;
  link: string;
  createdAt: string;
}

export class NotificationsRepository extends BaseRepository {
  async listForOrganization(organizationId: string, userId?: string): Promise<ErpNotificationItem[]> {
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [renewals, overdueInvoices, openTasks, lowStockProducts, taxPendingInvoices] = await Promise.all([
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
      this.db.task.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ["TODO", "IN_PROGRESS"] },
          ...(userId ? { assignedUserId: userId } : {}),
        },
        select: { id: true, title: true, priority: true, dueDate: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      this.db.product.findMany({
        where: {
          organizationId,
          deletedAt: null,
          isActive: true,
          trackInventory: true,
        },
        select: { id: true, code: true, name: true, availableQuantity: true, reorderPoint: true, updatedAt: true },
        take: 50,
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

    for (const inv of taxPendingInvoices) {
      items.push({
        id: `inv-tax-${inv.id}`,
        category: "FINANCE",
        severity: "INFO",
        title: `Sales Tax Pending: ${inv.invoiceNumber}`,
        message: `Issued ${inv.issueDate.toISOString().slice(0, 10)} — mark Sales Tax Submitted once filed.`,
        link: `/invoices/${inv.id}`,
        createdAt: inv.issueDate.toISOString(),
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
      const avail = Number(p.availableQuantity);
      const reorder = Number(p.reorderPoint);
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
