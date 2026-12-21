import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { SalesReceiptsController } from "./controller";
import { SalesReceiptsRepository } from "./repository";
import { createSalesReceiptsRouter } from "./routes";
import { SalesReceiptsService } from "./service";

export function createSalesReceiptsModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new SalesReceiptsRepository(deps.db);
  const service = new SalesReceiptsService(repository, audit);
  const controller = new SalesReceiptsController(service);

  return {
    name: "sales-receipts",
    basePath: "/sales-receipts",
    router: createSalesReceiptsRouter(controller),
  };
}
