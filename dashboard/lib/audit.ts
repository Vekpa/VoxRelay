import { prisma } from "@/lib/db";
import type { DashboardSession } from "@/lib/auth";
import type { Prisma } from "@prisma/client";

export async function writeAuditLog({
  session,
  action,
  entityType,
  entityId,
  entityLabel,
  details
}: {
  session: DashboardSession | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  entityLabel?: string | null;
  details?: Prisma.InputJsonValue;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: session?.userId || null,
        actorName: session?.username || null,
        actorRole: session?.role || null,
        action,
        entityType,
        entityId: entityId || null,
        entityLabel: entityLabel || null,
        details: details || undefined
      }
    });
  } catch (error) {
    console.warn("Audit log write failed", error);
  }
}
