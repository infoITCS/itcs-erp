import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { PricingController } from "./controller";
import { PricingRepository } from "./repository";
import { createPricingRouter } from "./routes";
import { PricingService } from "./service";

export function createPricingModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new PricingRepository(deps.db);
  const service = new PricingService(repository, audit);
  const controller = new PricingController(service);

  return {
    name: "pricing",
    basePath: "/pricing",
    router: createPricingRouter(controller),
  };
}
