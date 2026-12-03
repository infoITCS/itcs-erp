import type { Prisma, PrismaClient } from "@prisma/client";
import { BaseRepository } from "../../common/database/base-repository";

const templateSelect = {
  documentTemplate: true,
} as const;

export class DocumentTemplateRepository extends BaseRepository {
  constructor(db: PrismaClient) {
    super(db);
  }

  async findForOrganization(organizationId: string) {
    return this.db.organization.findFirst({
      where: { id: organizationId, status: "ACTIVE" },
      select: templateSelect,
    });
  }

  async save(organizationId: string, template: Prisma.InputJsonValue) {
    return this.db.organization.update({
      where: { id: organizationId },
      data: { documentTemplate: template },
      select: templateSelect,
    });
  }
}
