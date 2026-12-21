import { BaseService } from "../../common/http/base-service";
import type { ReportsRepository } from "./repository";

export class ReportsService extends BaseService<ReportsRepository> {
  salesSummary(organizationId: string) {
    return this.repository.salesSummary(organizationId);
  }

  financeSummary(organizationId: string) {
    return this.repository.financeSummary(organizationId);
  }

  inventorySummary(organizationId: string) {
    return this.repository.inventorySummary(organizationId);
  }
}
