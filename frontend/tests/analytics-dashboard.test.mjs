import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { catalog as c } from '../scripts/catalog-report.mjs';

test('performance analytics endpoint exposes all expected optional query filters in generated catalog', () => {
  const op = c.operations.find((o) => o.method === 'GET' && o.path === '/api/v1/analytics/performance');
  assert.ok(op, 'GET /api/v1/analytics/performance missing from catalog');
  assert.equal(c.groupOf(op), 'analytics');
  assert.equal(c.disposition(op), 'workspace');
  const qFields = op.query?.fields ?? {};
  for (const key of ['schoolId', 'syllabusVersionId', 'subjectId', 'sectionId', 'studentUserId']) {
    assert.ok(qFields[key], `missing query param ${key}`);
    assert.equal(qFields[key].optional, true, `${key} should be optional`);
  }
});

test('AnalyticsDashboard is wired into Workspace for staff analytics/dashboards without dummy data', () => {
  const workspace = fs.readFileSync(new URL('../src/modules/Workspace.tsx', import.meta.url), 'utf8');
  assert.match(workspace, /import \{ AnalyticsDashboard \} from "\.\/AnalyticsDashboard"/);
  assert.match(workspace, /module === "analytics" \|\| module === "dashboards"/);

  const dashboard = fs.readFileSync(new URL('../src/modules/AnalyticsDashboard.tsx', import.meta.url), 'utf8');
  assert.match(dashboard, /\/analytics\/performance/);
  assert.match(dashboard, /Prediction Unavailable/);
  assert.match(dashboard, /Draft Advisory/);
  assert.match(dashboard, /never counted as mastery/i);
  assert.doesNotMatch(dashboard, /mockData|dummyData|sampleData|fakeScore/i);
});
