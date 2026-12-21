import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { CreditMemosController } from "./controller";
import { CreditMemosRepository } from "./repository";
import { createCreditMemosRouter } from "./routes";
import { CreditMemosService } from "./service";

export function createCreditMemosModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new CreditMemosRepository(deps.db);
  const service = new CreditMemosService(repository, audit);
  const controller = new CreditMemosController(service);

  return {
    name: "credit-memos",
    basePath: "/credit-memos",
    router: createCreditMemosRouter(controller),
  };
}
