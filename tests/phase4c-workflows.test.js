const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { computeAvailabilityStatus } = require('../src/modules/content-assignments/contentAssignments.service');
const { computeProgressState } = require('../src/modules/content-progress/contentProgress.service');
const { createContentAssignmentSchema } = require('../src/modules/content-assignments/contentAssignments.schema');
const { upsertContentProgressSchema } = require('../src/modules/content-progress/contentProgress.schema');
const { createReminderSchema } = require('../src/modules/reminders/reminders.schema');
const { createLeaveRequestSchema } = require('../src/modules/leave-requests/leaveRequests.schema');
const { createAssignmentSchema, createMilestoneSchema } = require('../src/modules/assignments/assignments.schema');

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('Phase 4C Unit: Content Availability, Progress Calculation & Zod Schemas', () => {
  it('computes content availability statuses accurately', () => {
    const now = new Date('2026-12-31T10:00:00.000Z');
    assert.equal(computeAvailabilityStatus({}, now), 'active');
    assert.equal(
      computeAvailabilityStatus({ availableFrom: new Date('2026-12-31T11:00:00.000Z') }, now),
      'scheduled'
    );
    assert.equal(
      computeAvailabilityStatus({ availableUntil: new Date('2026-12-31T09:00:00.000Z') }, now),
      'expired'
    );
    assert.equal(
      computeAvailabilityStatus(
        {
          availableFrom: new Date('2026-12-31T08:00:00.000Z'),
          availableUntil: new Date('2026-12-31T12:00:00.000Z'),
        },
        now
      ),
      'active'
    );
  });

  it('computes content progress states without regressing completed status', () => {
    const start = computeProgressState({
      watchedSeconds: 0,
      durationSeconds: 100,
      lastPositionSeconds: 0,
      markCompleted: false,
    });
    assert.equal(start.status, 'not_started');
    assert.equal(start.completionPercentage, 0);

    const mid = computeProgressState({
      watchedSeconds: 45,
      durationSeconds: 100,
      lastPositionSeconds: 45,
      markCompleted: false,
    });
    assert.equal(mid.status, 'in_progress');
    assert.equal(mid.completionPercentage, 45);
    assert.equal(mid.completedAt, null);

    const done = computeProgressState({
      watchedSeconds: 95,
      durationSeconds: 100,
      lastPositionSeconds: 95,
      markCompleted: false,
    });
    assert.equal(done.status, 'completed');
    assert.ok(done.completedAt instanceof Date);

    const sticky = computeProgressState({
      watchedSeconds: 50,
      durationSeconds: 100,
      lastPositionSeconds: 20,
      markCompleted: false,
      existingPercentage: 98,
      existingStatus: 'completed',
      existingCompletedAt: done.completedAt,
    });
    assert.equal(sticky.status, 'completed');
    assert.equal(sticky.completionPercentage, 98);
    assert.equal(sticky.completedAt, done.completedAt);
  });

  it('enforces strict XOR validation on content assignment and progress schemas', () => {
    assert.equal(
      createContentAssignmentSchema.safeParse({
        contentKind: 'study_material',
        studyMaterialId: UUID_1,
        targetType: 'section',
        sectionId: UUID_2,
      }).success,
      true
    );
    assert.equal(
      createContentAssignmentSchema.safeParse({
        contentKind: 'study_material',
        studyMaterialId: UUID_1,
        aiVideoId: UUID_2,
        targetType: 'section',
        sectionId: UUID_2,
      }).success,
      false
    );
    assert.equal(
      createContentAssignmentSchema.safeParse({
        contentKind: 'ai_video',
        aiVideoId: UUID_1,
        targetType: 'student',
        sectionId: UUID_2,
      }).success,
      false
    );
    assert.equal(
      createContentAssignmentSchema.safeParse({
        contentKind: 'ai_video',
        aiVideoId: UUID_1,
        targetType: 'student',
        studentId: UUID_2,
        availableFrom: '2026-12-31T12:00:00Z',
        availableUntil: '2026-12-31T10:00:00Z',
      }).success,
      false
    );

    assert.equal(
      upsertContentProgressSchema.safeParse({
        contentKind: 'ai_video',
        aiVideoId: UUID_1,
        watchedSeconds: 60,
        durationSeconds: 120,
      }).success,
      true
    );
    assert.equal(
      upsertContentProgressSchema.safeParse({
        contentKind: 'ai_video',
        studyMaterialId: UUID_1,
      }).success,
      false
    );
  });

  it('validates reminders, leave requests, milestones, and maxResubmissions=0', () => {
    assert.equal(
      createReminderSchema.safeParse({
        title: 'Revise chapter',
        remindAt: '2027-01-05T10:00:00Z',
        entityType: 'assignment',
      }).success,
      false
    );
    assert.equal(
      createReminderSchema.safeParse({
        title: 'Custom note',
        remindAt: '2027-01-05T10:00:00Z',
        entityType: 'custom',
        entityId: UUID_1,
      }).success,
      false
    );
    assert.equal(
      createLeaveRequestSchema.safeParse({
        startDate: '2027-01-10',
        endDate: '2027-01-08',
        reason: 'Medical leave',
      }).success,
      false
    );
    assert.equal(
      createAssignmentSchema.safeParse({
        subjectId: UUID_1,
        sectionId: UUID_2,
        title: 'Zero Resubmissions Test',
        description: 'Testing maxResubmissions = 0',
        dueDate: '2027-02-01T10:00:00Z',
        maxMarks: 20,
        maxResubmissions: 0,
      }).success,
      true
    );
    assert.equal(
      createMilestoneSchema.safeParse({
        title: 'Research Summary',
        orderIndex: 0,
        dueDate: '2027-01-20T10:00:00Z',
        maxMarks: 10,
      }).success,
      true
    );
  });
});
