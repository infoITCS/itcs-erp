import type { AppModule, ModuleDependencies } from "../module";
import { AuditLogsRepository } from "../audit-logs/repository";
import { AuditLogsService } from "../audit-logs/service";
import { DocumentTemplateController } from "./controller";
import { DocumentTemplateRepository } from "./repository";
import { createDocumentTemplateRouter } from "./routes";
import { DocumentTemplateService } from "./service";

export function createDocumentTemplateModule(deps: ModuleDependencies): AppModule {
  const service = new DocumentTemplateService(
    new DocumentTemplateRepository(deps.db),
    new AuditLogsService(new AuditLogsRepository(deps.db)),
  );
  const controller = new DocumentTemplateController(service);
  return {
    name: "document-template",
    basePath: "/document-template",
    router: createDocumentTemplateRouter(controller),
  };
}
