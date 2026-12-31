import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

export type AuditClient = PrismaClient | Prisma.TransactionClient;

export interface AuditEventInput {
  schoolId: string | null;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  reason?: string | null;
  metadata?: Prisma.InputJsonValue;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditEvent(client: AuditClient, input: AuditEventInput): Promise<void> {
  await client.auditEvent.create({
    data: {
      schoolId: input.schoolId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      reason: input.reason ?? null,
      metadata: input.metadata,
      requestId: input.requestId ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}
