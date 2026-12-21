import type { PrismaClient } from "@prisma/client";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { UnauthorizedError } from "../../common/errors/app-error";
import { allocateDocumentNumberIn } from "../../common/numbering/allocate";
import { sendSuccess } from "../../common/utils/api-response";
import { asyncHandler } from "../../common/utils/async-handler";
import { validate } from "../../common/validation/validate";
import { requireAnyPermission } from "../../middleware/authorize";

const runAlertsSchema = z.strictObject({
  withinDays: z.number().int().min(1).max(365).default(30),
});

export function attachRenewalAlertRoutes(router: Router, db: PrismaClient): void {
  router.post(
    "/run-alerts",
    requireAnyPermission("renewals:update", "renewals:manage"),
    validate({ body: runAlertsSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const organizationId = req.auth?.organizationId;
      const actorId = req.auth?.userId;
      if (!organizationId || !actorId) throw new UnauthorizedError();

      const body = (req.validated?.body ?? { withinDays: 30 }) as z.infer<typeof runAlertsSchema>;
      const now = new Date();
      const todayDate = new Date(now.toISOString().slice(0, 10));
      const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + body.withinDays));

      const dueRenewals = await db.renewal.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: "ACTIVE",
          expiryDate: { lte: cutoff },
        },
        orderBy: { expiryDate: "asc" },
      });

      const customerIds = Array.from(new Set(dueRenewals.map((r) => r.customerId)));
      const ownerIds = Array.from(new Set(dueRenewals.map((r) => r.ownerUserId)));
      const [customers, owners] = await Promise.all([
        customerIds.length
          ? db.customer.findMany({
              where: { id: { in: customerIds } },
              select: { id: true, displayName: true },
            })
          : [],
        ownerIds.length
          ? db.user.findMany({
              where: { id: { in: ownerIds } },
              select: { id: true, firstName: true, lastName: true, email: true },
            })
          : [],
      ]);
      const customerMap = new Map(customers.map((c) => [c.id, c.displayName]));
      const ownerMap = new Map(owners.map((u) => [u.id, u]));

      const createdTasks: Array<{ renewalNumber: string; taskNumber: string; assignedTo: string; email: string }> = [];
      let statusUpdated = 0;

      await db.$transaction(async (tx) => {
        for (const renewal of dueRenewals) {
          const isExpired = renewal.expiryDate < todayDate;
          if (isExpired && renewal.status !== "EXPIRED") {
            await tx.renewal.update({
              where: { id: renewal.id },
              data: { status: "EXPIRED", updatedById: actorId },
            });
            statusUpdated++;
          }

          const existingTask = await tx.task.findFirst({
            where: {
              organizationId,
              deletedAt: null,
              status: { in: ["TODO", "IN_PROGRESS"] },
              title: { contains: renewal.renewalNumber },
            },
            select: { id: true },
          });

          if (!existingTask) {
            const taskNumber = await allocateDocumentNumberIn(tx, organizationId, "TASK");
            const expiryStr = renewal.expiryDate.toISOString().slice(0, 10);
            const customerName = customerMap.get(renewal.customerId) ?? "Customer";
            const owner = ownerMap.get(renewal.ownerUserId);
            await tx.task.create({
              data: {
                organizationId,
                taskNumber,
                title: `Renewal Alert [${renewal.renewalNumber}]: ${renewal.title}`,
                description: `Type: ${renewal.type} | Customer: ${customerName} | Expiry: ${expiryStr} | Amount: ${renewal.currencyCode} ${renewal.totalValue.toString()}. Contact customer and convert renewal to invoice before expiry.`,
                status: "TODO",
                priority: isExpired ? "CRITICAL" : "HIGH",
                assignedUserId: renewal.ownerUserId,
                customerId: renewal.customerId,
                startDate: todayDate,
                dueDate: renewal.expiryDate,
                createdById: actorId,
                updatedById: actorId,
              },
            });
            createdTasks.push({
              renewalNumber: renewal.renewalNumber,
              taskNumber,
              assignedTo: owner ? `${owner.firstName} ${owner.lastName}` : "Owner",
              email: owner?.email ?? "",
            });
          }
        }
      });

      sendSuccess(res, {
        message: `Processed ${dueRenewals.length} upcoming/overdue renewals: ${createdTasks.length} tasks created, ${statusUpdated} marked expired.`,
        data: {
          checkedCount: dueRenewals.length,
          tasksCreated: createdTasks.length,
          statusUpdated,
          alerts: dueRenewals.map((r) => {
            const owner = ownerMap.get(r.ownerUserId);
            return {
              id: r.id,
              renewalNumber: r.renewalNumber,
              title: r.title,
              renewalType: r.type,
              expiryDate: r.expiryDate.toISOString().slice(0, 10),
              customerName: customerMap.get(r.customerId) ?? "Customer",
              ownerName: owner ? `${owner.firstName} ${owner.lastName}` : "Owner",
              ownerEmail: owner?.email ?? "",
              amount: r.totalValue.toString(),
              currencyCode: r.currencyCode,
            };
          }),
          createdTasks,
        },
      });
    }),
  );
}
