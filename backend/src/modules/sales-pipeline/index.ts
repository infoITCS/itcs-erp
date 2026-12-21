import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { SalesPipelineController } from "./controller";
import { SalesPipelineRepository } from "./repository";
import { createSalesPipelineRouter } from "./routes";
import { SalesPipelineService } from "./service";

export function createSalesPipelineModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new SalesPipelineRepository(deps.db);
  const service = new SalesPipelineService(repository, audit);
  const controller = new SalesPipelineController(service);

  return {
    name: "sales-pipeline",
    basePath: "/sales-pipeline",
    router: createSalesPipelineRouter(controller),
  };
}
