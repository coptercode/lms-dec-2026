import { afterAll, describe, expect, it } from 'vitest';
import {
  BoardCode,
  CheckpointStatus,
  GemKeyId,
  ProgressionState,
  RoleCode,
} from '../src/generated/prisma/client.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';

const testDbUrl = process.env['DATABASE_URL'];
if (!testDbUrl) {
  throw new Error('DATABASE_URL must be configured by tests/setup.ts');
}

const prisma = createPrismaClient(testDbUrl);

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PostgreSQL & Prisma database integrity (lms_test)', () => {
  it('connects to PostgreSQL and executes SELECT 1', async () => {
    await expect(checkDatabaseReady(prisma)).resolves.toBeUndefined();
  });

  it('has all 8 roles, 4 boards and strict ICSE (9-10) / ISC (11-12) separation seeded', async () => {
    const roles = await prisma.role.findMany({ orderBy: { code: 'asc' } });
    expect(roles.map((r) => r.code).sort()).toEqual(Object.values(RoleCode).sort());

    const boards = await prisma.board.findMany({
      include: { boardClasses: { include: { class: true } } },
    });
    expect(boards.map((b) => b.code).sort()).toEqual(Object.values(BoardCode).sort());

    const byBoard = new Map(
      boards.map((b) => [b.code, b.boardClasses.map((bc) => bc.class.level).sort((a, b) => a - b)]),
    );
    expect(byBoard.get(BoardCode.TN_STATE)).toEqual([9, 10, 11, 12]);
    expect(byBoard.get(BoardCode.CBSE)).toEqual([9, 10, 11, 12]);
    expect(byBoard.get(BoardCode.ICSE)).toEqual([9, 10]);
    expect(byBoard.get(BoardCode.ISC)).toEqual([11, 12]);
  });

  it('enforces exact Decimal progression evaluations (70.00% stays LOCKED; 86.00% unlocks)', async () => {
    const evals = await prisma.progressionEvaluation.findMany({
      orderBy: { evaluatedAt: 'asc' },
    });
    expect(evals.length).toBeGreaterThanOrEqual(2);

    const exact70 = evals.find((e) => Number(e.earnedMarks) === 70 && Number(e.maxMarks) === 100);
    expect(exact70).toBeDefined();
    expect(exact70?.passedStrictRule).toBe(false);
    expect(exact70?.resultState).toBe(ProgressionState.LOCKED);
    expect(exact70?.comparisonOperator).toBe('GT');

    const pass86 = evals.find((e) => Number(e.earnedMarks) === 86 && Number(e.maxMarks) === 100);
    expect(pass86).toBeDefined();
    expect(pass86?.passedStrictRule).toBe(true);
    expect(pass86?.resultState).toBe(ProgressionState.UNLOCKED);
  });

  it('preserves original score (68%) when an approved faculty override unlocks the next chapter', async () => {
    const override = await prisma.facultyOverride.findFirst({
      where: { status: 'APPROVED' },
      include: { approvals: true, chapterUnlocks: true },
    });
    expect(override).toBeDefined();
    expect(Number(override?.originalScorePct)).toBe(68);
    expect(override?.approvals.length).toBeGreaterThanOrEqual(1);
    expect(override?.chapterUnlocks.length).toBeGreaterThanOrEqual(1);
    expect(override?.chapterUnlocks[0]?.unlockSource).toBe('FACULTY_OVERRIDE');
  });

  it('keeps video completion strictly separate from academic mastery in TopicProgress', async () => {
    const progress = await prisma.topicProgress.findFirst({
      where: { videoProgressPct: 92 },
    });
    expect(progress).toBeDefined();
    expect(Number(progress?.videoProgressPct)).toBe(92);
    expect(Number(progress?.masteryPct)).toBe(70);
    expect(progress?.assessmentPassed).toBe(false);
  });

  it('enforces unique constraint preventing duplicate school codes', async () => {
    await expect(
      prisma.school.create({
        data: { code: 'CVMHS', name: 'Duplicate School Test' },
      }),
    ).rejects.toThrow();
  });

  it('enforces foreign key constraint preventing orphan Campus records', async () => {
    await expect(
      prisma.campus.create({
        data: {
          schoolId: '00000000-0000-0000-0000-000000000000',
          code: 'ORPHAN',
          name: 'Orphan Campus',
        },
      }),
    ).rejects.toThrow();
  });

  it('enforces unique constraints preventing duplicate Treasure Hunt keys and chest rewards', async () => {
    const student = await prisma.user.findUnique({
      where: { email: 'kavya.student@lms.example.test' },
    });
    const chemU1 = await prisma.treasureCheckpoint.findUnique({
      where: { checkpointCode: 'chem-u1' },
    });
    const rubyKey = await prisma.treasureKey.findUnique({ where: { gemId: GemKeyId.RUBY } });
    const chemMap = await prisma.treasureMap.findUnique({ where: { mapKey: 'chemistry-global' } });
    const chemReward = chemMap
      ? await prisma.treasureChestReward.findUnique({ where: { mapId: chemMap.id } })
      : null;

    expect(student).toBeDefined();
    expect(chemU1).toBeDefined();
    expect(rubyKey).toBeDefined();
    expect(chemReward).toBeDefined();

    // Duplicate key award for same (student, checkpoint) must fail
    await expect(
      prisma.treasureKeyInventory.create({
        data: {
          schoolId: student!.schoolId!,
          studentUserId: student!.id,
          checkpointId: chemU1!.id,
          treasureKeyId: rubyKey!.id,
        },
      }),
    ).rejects.toThrow();

    // First reward history insert succeeds, duplicate fails (cleaned up after)
    const created = await prisma.treasureRewardHistory.create({
      data: {
        schoolId: student!.schoolId!,
        studentUserId: student!.id,
        rewardId: chemReward!.id,
        mapId: chemMap!.id,
      },
    });
    try {
      await expect(
        prisma.treasureRewardHistory.create({
          data: {
            schoolId: student!.schoolId!,
            studentUserId: student!.id,
            rewardId: chemReward!.id,
            mapId: chemMap!.id,
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.treasureRewardHistory.delete({ where: { id: created.id } });
    }
  });

  it('persists CRUD operations for student Treasure Hunt checkpoint progress cleanly', async () => {
    const student = await prisma.user.findUnique({
      where: { email: 'arjun.student@lms.example.test' },
    });
    const chemU1 = await prisma.treasureCheckpoint.findUnique({
      where: { checkpointCode: 'chem-u1' },
    });
    expect(student).toBeDefined();
    expect(chemU1).toBeDefined();

    const created = await prisma.treasureCheckpointProgress.create({
      data: {
        schoolId: student!.schoolId!,
        studentUserId: student!.id,
        checkpointId: chemU1!.id,
        status: CheckpointStatus.IN_PROGRESS,
        learningCompleted: true,
        inProgressState: { index: 1, answers: { 'chem-u1-q1': 1 } },
      },
    });
    try {
      const updated = await prisma.treasureCheckpointProgress.update({
        where: { id: created.id },
        data: { status: CheckpointStatus.FAILED, lastScorePct: 50, attemptCount: 1 },
      });
      expect(updated.status).toBe(CheckpointStatus.FAILED);
      expect(Number(updated.lastScorePct)).toBe(50);

      const reloaded = await prisma.treasureCheckpointProgress.findUnique({
        where: { id: created.id },
      });
      expect(reloaded?.attemptCount).toBe(1);
    } finally {
      await prisma.treasureCheckpointProgress.delete({ where: { id: created.id } });
    }
  });

  it('supports school-level tenant isolation queries across multiple schools', async () => {
    const cvmhs = await prisma.school.findUnique({ where: { code: 'CVMHS' } });
    const csti = await prisma.school.findUnique({ where: { code: 'CSTI' } });
    expect(cvmhs).toBeDefined();
    expect(csti).toBeDefined();

    const cvmhsStudents = await prisma.studentProfile.findMany({ where: { schoolId: cvmhs!.id } });
    const cstiStudents = await prisma.studentProfile.findMany({ where: { schoolId: csti!.id } });
    expect(cvmhsStudents.length).toBeGreaterThanOrEqual(2);
    expect(cstiStudents.length).toBeGreaterThanOrEqual(1);
    expect(cvmhsStudents.every((s) => s.schoolId === cvmhs!.id)).toBe(true);
    expect(cstiStudents.every((s) => s.schoolId === csti!.id)).toBe(true);
  });

  it('keeps AI-generated assets under human review gate (not auto-published)', async () => {
    const genAssets = await prisma.generatedAsset.findMany({ include: { reviewDecisions: true } });
    expect(genAssets.length).toBeGreaterThanOrEqual(1);
    expect(genAssets[0]?.status).toBe('REVIEW_REQUIRED');
    expect(genAssets[0]?.reviewDecisions.length).toBeGreaterThanOrEqual(1);
  });
});
