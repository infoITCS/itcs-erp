import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { TasksController } from "./controller";
import { TasksRepository } from "./repository";
import { createTasksRouter } from "./routes";
import { TasksService } from "./service";

export function createTasksModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new TasksRepository(deps.db);
  const service = new TasksService(repository, audit);
  const controller = new TasksController(service);

  return {
    name: "tasks",
    basePath: "/tasks",
    router: createTasksRouter(controller),
  };
}
