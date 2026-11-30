import { IdempotencyService } from "../../common/idempotency";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import type { AppModule, ModuleDependencies } from "../module";
import { VendorQuoteRepository } from "./repository";
import { createVendorQuoteRoutes } from "./routes";
import { VendorQuoteService } from "./service";

export * from "./types";
export * from "./validation";
export * from "./repository";
export * from "./service";
export * from "./controller";
export * from "./routes";

export function createVendorQuoteModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new VendorQuoteRepository(deps.db);
  const service = new VendorQuoteService(repository, audit);

  return {
    name: "vendor-quotes",
    basePath: "/vendor-quotes",
    router: createVendorQuoteRoutes(service, new IdempotencyService(deps.db)),
  };
}
