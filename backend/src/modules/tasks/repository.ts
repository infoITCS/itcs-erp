import { DocumentType, Prisma, type PrismaClient, type TaskPriority, type TaskStatus } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { buildTaskListWhere, type TaskListFilter } from "./list-filter";
import { decodeTaskCursor, taskCursorWhere, type TaskSort } from "./page";

const taskSelect = {
  id: true,
  organizationId: true,
  taskNumber: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  assignedUserId: true,
  customerId: true,
  contactId: true,
  projectId: true,
  startDate: true,
  dueDate: true,
  completedAt: true,
  createdById: true,
  updatedById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TaskSelect;

export type TaskRow = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

export type TaskView = TaskRow & {
  assignee: { id: string; firstName: string; lastName: string; email: string } | null;
  customer: { id: string; customerNumber: string; displayName: string } | null;
  contact: { id: string; displayName: string; email: string | null; phone: string | null } | null;
  project: { id: string; projectNumber: string; name: string; status: string } | null;
};

export class TasksRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async list(
    filter: TaskListFilter,
    limit: number,
    sort: TaskSort,
    order: "asc" | "desc",
    cursor?: string,
  ): Promise<TaskView[]> {
    const decoded = cursor ? decodeTaskCursor(cursor) : null;
    const where = buildTaskListWhere(filter);
    const rows = await this.db.task.findMany({
      where: decoded && decoded.sort === sort ? { AND: [where, taskCursorWhere(decoded, order)] } : where,
      orderBy: [{ [sort]: order }, { id: order }],
      take: limit + 1,
      select: taskSelect,
    });
    return this.enrich(rows);
  }

  async findById(organizationId: string, id: string, includeDeleted = false): Promise<TaskView | null> {
    const row = await this.db.task.findFirst({
      where: { id, organizationId, ...(includeDeleted ? {} : { deletedAt: null }) },
      select: taskSelect,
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
      select: { id: true, customerNumber: true, displayName: true, email: true },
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
      select: { id: true, projectNumber: true, name: true, status: true, customerId: true, contactId: true },
    });
  }

  async listUserOptions(organizationId: string) {
    return this.db.user.findMany({
      where: { status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async findCustomerForLink(organizationId: string, customerId: string) {
    return this.db.customer.findFirst({
      where: { id: customerId, organizationId, deletedAt: null },
      select: { id: true, displayName: true },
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
      select: { id: true, customerId: true, contactId: true, projectNumber: true, name: true },
    });
  }

  async findActiveOrgUser(organizationId: string, userId: string) {
    return this.db.user.findFirst({
      where: { id: userId, status: "ACTIVE", memberships: { some: { organizationId, status: "ACTIVE" } } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  }

  async create(organizationId: string, actorId: string, input: TaskCreateData) {
    const id = await this.transaction(async (tx) => {
      const taskNumber = await allocateDocumentNumberIn(tx, organizationId, DocumentType.TASK);
      const created = await tx.task.create({
        data: {
          organizationId,
          taskNumber,
          title: input.title,
          description: input.description ?? null,
          status: (input.status as TaskStatus | undefined) ?? "TODO",
          priority: (input.priority as TaskPriority | undefined) ?? "MEDIUM",
          assignedUserId: input.assignedUserId ?? actorId,
          customerId: input.customerId ?? null,
          contactId: input.contactId ?? null,
          projectId: input.projectId ?? null,
          startDate: input.startDate ? dateOnly(input.startDate) : null,
          dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
          createdById: actorId,
          updatedById: actorId,
        },
        select: { id: true },
      });
      return created.id;
    });
    return this.findById(organizationId, id);
  }

  async update(organizationId: string, id: string, actorId: string, input: TaskUpdateData) {
    const existing = await this.findById(organizationId, id);
    if (!existing) {
      return null;
    }
    await this.db.task.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
        ...(input.status !== undefined
          ? { status: input.status as TaskStatus, completedAt: input.status === "DONE" ? new Date() : null }
          : {}),
        ...(input.priority !== undefined ? { priority: input.priority as TaskPriority } : {}),
        ...(input.assignedUserId ? { assignedUserId: input.assignedUserId } : {}),
        ...(input.customerId !== undefined ? { customerId: input.customerId ?? null } : {}),
        ...(input.contactId !== undefined ? { contactId: input.contactId ?? null } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId ?? null } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate ? dateOnly(input.startDate) : null } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate ? dateOnly(input.dueDate) : null } : {}),
        updatedById: actorId,
      },
    });
    return this.findById(organizationId, id);
  }

  async changeStatus(organizationId: string, id: string, actorId: string, status: TaskStatus) {
    const result = await this.db.task.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: {
        status,
        completedAt: status === "DONE" ? new Date() : null,
        updatedById: actorId,
      },
    });
    if (result.count !== 1) {
      return null;
    }
    return this.findById(organizationId, id);
  }

  async softDelete(organizationId: string, id: string, actorId: string) {
    const result = await this.db.task.updateMany({
      where: { id, organizationId, deletedAt: null },
      data: { deletedAt: new Date(), updatedById: actorId },
    });
    return result.count === 1;
  }

  private async enrich(rows: TaskRow[]): Promise<TaskView[]> {
    if (rows.length === 0) {
      return [];
    }
    const customerIds = unique(rows.map((row) => row.customerId));
    const contactIds = unique(rows.map((row) => row.contactId));
    const projectIds = unique(rows.map((row) => row.projectId));
    const userIds = unique(rows.map((row) => row.assignedUserId));

    const [customers, contacts, projects, users] = await Promise.all([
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
      userIds.length > 0
        ? this.db.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, firstName: true, lastName: true, email: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = new Map(customers.map((item) => [item.id, item]));
    const contactMap = new Map(contacts.map((item) => [item.id, item]));
    const projectMap = new Map(projects.map((item) => [item.id, item]));
    const userMap = new Map(users.map((item) => [item.id, item]));

    return rows.map((row) => ({
      ...row,
      assignee: userMap.get(row.assignedUserId) ?? null,
      customer: row.customerId ? customerMap.get(row.customerId) ?? null : null,
      contact: row.contactId ? contactMap.get(row.contactId) ?? null : null,
      project: row.projectId ? projectMap.get(row.projectId) ?? null : null,
    }));
  }
}

function unique(values: Array<string | null>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export interface TaskCreateData {
  title: string;
  description?: string;
  status?: string;
  priority?: string;
  assignedUserId?: string;
  customerId?: string;
  contactId?: string;
  projectId?: string;
  startDate?: string;
  dueDate?: string;
}

export interface TaskUpdateData {
  title?: string;
  description?: string | null;
  status?: string;
  priority?: string;
  assignedUserId?: string;
  customerId?: string | null;
  contactId?: string | null;
  projectId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
}
