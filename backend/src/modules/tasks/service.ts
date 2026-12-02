import type { Prisma } from "@prisma/client";
import { ForbiddenError, NotFoundError, ValidationFailedError } from "../../common/errors/app-error";
import type { AuditLogsService } from "../audit-logs/service";
import type { RequestMeta } from "../auth/types";
import { toTaskPage, type TaskSort } from "./page";
import type { TasksRepository } from "./repository";
import { TASKS_MODULE, TASK_PRIORITIES, TASK_STATUS_TRANSITIONS, TASK_STATUSES, type TaskStatusValue } from "./types";
import type { CreateTaskInput, TaskListQuery, UpdateTaskInput } from "./validation";

export class TasksService {
  constructor(
    private readonly repository: TasksRepository,
    private readonly audit: AuditLogsService,
  ) {}

  async list(organizationId: string, query: TaskListQuery, permissions: string[]) {
    if (query.includeDeleted && !permissions.includes("tasks:delete")) {
      throw new ForbiddenError();
    }
    const sort = (query.sort ?? "createdAt") as TaskSort;
    const rows = await this.repository.list(
      {
        organizationId,
        q: query.q,
        status: query.status,
        priority: query.priority,
        assignedUserId: query.assignedUserId,
        customerId: query.customerId,
        projectId: query.projectId,
        overdue: query.overdue,
        from: query.from,
        to: query.to,
        includeDeleted: query.includeDeleted,
      },
      query.limit,
      sort,
      query.order,
      query.cursor,
    );
    return toTaskPage(rows, query.limit, sort);
  }

  async get(organizationId: string, id: string) {
    const task = await this.repository.findById(organizationId, id);
    if (!task) {
      throw new NotFoundError("Task not found");
    }
    return task;
  }

  async formOptions(organizationId: string) {
    const [customers, contacts, projects, owners] = await Promise.all([
      this.repository.listCustomerOptions(organizationId),
      this.repository.listContactOptions(organizationId),
      this.repository.listProjectOptions(organizationId),
      this.repository.listUserOptions(organizationId),
    ]);
    return {
      customers,
      contacts,
      projects,
      owners,
      statuses: TASK_STATUSES,
      priorities: TASK_PRIORITIES,
    };
  }

  async create(organizationId: string, actorId: string, input: CreateTaskInput, meta: RequestMeta) {
    const assignedUserId = input.assignedUserId ?? actorId;
    await this.requireAssignee(organizationId, assignedUserId);

    let customerId = input.customerId ?? null;
    let contactId = input.contactId ?? null;
    if (input.projectId) {
      const project = await this.repository.findProjectForLink(organizationId, input.projectId);
      if (!project) {
        throw new ValidationFailedError({ projectId: ["Choose a project in this organization"] });
      }
      customerId = customerId ?? project.customerId;
      contactId = contactId ?? project.contactId;
    }
    await this.validateCustomerAndContact(organizationId, customerId, contactId);

    const task = await this.repository.create(organizationId, actorId, {
      ...input,
      assignedUserId,
      customerId: customerId ?? undefined,
      contactId: contactId ?? undefined,
    });
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    await this.record(organizationId, actorId, "tasks.created", "task", task.id, meta, {
      taskId: task.id,
      taskNumber: task.taskNumber,
      title: task.title,
      status: task.status,
      priority: task.priority,
    });
    return task;
  }

  async update(organizationId: string, actorId: string, id: string, input: UpdateTaskInput, meta: RequestMeta) {
    const existing = await this.get(organizationId, id);

    if (input.status && input.status !== existing.status) {
      this.assertTransition(existing.status, input.status);
    }
    if (input.assignedUserId) {
      await this.requireAssignee(organizationId, input.assignedUserId);
    }

    let projectCustomerId: string | null = null;
    let projectContactId: string | null = null;
    if (input.projectId) {
      const project = await this.repository.findProjectForLink(organizationId, input.projectId);
      if (!project) {
        throw new ValidationFailedError({ projectId: ["Choose a project in this organization"] });
      }
      projectCustomerId = project.customerId;
      projectContactId = project.contactId;
    }

    const customerId =
      input.customerId !== undefined
        ? input.customerId
        : input.projectId
          ? projectCustomerId
          : existing.customerId;
    const contactId =
      input.contactId !== undefined ? input.contactId : input.projectId ? projectContactId : existing.contactId;
    await this.validateCustomerAndContact(organizationId, customerId, customerId ? contactId : null);

    const updated = await this.repository.update(organizationId, id, actorId, {
      ...input,
      customerId,
      contactId: customerId ? contactId : null,
    });
    if (!updated) {
      throw new NotFoundError("Task not found");
    }

    await this.record(organizationId, actorId, "tasks.updated", "task", id, meta, {
      taskId: id,
      changes: input,
    });
    return updated;
  }

  async changeStatus(
    organizationId: string,
    actorId: string,
    id: string,
    status: TaskStatusValue,
    meta: RequestMeta,
  ) {
    const existing = await this.get(organizationId, id);
    if (status === existing.status) {
      return existing;
    }
    this.assertTransition(existing.status, status);

    const updated = await this.repository.changeStatus(organizationId, id, actorId, status);
    if (!updated) {
      throw new NotFoundError("Task not found");
    }

    await this.record(organizationId, actorId, "tasks.status_changed", "task", id, meta, {
      taskId: id,
      taskNumber: existing.taskNumber,
      from: existing.status,
      to: status,
    });
    return updated;
  }

  async remove(organizationId: string, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.get(organizationId, id);
    const removed = await this.repository.softDelete(organizationId, id, actorId);
    if (!removed) {
      throw new NotFoundError("Task not found");
    }
    await this.record(organizationId, actorId, "tasks.deleted", "task", id, meta, {
      taskId: id,
      taskNumber: existing.taskNumber,
      title: existing.title,
    });
    return { id, deletedAt: new Date().toISOString() };
  }

  async listAudit(organizationId: string, id: string, limit: number, cursor?: string) {
    await this.get(organizationId, id);
    return this.audit.list(organizationId, limit, cursor, { entityType: "task", entityId: id });
  }

  private assertTransition(from: TaskStatusValue, to: TaskStatusValue) {
    if (!TASK_STATUS_TRANSITIONS[from].includes(to)) {
      throw new ValidationFailedError({
        status: [`Cannot move a task from ${from} to ${to}`],
      });
    }
  }

  private async validateCustomerAndContact(
    organizationId: string,
    customerId: string | null | undefined,
    contactId: string | null | undefined,
  ) {
    if (customerId) {
      const customer = await this.repository.findCustomerForLink(organizationId, customerId);
      if (!customer) {
        throw new ValidationFailedError({ customerId: ["Choose a customer in this organization"] });
      }
    }
    if (contactId) {
      if (!customerId) {
        throw new ValidationFailedError({ contactId: ["Choose a customer before selecting a contact"] });
      }
      const contact = await this.repository.findContactForLink(organizationId, contactId);
      if (!contact || contact.customerId !== customerId) {
        throw new ValidationFailedError({ contactId: ["Choose a contact that belongs to this customer"] });
      }
    }
  }

  private async requireAssignee(organizationId: string, userId: string) {
    if (!(await this.repository.findActiveOrgUser(organizationId, userId))) {
      throw new ValidationFailedError({ assignedUserId: ["Choose an active user in this organization"] });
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
      module: TASKS_MODULE,
      entityType,
      entityId,
      oldValues,
      newValues,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}
