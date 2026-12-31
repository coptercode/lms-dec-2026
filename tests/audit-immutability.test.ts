import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../src/shared/db/prisma.js';

const testDbUrl = process.env['DATABASE_URL'];
if (!testDbUrl) {
  throw new Error('DATABASE_URL must be configured by tests/setup.ts');
}

const prisma = createPrismaClient(testDbUrl);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('AuditEvent immutability trigger', () => {
  it('allows inserting platform-level (null schoolId) audit event and rejects UPDATE, DELETE and TRUNCATE', async () => {
    const event = await prisma.auditEvent.create({
      data: {
        schoolId: null,
        action: 'PLATFORM_CONFIG_TEST',
        entityType: 'System',
        entityId: 'phase-1-test',
        reason: 'Verify append-only trigger',
      },
    });

    expect(event.id).toBeTruthy();
    expect(event.schoolId).toBeNull();

    await expect(
      prisma.auditEvent.update({
        where: { id: event.id },
        data: { reason: 'tampered' },
      }),
    ).rejects.toThrow(/append-only|AuditEvent/i);

    await expect(
      prisma.auditEvent.delete({
        where: { id: event.id },
      }),
    ).rejects.toThrow(/append-only|AuditEvent/i);

    await expect(prisma.$executeRawUnsafe('TRUNCATE TABLE "AuditEvent"')).rejects.toThrow(
      /append-only|AuditEvent/i,
    );
  });
});
