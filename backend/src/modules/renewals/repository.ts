import {
  DocumentType,
  Prisma,
  type PrismaClient,
  type RenewalBillingCycle,
  type RenewalStatus,
  type RenewalType,
} from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { buildRenewalListWhere, type RenewalListFilter } from "./list-filter";
import { decodeRenewalCursor, renewalCursorWhere, type RenewalSort } from "./page";

const renewalSelect = {
  id: true,
  organizationId: true,
  renewalNumber: true,
  title: true,
  description: true,
  type: true,
  status: true,
  customerId: true,
  contactId: true,
  projectId: true,
  productId: true,
  invoiceId: true,
  ownerUserId: true,
  currencyCode: true,
  quantity: true,
  unitPrice: true,
  totalValue: true,
  billingCycle: true,
  startDate: true,
  expiryDate: true,
  noticeDays: true,
  autoRenew: true,
  lastRenewedAt: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RenewalSelect;

export type RenewalRow = Prisma.RenewalGetPayload<{ select: typeof renewalSelect }>;

export type RenewalView = RenewalRow & {
  owner: { id: string; firstName: string; lastName: string; email: string } | null;
  customer: { id: string; customerNumber: string; displayName: string } | null;
  contact: { id: string; displayName: string; email: string | null; phone: string | null } | null;
  project: { id: string; projectNumber: string; name: string; status: string } | null;
  product: { id: string; code: string; name: string } | null;
  invoice: { id: string; invoiceNumber: string; status: string; total: Prisma.Decimal } | null;
};

export class RenewalsRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(
    filter: RenewalListFilter,
    limit: number,
    sort: RenewalSort,
    order: "asc" | "desc",
    cursor?: string,
  ): Promise<RenewalView[]> {
    const decoded = cursor ? decodeRenewalCursor(cursor) : null;
    const where = buildRenewalListWhere(filter);
    const rows = await this.db.renewal.findMany({
      where: decoded && decoded.sort === sort ? { AND: [where, renewalCursorWhere(decoded, order)] } : where,
      orderBy: [{ [sort]: order }, { id: order }],
      take: limit + 1,
      select: renewalSelect,
    });
    return this.enrich(rows);
  }

  async findById(organizationId: string, id: string, includeDeleted = false): Promise<RenewalView | null> {
    const row = await this.db.renewal.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: renewalSelect,
    });
    if (!row) {
      return null;
    }
    const [enriched] = await this.enrich([row]);
    return enriched ?? null;
  }

  async listCustomerOptions(organizationId: string) {
    return this.db.customer.findMany({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
      orderBy: { displayName: "asc" },
      take: 250,
      select: { id: true, customerNumber: true, displayName: true, email: true, currencyCode: true },
    });
  }

  async listContactOptions(organizationId: string, customerId?: string) {
    return this.db.contact.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: "ACTIVE",
        ...(customerId ? { customerId } : {}),
      },
      orderBy: { displayName: "asc" },
      take: 250,
      select: { id: true, customerId: true, displayName: true, email: true, phone: true },
    });
  }

  async listProjectOptions(organizationId: string) {
    return this.db.project.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { name: "asc" },
      take: 250,
      select: { id: true, projectNumber: true, name: true, status: true, customerId: true },
    });
  }

  async listProductOptions(organizationId: string) {
    return this.db.product.findMany({
      where: { organizationId, deletedAt: null, status: "ACTIVE" },
      orderBy: { name: "asc" },
      take: 250,
      select: { id: true, code: true, name: true },
    });
  }

  async listInvoiceOptions(organizationId: string) {
    return this.db.invoice.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, invoiceNumber: true, customerId: true, status: true, total: true },
    });
  }

  async listUserOptions(organizationId: string) {
    return this.db.user.findMany({
      where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async listCurrencyOptions() {
    return this.db.currency.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { code: true, name: true },
    });
  }

  async findCustomerForLink(organizationId: string, customerId: string) {
    return this.db.customer.findFirst({
      where: { id: customerId, organizationId, deletedAt: null },
      select: { id: true, displayName: true, currencyCode: true },
    });
  }

  async findContactForLink(organizationId: string, contactId: string) {
    return this.db.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      select: { id: true, customerId: true, displayName: true },
    });
  }

  async findProjectForLink(organizationId: string, projectId: string) {
    return this.db.project.findFirst({
      where: { id: projectId, organizationId, deletedAt: null },
      select: { id: true, customerId: true, projectNumber: true, name: true },
    });
  }

  async findProductForLink(organizationId: string, productId: string) {
    return this.db.product.findFirst({
      where: { id: productId, organizationId, deletedAt: null },
      select: { id: true, code: true, name: true },
    });
  }

  async findInvoiceForLink(organizationId: string, invoiceId: string) {
    return this.db.invoice.findFirst({
      where: { id: invoiceId, organizationId, deletedAt: null },
      select: { id: true, invoiceNumber: true, customerId: true },
    });
  }

  async findActiveOrgUser(organizationId: string, userId: string) {
    return this.db.user.findFirst({
      where: { id: userId, status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async currencyIsActive(code: string): Promise<boolean> {
    const currency = await this.db.currency.findUnique({ where: { code }, select: { isActive: true } });
    return currency?.isActive === true;
  }

  async create(organizationId: string, actorId: string, input: RenewalCreateData) {
    const id = await this.transaction(async (tx) => {
      const renewalNumber = await allocateDocumentNumberIn(tx, organizationId, DocumentType.RENEWAL);
      const created = await tx.renewal.create({
        data: {
          organizationId,
          renewalNumber,
          title: input.title,
          description: input.description ?? null,
          type: (input.type as RenewalType | undefined) ?? "SUBSCRIPTION",
          status: (input.status as RenewalStatus | undefined) ?? "DRAFT",
          customerId: input.customerId,
          contactId: input.contactId ?? null,
          projectId: input.projectId ?? null,
          productId: input.productId ?? null,
          invoiceId: input.invoiceId ?? null,
          ownerUserId: input.ownerUserId ?? actorId,
          currencyCode: input.currencyCode,
          quantity: input.quantity,
          unitPrice: input.unitPrice,
          totalValue: input.totalValue,
          billingCycle: (input.billingCycle as RenewalBillingCycle | undefined) ?? "ANNUAL",
          startDate: dateOnly(input.startDate),
          expiryDate: dateOnly(input.expiryDate),
          noticeDays: input.noticeDays ?? 30,
          autoRenew: input.autoRenew ?? false,
          createdById: actorId,
          updatedById: actorId,
        },
        select: { id: true },
      });
      return created.id;
    });
    return this.findById(organizationId, id);
  }

  async update(organizationId: string, id: string, actorId: string, input: RenewalUpdateData) {
    const existing = await this.findById(organizationId, id);
    if (!existing) {
      return null;
    }
    await this.db.renewal.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
        ...(input.type !== undefined ? { type: input.type as RenewalType } : {}),
        ...(input.status !== undefined
          ? {
              status: input.status as RenewalStatus,
              ...(input.status === "RENEWED" ? { lastRenewedAt: new Date() } : {}),
            }
          : {}),
        ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
        ...(input.contactId !== undefined ? { contactId: input.contactId ?? null } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId ?? null } : {}),
        ...(input.productId !== undefined ? { productId: input.productId ?? null } : {}),
        ...(input.invoiceId !== undefined ? { invoiceId: input.invoiceId ?? null } : {}),
        ...(input.ownerUserId ? { ownerUserId: input.ownerUserId } : {}),
        ...(input.currencyCode !== undefined ? { currencyCode: input.currencyCode } : {}),
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        ...(input.unitPrice !== undefined ? { unitPrice: input.unitPrice } : {}),
        ...(input.totalValue !== undefined ? { totalValue: input.totalValue } : {}),
        ...(input.billingCycle !== undefined ? { billingCycle: input.billingCycle as RenewalBillingCycle } : {}),
        ...(input.startDate !== undefined ? { startDate: dateOnly(input.startDate) } : {}),
        ...(input.expiryDate !== undefined ? { expiryDate: dateOnly(input.expiryDate) } : {}),
        ...(input.noticeDays !== undefined ? { noticeDays: input.noticeDays } : {}),
        ...(input.autoRenew !== undefined ? { autoRenew: input.autoRenew } : {}),
        updatedById: actorId,
      },
    });
    return this.findById(organizationId, id);
  }

  async changeStatus(organizationId: string, id: string, actorId: string, status: RenewalStatus) {
    const result = await this.db.renewal.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        status,
        ...(status === "RENEWED" ? { lastRenewedAt: new Date() } : {}),
        updatedById: actorId,
      },
    });
    if (result.count !== 1) {
      return null;
    }
    return this.findById(organizationId, id);
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const result = await this.db.renewal.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  private async enrich(rows: RenewalRow[]): Promise<RenewalView[]> {
    if (rows.length === 0) {
      return [];
    }
    const customerIds = unique(rows.map((row) => row.customerId));
    const contactIds = unique(rows.map((row) => row.contactId));
    const projectIds = unique(rows.map((row) => row.projectId));
    const productIds = unique(rows.map((row) => row.productId));
    const invoiceIds = unique(rows.map((row) => row.invoiceId));
    const ownerIds = unique(rows.map((row) => row.ownerUserId));

    const [customers, contacts, projects, products, invoices, owners] = await Promise.all([
      customerIds.length > 0
        ? this.db.customer.findMany({
            where: { id: { in: customerIds } },
            select: { id: true, customerNumber: true, displayName: true },
          })
        : Promise.resolve([]),
      contactIds.length > 0
        ? this.db.contact.findMany({
            where: { id: { in: contactIds } },
            select: { id: true, displayName: true, email: true, phone: true },
          })
        : Promise.resolve([]),
      projectIds.length > 0
        ? this.db.project.findMany({
            where: { id: { in: projectIds } },
            select: { id: true, projectNumber: true, name: true, status: true },
          })
        : Promise.resolve([]),
      productIds.length > 0
        ? this.db.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, code: true, name: true },
          })
        : Promise.resolve([]),
      invoiceIds.length > 0
        ? this.db.invoice.findMany({
            where: { id: { in: invoiceIds } },
            select: { id: true, invoiceNumber: true, status: true, total: true },
          })
        : Promise.resolve([]),
      ownerIds.length > 0
        ? this.db.user.findMany({
            where: { id: { in: ownerIds } },
            select: { id: true, firstName: true, lastName: true, email: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = new Map(customers.map((item) => [item.id, item]));
    const contactMap = new Map(contacts.map((item) => [item.id, item]));
    const projectMap = new Map(projects.map((item) => [item.id, item]));
    const productMap = new Map(products.map((item) => [item.id, item]));
    const invoiceMap = new Map(invoices.map((item) => [item.id, item]));
    const ownerMap = new Map(owners.map((item) => [item.id, item]));

    return rows.map((row) => ({
      ...row,
      owner: ownerMap.get(row.ownerUserId) ?? null,
      customer: customerMap.get(row.customerId) ?? null,
      contact: row.contactId ? contactMap.get(row.contactId) ?? null : null,
      project: row.projectId ? projectMap.get(row.projectId) ?? null : null,
      product: row.productId ? productMap.get(row.productId) ?? null : null,
      invoice: row.invoiceId ? invoiceMap.get(row.invoiceId) ?? null : null,
    }));
  }
}

function unique(values: Array<string | null>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export interface RenewalCreateData {
  title: string;
  description?: string;
  type?: string;
  status?: string;
  customerId: string;
  contactId?: string;
  projectId?: string;
  productId?: string;
  invoiceId?: string;
  ownerUserId?: string;
  currencyCode: string;
  quantity: string;
  unitPrice: string;
  totalValue: string;
  billingCycle?: string;
  startDate: string;
  expiryDate: string;
  noticeDays?: number;
  autoRenew?: boolean;
}

export interface RenewalUpdateData {
  title?: string;
  description?: string | null;
  type?: string;
  status?: string;
  customerId?: string;
  contactId?: string | null;
  projectId?: string | null;
  productId?: string | null;
  invoiceId?: string | null;
  ownerUserId?: string;
  currencyCode?: string;
  quantity?: string;
  unitPrice?: string;
  totalValue?: string;
  billingCycle?: string;
  startDate?: string;
  expiryDate?: string;
  noticeDays?: number;
  autoRenew?: boolean;
}
