import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog as c} from '../scripts/catalog-report.mjs';
const find=(method,path)=>c.operations.find(o=>o.method===method&&o.path==='/api/v1'+path);
test('every backend manifest entry plus four mounted assistant routes is uniquely tracked',()=>{
  assert.equal(c.operations.length,354);
  assert.equal(new Set(c.operations.map(o=>o.method+' '+o.path)).size,354);
  assert.equal(c.operations.filter(o=>c.disposition(o)==='workspace').length,308);
  for(const op of c.operations.filter(o=>c.disposition(o)==='workspace')){
    assert.ok(c.groups[c.groupOf(op)],op.path);
    assert.ok(c.allowedRoles(op).length,op.path);
  }
});
test('privileged mutations are never offered to students, parents, or support',()=>{
  for(const role of ['STUDENT','PARENT','SUPPORT']){
    const a=c.available([role]);
    for(const [m,p] of [['POST','/platform/schools'],['POST','/platform/imports/users/preview'],['POST','/assessment/questions'],['POST','/assessment/progression/overrides'],['POST','/users/invite'],['POST','/curriculum/syllabi'],['POST','/examinations/sessions/:sessionId/grade'],['POST','/assignments/submissions/:subId/grade']]){
      assert.ok(!a.includes(find(m,p)),role+' '+p);
    }
  }
  assert.ok(c.available(['SUPPORT']).includes(find('GET','/support/tickets/:id/linked-records')));
  assert.ok(!c.available(['STUDENT']).includes(find('GET','/support/tickets/:id/linked-records')));
});
test('all eight role portals expose account security and appropriate workflows',()=>{
  for(const r of ['STUDENT','PARENT','TEACHER','COORDINATOR','SCHOOL_ADMIN','CONTENT_REVIEWER','SUPER_ADMIN','SUPPORT'])assert.ok(c.moduleKeys([r]).includes('auth'),r);
  for(const [r,m,p] of [['STUDENT','POST','/examinations/exams/:id/start'],['PARENT','GET','/guardian-links/learners'],['TEACHER','POST','/subjects'],['COORDINATOR','POST','/assessment/progression/overrides/:overrideId/decision'],['SCHOOL_ADMIN','POST','/curriculum/enrolments'],['CONTENT_REVIEWER','POST','/curriculum/syllabi/:versionId/approve'],['SUPER_ADMIN','GET','/platform/audit-events'],['SUPPORT','GET','/support/tickets']])assert.ok(c.available([r]).includes(find(m,p)),r+' '+p);
  for(const r of ['TEACHER','COORDINATOR','SCHOOL_ADMIN','SUPER_ADMIN'])assert.ok(c.available([r]).includes(find('GET','/analytics/performance')),r+' performance analytics');
  for(const r of ['STUDENT','PARENT','SUPPORT','CONTENT_REVIEWER'])assert.ok(!c.available([r]).includes(find('GET','/analytics/performance')),r+' must not access performance analytics');
});
test('source request schemas include typed values for actual learner operations',()=>{
  const progress=find('PUT','/video-learning/lectures/:id/progress').body.fields;
  assert.equal(progress.watchedSeconds.type,'number');
  assert.equal(progress.lastPositionSeconds.type,'number');
  assert.equal(find('POST','/video-learning/lectures/:id/questions/:questionId/answer').body.fields.selectedIndex.integer,true);
  assert.equal(find('POST','/library/notes').body.fields.materialId.type,'uuid');
  assert.equal(find('PUT','/examinations/sessions/:sessionId/answers').body.fields.answers.source,'record');
  assert.equal(find('POST','/ai/tutor/ask').body.fields.topicKey.type,'uuid');
  assert.equal(find('POST','/assignments/:id/submissions').body.fields.textContent.type,'string');
  assert.equal(find('POST','/assessment/progression/overrides').stepUp,true);
});
test('file upload, signed transport and provider-only routes are separated',()=>{
  assert.equal(find('POST','/video-learning/lectures/:id/upload').raw,true);
  assert.equal(find('POST','/library/materials/:id/upload').raw,true);
  assert.equal(c.disposition(find('PUT','/assignments/submissions/uploads/:token')),'transport');
  assert.equal(c.isFile(find('GET','/course-completion/courses/:courseId/certificate')),true);
  assert.equal(c.disposition(find('POST','/live/classes')),'provider');
  assert.equal(c.disposition(find('POST','/billing/checkout')),'provider');
  assert.equal(c.disposition(find('POST','/ai/assistant/chat')),'deferred');
});
