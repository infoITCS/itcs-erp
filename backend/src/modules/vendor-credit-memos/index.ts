import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { VendorCreditMemosController } from "./controller";
import { VendorCreditMemosRepository } from "./repository";
import { createVendorCreditMemosRouter } from "./routes";
import { VendorCreditMemosService } from "./service";

export function createVendorCreditMemosModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new VendorCreditMemosRepository(deps.db);
  const service = new VendorCreditMemosService(repository, audit);
  const controller = new VendorCreditMemosController(service);

  return {
    name: "vendor-credit-memos",
    basePath: "/vendor-credit-memos",
    router: createVendorCreditMemosRouter(controller),
  };
}
