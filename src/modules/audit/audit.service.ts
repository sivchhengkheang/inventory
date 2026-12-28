import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export type AuditTx = Prisma.TransactionClient;

export async function recordAuditLog(
  tx: AuditTx,
  params: {
    entityType: string;
    entityId: string;
    action: string;
    summary: string;
    beforeData?: Prisma.InputJsonValue | null;
    afterData?: Prisma.InputJsonValue | null;
    reason?: string | null;
    performedById: string;
  }
) {
  return tx.auditLog.create({
    data: {
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      summary: params.summary,
      beforeData: params.beforeData ?? undefined,
      afterData: params.afterData ?? undefined,
      reason: params.reason ?? null,
      performedById: params.performedById,
    },
  });
}

export async function listAuditLogs(filters?: {
  entityType?: string;
  q?: string;
  limit?: number;
  dateFilter?: { gte?: Date; lte?: Date };
}) {
  const entityType = filters?.entityType?.trim();
  const q = filters?.q?.trim();

  return prisma.auditLog.findMany({
    where: {
      ...(entityType && entityType !== "ALL" ? { entityType } : {}),
      ...(filters?.dateFilter ? { createdAt: filters.dateFilter } : {}),
      ...(q
        ? {
            OR: [
              { summary: { contains: q, mode: "insensitive" } },
              { entityId: { contains: q, mode: "insensitive" } },
              { action: { contains: q, mode: "insensitive" } },
              { reason: { contains: q, mode: "insensitive" } },
              { performedBy: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: {
      performedBy: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
    take: filters?.limit ?? 200,
  });
}
