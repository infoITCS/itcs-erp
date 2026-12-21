import { Prisma } from "@prisma/client";
import { ConflictError, ForbiddenError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import type { AuditLogsService } from "../audit-logs/service";
import type { RequestMeta } from "../auth/types";
import type { InvoicesService } from "../invoices/service";
import { toRenewalPage, type RenewalSort } from "./page";
import type { RenewalsRepository } from "./repository";
import {
  RENEWALS_MODULE,
  RENEWAL_BILLING_CYCLES,
  RENEWAL_STATUSES,
  RENEWAL_STATUS_TRANSITIONS,
  RENEWAL_TYPES,
  type RenewalStatusValue,
} from "./types";
import type {
  ConvertRenewalInvoiceInput,
  CreateRenewalInput,
  RenewalListQuery,
  UpdateRenewalInput,
} from "./validation";

export class RenewalsService {
  constructor(
    private readonly repository: RenewalsRepository,
    private readonly audit: AuditLogsService,
    private readonly invoices: InvoicesService,
  ) {}

  async list(organizationId: string, query: RenewalListQuery, permissions: string[]) {
    if (query.includeDeleted && !permissions.includes("renewals:delete")) {
      throw new ForbiddenError();
    }
    const sort = (query.sort ?? "createdAt") as RenewalSort;
    const rows = await this.repository.list(
      {
        organizationId,
        q: query.q,
        status: query.status,
        type: query.type,
        customerId: query.customerId,
        ownerUserId: query.ownerUserId,
        projectId: query.projectId,
        expiring: query.expiring,
        from: query.from,
        to: query.to,
        includeDeleted: query.includeDeleted,
      },
      query.limit,
      sort,
      query.order,
      query.cursor,
    );
    return toRenewalPage(rows, query.limit, sort);
  }

  async get(organizationId: string, id: string) {
    const renewal = await this.repository.findById(organizationId, id);
    if (!renewal) {
      throw new NotFoundError("Renewal not found");
    }
    return renewal;
  }

  async formOptions(organizationId: string) {
    const [customers, contacts, projects, products, invoices, owners, currencies] = await Promise.all([
      this.repository.listCustomerOptions(organizationId),
      this.repository.listContactOptions(organizationId),
      this.repository.listProjectOptions(organizationId),
      this.repository.listProductOptions(organizationId),
      this.repository.listInvoiceOptions(organizationId),
      this.repository.listUserOptions(organizationId),
      this.repository.listCurrencyOptions(),
    ]);
    return {
      customers,
      contacts,
      projects,
      products,
      invoices,
      owners,
      currencies,
      types: RENEWAL_TYPES,
      statuses: RENEWAL_STATUSES,
      billingCycles: RENEWAL_BILLING_CYCLES,
    };
  }

  async create(organizationId: string, actorId: string, input: CreateRenewalInput, meta: RequestMeta) {
    const customer = await this.repository.findCustomerForLink(organizationId, input.customerId);
    if (!customer) {
      throw new ValidationFailedError({ customerId: ["Choose a customer in this organization"] });
    }
    await this.validateContact(organizationId, input.customerId, input.contactId);
    const project = input.projectId
      ? await this.requireProject(organizationId, input.projectId)
      : null;
    if (project && project.customerId && project.customerId !== input.customerId) {
      throw new ValidationFailedError({ projectId: ["Choose a project that belongs to this customer"] });
    }
    if (input.productId) {
      await this.requireProduct(organizationId, input.productId);
    }
    if (input.invoiceId) {
      await this.validateInvoice(organizationId, input.customerId, input.invoiceId);
    }

    const ownerUserId = input.ownerUserId ?? actorId;
    await this.requireOwner(organizationId, ownerUserId);
    const currencyCode = input.currencyCode ?? customer.currencyCode ?? "PKR";
    await this.requireCurrency(currencyCode);

    const quantity = input.quantity ?? "1";
    const unitPrice = input.unitPrice ?? "0";
    const totalValue = total(quantity, unitPrice);

    const renewal = await this.repository.create(organizationId, actorId, {
      ...input,
      ownerUserId,
      currencyCode,
      quantity,
      unitPrice,
      totalValue,
    });
    if (!renewal) {
      throw new NotFoundError("Renewal not found");
    }

    await this.record(organizationId, actorId, "renewals.created", "renewal", renewal.id, meta, {
      renewalId: renewal.id,
      renewalNumber: renewal.renewalNumber,
      title: renewal.title,
      status: renewal.status,
      customerId: renewal.customerId,
      totalValue: renewal.totalValue.toString(),
    });
    return renewal;
  }

  async update(organizationId: string, actorId: string, id: string, input: UpdateRenewalInput, meta: RequestMeta) {
    const existing = await this.get(organizationId, id);

    if (input.status && input.status !== existing.status) {
      this.assertTransition(existing.status, input.status);
    }
    if (input.ownerUserId) {
      await this.requireOwner(organizationId, input.ownerUserId);
    }
    if (input.currencyCode) {
      await this.requireCurrency(input.currencyCode);
    }

    const customerId = input.customerId ?? existing.customerId;
    const customer = await this.repository.findCustomerForLink(organizationId, customerId);
    if (!customer) {
      throw new ValidationFailedError({ customerId: ["Choose a customer in this organization"] });
    }
    const contactId = input.contactId !== undefined ? input.contactId : existing.contactId;
    await this.validateContact(organizationId, customerId, customerId ? contactId : null);

    const projectId = input.projectId !== undefined ? input.projectId : existing.projectId;
    if (projectId) {
      await this.requireProject(organizationId, projectId);
    }
    const productId = input.productId !== undefined ? input.productId : existing.productId;
    if (productId) {
      await this.requireProduct(organizationId, productId);
    }
    const invoiceId = input.invoiceId !== undefined ? input.invoiceId : existing.invoiceId;
    if (invoiceId) {
      await this.validateInvoice(organizationId, customerId, invoiceId);
    }

    const startDate = input.startDate ?? dateString(existing.startDate);
    const expiryDate = input.expiryDate ?? dateString(existing.expiryDate);
    if (startDate > expiryDate) {
      throw new ValidationFailedError({ expiryDate: ["Expiry date cannot be before the start date"] });
    }

    const quantity = input.quantity ?? existing.quantity.toString();
    const unitPrice = input.unitPrice ?? existing.unitPrice.toString();

    const updated = await this.repository.update(organizationId, id, actorId, {
      ...input,
      customerId,
      contactId: customerId ? contactId : null,
      projectId,
      productId,
      invoiceId,
      quantity,
      unitPrice,
      totalValue: total(quantity, unitPrice),
    });
    if (!updated) {
      throw new NotFoundError("Renewal not found");
    }

    await this.record(organizationId, actorId, "renewals.updated", "renewal", id, meta, {
      renewalId: id,
      changes: input,
    });
    return updated;
  }

  async changeStatus(
    organizationId: string,
    actorId: string,
    id: string,
    status: RenewalStatusValue,
    meta: RequestMeta,
  ) {
    const existing = await this.get(organizationId, id);
    if (status === existing.status) {
      return existing;
    }
    this.assertTransition(existing.status, status);

    const updated = await this.repository.changeStatus(organizationId, id, actorId, status);
    if (!updated) {
      throw new NotFoundError("Renewal not found");
    }

    await this.record(organizationId, actorId, "renewals.status_changed", "renewal", id, meta, {
      renewalId: id,
      renewalNumber: existing.renewalNumber,
      from: existing.status,
      to: status,
    });
    return updated;
  }

  async createInvoice(
    organizationId: string,
    actorId: string,
    id: string,
    input: ConvertRenewalInvoiceInput,
    meta: RequestMeta,
  ) {
    const existing = await this.get(organizationId, id);
    if (existing.invoiceId) {
      throw new ConflictError("This renewal already has a linked invoice");
    }
    if (existing.status === "CANCELLED") {
      throw new ValidationFailedError({ status: ["A cancelled renewal cannot be invoiced"] });
    }

    const invoice = await this.invoices.create(
      organizationId,
      actorId,
      {
        customerId: existing.customerId,
        contactId: existing.contactId ?? undefined,
        ownerUserId: existing.ownerUserId,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        customerReference: input.customerReference ?? existing.renewalNumber,
        currencyCode: existing.currencyCode,
        notes: input.notes ?? `Generated from renewal ${existing.renewalNumber}`,
        terms: input.terms,
        internalNotes: undefined,
        lines: [
          {
            productId: existing.productId ?? undefined,
            productCode: existing.product?.code,
            productName: existing.product?.name ?? existing.title,
            description: existing.description ?? existing.title,
            unitOfMeasure: undefined,
            quantity: existing.quantity.toString(),
            unitPrice: existing.unitPrice.toString(),
            discountPercent: "0",
          },
        ],
      },
      meta,
    );

    const updated = await this.repository.update(organizationId, id, actorId, {
      invoiceId: invoice.id,
    });
    if (!updated) {
      throw new NotFoundError("Renewal not found");
    }

    await this.record(organizationId, actorId, "renewals.invoice_created", "renewal", id, meta, {
      renewalId: id,
      renewalNumber: existing.renewalNumber,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceStatus: invoice.status,
      total: invoice.total.toString(),
    });
    return { invoice, renewal: updated };
  }

  async remove(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.get(organizationId, id);
    const removed = await this.repository.softDelete(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Renewal not found");
    }
    await this.record(organizationId, actorId, "renewals.deleted", "renewal", id, meta, {
      renewalId: id,
      renewalNumber: existing.renewalNumber,
      title: existing.title,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async listAudit(organizationId: string, id: string, limit: number, cursor?: string) {
    await this.get(organizationId, id);
    return this.audit.list(organizationId, limit, cursor, { entityType: "renewal", entityId: id });
  }

  private assertTransition(from: RenewalStatusValue, to: RenewalStatusValue) {
    if (!RENEWAL_STATUS_TRANSITIONS[from].includes(to)) {
      throw new ValidationFailedError({
        status: [`Cannot move a renewal from ${from} to ${to}`],
      });
    }
  }

  private async validateContact(
    organizationId: string,
    customerId: string,
    contactId: string | null | undefined,
  ) {
    if (!contactId) {
      return;
    }
    const contact = await this.repository.findContactForLink(organizationId, contactId);
    if (!contact || contact.customerId !== customerId) {
      throw new ValidationFailedError({ contactId: ["Choose a contact that belongs to this customer"] });
    }
  }

  private async requireProject(organizationId: string, projectId: string) {
    const project = await this.repository.findProjectForLink(organizationId, projectId);
    if (!project) {
      throw new ValidationFailedError({ projectId: ["Choose a project in this organization"] });
    }
    return project;
  }

  private async requireProduct(organizationId: string, productId: string) {
    const product = await this.repository.findProductForLink(organizationId, productId);
    if (!product) {
      throw new ValidationFailedError({ productId: ["Choose a product in this organization"] });
    }
    return product;
  }

  private async validateInvoice(organizationId: string, customerId: string, invoiceId: string) {
    const invoice = await this.repository.findInvoiceForLink(organizationId, invoiceId);
    if (!invoice) {
      throw new ValidationFailedError({ invoiceId: ["Choose an invoice in this organization"] });
    }
    if (invoice.customerId !== customerId) {
      throw new ValidationFailedError({ invoiceId: ["Choose an invoice that belongs to this customer"] });
    }
  }

  private async requireOwner(organizationId: string, userId: string) {
    if (!(await this.repository.findActiveOrgUser(organizationId, userId))) {
      throw new ValidationFailedError({ ownerUserId: ["Choose an active user in this organization"] });
    }
  }

  private async requireCurrency(code: string) {
    if (!(await this.repository.currencyIsActive(code))) {
      throw new ValidationFailedError({ currencyCode: ["Choose an active currency"] });
    }
  }

  private record(
    organizationId: string,
    actorId: string,
    action: string,
    entityType: string,
    entityId: string,
    meta: RequestMeta,
    newValues: Prisma.InputJsonValue,
    oldValues?: Prisma.InputJsonValue,
  ) {
    return this.audit.record({
      organizationId,
      userId: actorId,
      action,
      module: RENEWALS_MODULE,
      entityType,
      entityId,
      oldValues,
      newValues,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}

function total(quantity: string, unitPrice: string): string {
  return new Prisma.Decimal(quantity).mul(new Prisma.Decimal(unitPrice)).toFixed(4);
}

function dateString(value: Date): string {
  return value.toISOString().slice(0, 10);
}
