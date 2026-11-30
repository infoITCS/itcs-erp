import { IdempotencyService } from "../../common/idempotency";
import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { ExpensesRepository } from "./repository";
import { createExpenseRoutes } from "./routes";
import { ExpensesService } from "./service";

export * from "./types";
export * from "./validation";
export * from "./repository";
export * from "./service";
export * from "./controller";
export * from "./routes";

export function createExpensesModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new ExpensesRepository(deps.db);
  const service = new ExpensesService(repository, audit);

  return {
    name: "expenses",
    basePath: "/expenses",
    router: createExpenseRoutes(service, new IdempotencyService(deps.db)),
  };
}
