import { IdempotencyService } from "../../common/idempotency";
import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { AccountingController } from "./controller";
import { AccountingRepository } from "./repository";
import { createAccountingRoutes } from "./routes";
import { AccountingService } from "./service";

export * from "./types";
export * from "./validation";
export * from "./repository";
export * from "./service";
export * from "./controller";
export * from "./routes";

export function createAccountingModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new AccountingRepository(deps.db);
  const service = new AccountingService(repository, audit);

  return {
    name: "accounting",
    basePath: "/accounting",
    router: createAccountingRoutes(service, new IdempotencyService(deps.db), deps.db),
  };
}

export { AccountingController };
