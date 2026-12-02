import { Prisma, type TaskPriority, type TaskStatus } from "@prisma/client";
import { createdAtRange } from "../../common/pagination/list-query";
import type { TaskPriorityValue, TaskStatusValue } from "./types";

export interface TaskListFilter {
  organizationId: string;
  q?: string;
  status?: TaskStatusValue;
  priority?: TaskPriorityValue;
  assignedUserId?: string;
  customerId?: string;
  projectId?: string;
  overdue?: boolean;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
}

export function buildTaskListWhere(filter: TaskListFilter): Prisma.TaskWhereInput {
  const search = filter.q?.trim();
  const createdAt = createdAtRange(filter.from, filter.to);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  return {
    organizationId: filter.organizationId,
    ...(filter.includeDeleted ? {} : { deletedAt: null }),
    ...(filter.status ? { status: filter.status as TaskStatus } : {}),
    ...(filter.priority ? { priority: filter.priority as TaskPriority } : {}),
    ...(filter.assignedUserId ? { assignedUserId: filter.assignedUserId } : {}),
    ...(filter.customerId ? { customerId: filter.customerId } : {}),
    ...(filter.projectId ? { projectId: filter.projectId } : {}),
    ...(filter.overdue
      ? { dueDate: { lt: today }, status: { notIn: ["DONE", "CANCELLED"] satisfies TaskStatus[] } }
      : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { taskNumber: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}
