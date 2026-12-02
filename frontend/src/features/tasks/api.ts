import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";

export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_INITIAL_STATUSES: TaskStatus[] = ["TODO", "IN_PROGRESS"];

export const TASK_STATUS_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
  IN_PROGRESS: ["TODO", "BLOCKED", "DONE", "CANCELLED"],
  BLOCKED: ["TODO", "IN_PROGRESS", "CANCELLED"],
  DONE: ["IN_PROGRESS"],
  CANCELLED: ["TODO"],
};

export interface TaskUserRef {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface TaskCustomerRef {
  id: string;
  customerNumber: string;
  displayName: string;
}

export interface TaskContactRef {
  id: string;
  customerId: string;
  displayName: string;
  email: string | null;
  phone: string | null;
}

export interface TaskProjectRef {
  id: string;
  projectNumber: string;
  name: string;
  status: string;
  customerId?: string | null;
  contactId?: string | null;
}

export interface Task {
  id: string;
  organizationId: string;
  taskNumber: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignedUserId: string;
  customerId: string | null;
  contactId: string | null;
  projectId: string | null;
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  createdById: string;
  updatedById: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignee: TaskUserRef | null;
  customer: TaskCustomerRef | null;
  contact: { id: string; displayName: string; email: string | null; phone: string | null } | null;
  project: TaskProjectRef | null;
}

export interface TaskFormOptions {
  customers: Array<TaskCustomerRef & { email: string | null }>;
  contacts: TaskContactRef[];
  projects: TaskProjectRef[];
  owners: TaskUserRef[];
  statuses: TaskStatus[];
  priorities: TaskPriority[];
}

export interface Page<T> {
  items: T[];
  pageInfo: { limit: number; hasNextPage: boolean; nextCursor: string | null };
}

export interface TaskListParams {
  q?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedUserId?: string;
  customerId?: string;
  projectId?: string;
  overdue?: boolean;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
  cursor?: string;
  limit?: number;
  sort?: "createdAt" | "title";
  order?: "asc" | "desc";
}

export interface TaskCreateWrite {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedUserId?: string;
  customerId?: string;
  contactId?: string;
  projectId?: string;
  startDate?: string;
  dueDate?: string;
}

export interface TaskUpdateWrite {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  assignedUserId?: string;
  customerId?: string | null;
  contactId?: string | null;
  projectId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listTasks(params: Record<string, string | number | boolean | undefined>): Promise<Page<Task>> {
  return data(http.get<ApiSuccess<Page<Task>>>("/api/v1/tasks", { params }));
}

export function getTaskFormOptions(): Promise<TaskFormOptions> {
  return data(http.get<ApiSuccess<TaskFormOptions>>("/api/v1/tasks/form-options"));
}

export function getTask(id: string): Promise<Task> {
  return data(http.get<ApiSuccess<Task>>(`/api/v1/tasks/${id}`));
}

export function createTask(body: TaskCreateWrite): Promise<Task> {
  return data(http.post("/api/v1/tasks", body));
}

export function updateTask(id: string, body: TaskUpdateWrite): Promise<Task> {
  return data(http.patch(`/api/v1/tasks/${id}`, body));
}

export function changeTaskStatus(id: string, status: TaskStatus): Promise<Task> {
  return data(http.post(`/api/v1/tasks/${id}/status`, { status }));
}

export function deleteTask(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/tasks/${id}`));
}
