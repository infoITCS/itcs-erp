import { z } from "zod";
import { listQuerySchema } from "../../common/pagination/list-query";
import { TASK_PRIORITIES, TASK_STATUSES } from "./types";

function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));
}

const taskStatus = z.enum(TASK_STATUSES);
const taskPriority = z.enum(TASK_PRIORITIES);
const dateOnly = z.iso.date();

const createBase = z.object({
  title: z.string().trim().min(1, "Enter a task title").max(200),
  description: optionalText(4000),
  status: z.enum(["TODO", "IN_PROGRESS"]).optional(),
  priority: taskPriority.optional(),
  assignedUserId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  contactId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  startDate: dateOnly.optional(),
  dueDate: dateOnly.optional(),
});

export const createTaskSchema = createBase.refine(
  (value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate,
  { message: "Due date cannot be before the start date", path: ["dueDate"] },
);

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a task title").max(200).optional(),
    description: optionalText(4000).nullable(),
    status: taskStatus.optional(),
    priority: taskPriority.optional(),
    assignedUserId: z.uuid().optional(),
    customerId: z.uuid().nullable().optional(),
    contactId: z.uuid().nullable().optional(),
    projectId: z.uuid().nullable().optional(),
    startDate: dateOnly.nullable().optional(),
    dueDate: dateOnly.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "Provide a field to update" })
  .refine(
    (value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate,
    { message: "Due date cannot be before the start date", path: ["dueDate"] },
  );

export const changeTaskStatusSchema = z.strictObject({
  status: taskStatus,
});

export const taskListQuerySchema = listQuerySchema.extend({
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  assignedUserId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  overdue: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  includeDeleted: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  sort: z.enum(["createdAt", "title"]).optional(),
});

export const taskIdParamSchema = z.object({ id: z.uuid() });

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
