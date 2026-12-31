import 'dotenv/config';
import { RoleCode, UserStatus } from '../src/generated/prisma/client.js';
import { writeAuditEvent } from '../src/shared/audit/audit.service.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { createPrismaClient } from '../src/shared/db/prisma.js';

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  const email = process.env['SUPER_ADMIN_EMAIL']?.trim().toLowerCase();
  const password = process.env['SUPER_ADMIN_PASSWORD'];
  const fullName = process.env['SUPER_ADMIN_NAME']?.trim() || 'Platform Super Admin';

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required.');
  }
  if (!email) {
    throw new Error('SUPER_ADMIN_EMAIL is required.');
  }
  if (!password || password.length < 12) {
    throw new Error('SUPER_ADMIN_PASSWORD is required and must be at least 12 characters.');
  }

  const prisma = createPrismaClient(databaseUrl);

  try {
    const role = await prisma.role.findUnique({ where: { code: RoleCode.SUPER_ADMIN } });
    if (!role) {
      throw new Error('SUPER_ADMIN role not found. Run npm run db:seed first.');
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new Error(`A user with email ${email} already exists.`);
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          fullName,
          passwordHash,
          schoolId: null,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: now,
        },
      });

      await tx.userRole.create({
        data: {
          userId: created.id,
          roleId: role.id,
          schoolId: null,
          reason: 'Bootstrap SUPER_ADMIN via local script',
        },
      });

      await writeAuditEvent(tx, {
        schoolId: null,
        actorId: created.id,
        actorRole: RoleCode.SUPER_ADMIN,
        action: 'SUPER_ADMIN_BOOTSTRAPPED',
        entityType: 'User',
        entityId: created.id,
        reason: 'Created via scripts/create-super-admin.ts',
      });

      return created;
    });

    console.log(`SUPER_ADMIN created: id=${user.id}, email=${user.email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error('Failed to create SUPER_ADMIN:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
