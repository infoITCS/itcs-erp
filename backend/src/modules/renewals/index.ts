import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { InvoicesRepository } from "../invoices/repository";
import { InvoicesService } from "../invoices/service";
import { RenewalsController } from "./controller";
import { RenewalsRepository } from "./repository";
import { createRenewalsRouter } from "./routes";
import { RenewalsService } from "./service";

export function createRenewalsModule(deps: ModuleDependencies): AppModule {
  const audit = new AuditLogsService(new AuditLogsRepository(deps.db));
  const repository = new RenewalsRepository(deps.db);
  const invoices = new InvoicesService(new InvoicesRepository(deps.db), audit);
  const service = new RenewalsService(repository, audit, invoices);
  const controller = new RenewalsController(service);

  return {
    name: "renewals",
    basePath: "/renewals",
    router: createRenewalsRouter(controller, deps.db),
  };
}
