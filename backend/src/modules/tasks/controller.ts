import type { Request, Response } from "express";
import { UnauthorizedError } from "../../common/errors/app-error";
import type { ListQuery } from "../../common/pagination/list-query";
import { asyncHandler } from "../../common/utils/async-handler";
import { sendSuccess } from "../../common/utils/api-response";
import type { RequestMeta } from "../auth/types";
import type { TasksService } from "./service";
import type { TaskStatusValue } from "./types";
import type { CreateTaskInput, TaskListQuery, UpdateTaskInput } from "./validation";

function meta(req: Request): RequestMeta {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

function organizationId(req: Request): string {
  if (!req.auth?.organizationId) {
    throw new UnauthorizedError();
  }
  return req.auth.organizationId;
}

function actorId(req: Request): string {
  if (!req.auth?.userId) {
    throw new UnauthorizedError();
  }
  return req.auth.userId;
}

export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  list = asyncHandler(async (req: Request, res: Response) => {
    const query = req.validated?.query as TaskListQuery;
    const page = await this.tasksService.list(organizationId(req), query, req.auth?.permissions ?? []);
    sendSuccess(res, { message: "Tasks", data: page });
  });

  formOptions = asyncHandler(async (req: Request, res: Response) => {
    const options = await this.tasksService.formOptions(organizationId(req));
    sendSuccess(res, { message: "Task form options", data: options });
  });

  create = asyncHandler(async (req: Request, res: Response) => {
    const body = req.validated?.body as CreateTaskInput;
    const task = await this.tasksService.create(organizationId(req), actorId(req), body, meta(req));
    sendSuccess(res, { message: "Task created", data: task }, 201);
  });

  get = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const task = await this.tasksService.get(organizationId(req), params.id);
    sendSuccess(res, { message: "Task", data: task });
  });

  update = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as UpdateTaskInput;
    const task = await this.tasksService.update(organizationId(req), actorId(req), params.id, body, meta(req));
    sendSuccess(res, { message: "Task updated", data: task });
  });

  changeStatus = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const body = req.validated?.body as { status: TaskStatusValue };
    const task = await this.tasksService.changeStatus(
      organizationId(req),
      actorId(req),
      params.id,
      body.status,
      meta(req),
    );
    sendSuccess(res, { message: "Task status updated", data: task });
  });

  remove = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const result = await this.tasksService.remove(organizationId(req), actorId(req), params.id, meta(req));
    sendSuccess(res, { message: "Task deleted", data: result });
  });

  listAudit = asyncHandler(async (req: Request, res: Response) => {
    const params = req.validated?.params as { id: string };
    const query = req.validated?.query as ListQuery;
    const page = await this.tasksService.listAudit(organizationId(req), params.id, query.limit, query.cursor);
    sendSuccess(res, { message: "Task audit log", data: page });
  });
}
