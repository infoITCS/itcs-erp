import { BaseService } from "../../common/http/base-service";
import type { NotificationsRepository } from "./repository";

export class NotificationsService extends BaseService<NotificationsRepository> {
  list(organizationId: string, userId?: string) {
    return this.repository.listForOrganization(organizationId, userId);
  }
}
