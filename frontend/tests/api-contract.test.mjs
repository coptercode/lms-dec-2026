// Source-derived contract fixtures, not a live PostgreSQL/back-end test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const storage = new Map();
globalThis.sessionStorage = { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) };
const { api, request, hasSession, ApiError, roleCodes } = await import('../src/api.ts');
const user = (role = 'STUDENT') => ({ id:'00000000-0000-4000-8000-000000000001', email:'sample@example.local', fullName:'Sample Learner', schoolId:'school', schoolName:'Sample School', roles:[{code:role}] });
let calls = [];
function fixture(routes) {
  calls = [];
  globalThis.fetch = async (url, options) => {
    const { pathname, search } = new URL(url, 'http://localhost:5173');
    assert.ok(pathname.startsWith('/api/v1/'), pathname);
    const route = options.method + ' ' + pathname.slice('/api/v1'.length);
    calls.push({route, search, headers:options.headers, body:options.body ? JSON.parse(options.body) : undefined});
    assert.ok(Object.hasOwn(routes, route), 'Unexpected API call: '+route);
    const value = typeof routes[route] === 'function' ? routes[route](calls.at(-1)) : routes[route];
    return new Response(JSON.stringify(value.body ?? value), { status:value.statusCode ?? 200, headers:{'Content-Type':'application/json'} });
  };
}
test('login passes credentials, uses Bearer token, normalizes role objects, and logout clears it', async () => {
  fixture({'POST /auth/login':{accessToken:'test-token',user:user()},'GET /users/me':user(),'POST /auth/logout':{loggedOut:true}});
  const result = await api.login({email:'sample@example.local',password:'fixture-password'});
  assert.equal(result.user.fullName,'Sample Learner');
  assert.equal(calls[0].headers.Authorization,undefined);
  assert.equal(calls[1].headers.Authorization,'Bearer test-token');
  assert.equal(storage.get('learnsphere.accessToken'),'test-token');
  assert.deepEqual(roleCodes(result.user),['STUDENT']);
  await api.logout();
  assert.equal(calls[2].headers.Authorization,'Bearer test-token');
  assert.equal(hasSession(),false);
  assert.equal(storage.size,0);
});
test('MFA challenge does not store a token until verified',async()=>{
  fixture({'POST /auth/login':{mfaRequired:true,challengeToken:'challenge',expiresAt:'later'},'POST /auth/mfa/verify':{accessToken:'test-token'},'GET /users/me':user()});
  const r=await api.login({email:'sample@example.local',password:'fixture-password'});
  assert.equal(r.mfaRequired,true);assert.equal(hasSession(),false);
  await api.verifyMfa(r.challengeToken,'123456');
  assert.deepEqual(calls[1].body,{challengeToken:'challenge',code:'123456'});
  assert.equal(hasSession(),true);
});
test('all five methods attach the token; backend 401 envelope clears session',async()=>{
  fixture(Object.fromEntries(['GET','POST','PUT','PATCH','DELETE'].map(method=>[method+' /contract',{ok:true}])));
  for(const method of ['GET','POST','PUT','PATCH','DELETE']) await request('/contract',method,method==='GET'?undefined:{value:1});
  assert.ok(calls.every(c=>c.headers.Authorization==='Bearer test-token'));
  fixture({'GET /users/me':{statusCode:401,body:{error:{code:'UNAUTHORIZED',message:'Session expired'}}}});
  await assert.rejects(api.me(),e=>e instanceof ApiError&&e.status===401&&e.message==='Session expired');
  assert.equal(hasSession(),false);
});
test('student dashboard, chapter progression and assessment attempt payloads match source contracts',async()=>{
  fixture({
    'POST /auth/login':{accessToken:'test-token'},'GET /users/me':user(),
    'GET /video-learning/dashboard':{stats:{totalLectures:2,avgCompletionPercent:50,streakDays:1},allLectures:[{title:'Algebra',subject:{name:'Math'},progress:{completionPercent:50,isCompleted:false},status:'PUBLISHED'}],upcomingLiveClasses:[]},
    'GET /assessment/student/summary':{items:[{assessmentId:'assessment',chapterId:'chapter',title:'Quiz',status:'NOT_STARTED',maxAttempts:3,attemptsUsed:0,latestPublishedScore:{percentage:'75.00'}}],total:1},
    'GET /curriculum/syllabi':{items:[{id:'syllabus',title:'Math',subject:{name:'Math'}}],total:1},
    'GET /assessment/progression/chapters':c=>{assert.match(c.search,/syllabusVersionId=syllabus/);return {thresholdPercent:'70',chapters:[{chapterId:'chapter',title:'Algebra',state:'UNLOCKED',scorePercent:null}]};},
    'GET /learning/lessons':{items:[{title:'Published lesson',topicKey:'topic',status:'PUBLISHED'}],total:1},
    'GET /assignments':{items:[{title:'Worksheet',status:'PUBLISHED',dueAt:'tomorrow'}]},
    ['GET /attendance/students/'+user().id]:{items:[{status:'PRESENT',session:{sessionDate:'today'}}]},
    'GET /curriculum/syllabi/syllabus':{syllabus:{id:'syllabus',title:'Math',units:[{chapters:[{id:'chapter',topics:[{topicKey:'topic',title:'Topic'}]}]}]}},
    'GET /assessment/assessments/assessment':{assessment:{title:'Quiz',thresholdPercent:'70'},items:[{id:'item',prompt:'Question',questionType:'MCQ_SINGLE',options:['A','B'],marks:'1'}]},
    'GET /assessment/attempts/mine':{items:[],total:0},
    'POST /assessment/assessments/assessment/attempts':{attempt:{id:'attempt'}},
    'PUT /assessment/attempts/attempt/responses':{saved:true},
    'POST /assessment/attempts/attempt/submit':c=>{assert.deepEqual(c.body.responses,[{assessmentItemId:'item',answer:'A'}]);assert.ok(c.body.idempotencyKey); return {attempt:{status:'FINALIZED'},score:{earnedMarks:'1',maxMarks:'1'}};},
  });
  await api.login({email:'sample@example.local',password:'fixture-password'});
  const d=await api.dashboard();assert.equal(d.role,'STUDENT');assert.equal(d.results[0].percentage,'75.00');assert.equal(d.sections.lessons[0].title,'Published lesson');
  const chapters=await api.chapters();assert.equal(chapters[0].tests[0].assessmentId,'assessment');assert.equal(chapters.length,1);assert.equal(chapters[0].syllabusVersionId,'syllabus');assert.equal((await api.syllabusDetail('syllabus')).title,'Math');assert.equal(d.sections.assignments[0].title,'Worksheet');assert.equal(d.sections.attendance[0].status,'PRESENT');assert.ok(!calls.some(c=>c.route.includes('/subjects/student/assigned')));
  const session=await api.test('assessment');assert.equal(session.attemptId,'attempt');assert.deepEqual(session.questions[0].options,['A','B']);
  await api.saveResponses(session.attemptId,[{assessmentItemId:'item',answer:'A'}]);
  const submitted=await api.submitTest(session,[{assessmentItemId:'item',answer:'A'}]);assert.equal(submitted.attempt.status,'FINALIZED');
});
test('role-specific API calls use allowed endpoints and map nested records',async()=>{
  const cases=[
    ['TEACHER',{'GET /dashboards/teacher':{allocatedSectionsCount:1,enrolledStudentsCount:2,pendingGradingCount:0},'GET /curriculum/my-students':{items:[{student:user(),section:{name:'10A'}}]}},'members'],
    ['PARENT',{'GET /guardian-links/learners':{items:[{student:user(),relationship:'Parent'}]},['GET /dashboards/parent/'+user().id]:{attendanceSummary:{present:3},chapterUnlocks:[],publishedAssignmentFeedback:[],publishedAssessmentResults:[{title:"Real Numbers",earnedMarks:"8",maxMarks:"10",percentage:"80.00",attemptNumber:1,status:"RESULT_PUBLISHED"}],practicals:[]}},'attendance'],
    ['SCHOOL_ADMIN',{'GET /video-learning/admin/overview':{totalLectures:1},'GET /users':{items:[user()],total:1},'GET /curriculum/sections':{items:[{name:'10A',code:'10A'}]}},'classes'],
    ['SUPER_ADMIN',{'GET /video-learning/admin/overview':{totalLectures:1},'GET /users':{items:[user()],total:1},'GET /curriculum/sections':{items:[]},'GET /platform/schools':{schools:[{name:'Sample School',status:'ACTIVE'}]}},'schools'],
    ['COORDINATOR',{'GET /curriculum/syllabi':{items:[{title:'Math',status:'PUBLISHED'}],total:1}},'syllabi'],
    ['CONTENT_REVIEWER',{'GET /curriculum/syllabi':{items:[{title:'Math',status:'PUBLISHED'}],total:1}},'syllabi'],
    ['SUPPORT',{'GET /support/tickets':{tickets:[{subject:'Help',status:'OPEN',createdAt:'today'}]}},'tickets']
  ];
  for(const [role,routes,section] of cases){
    fixture({'GET /users/me':user(role),...routes});
    const d=await api.dashboard();assert.equal(d.role,role);assert.ok(d.sections[section].length);assert.deepEqual(d.warnings,[]);if(role==="PARENT")assert.equal(d.sections.results[0].percentage,"80.00");
  }
});
test('review query requires syllabus/student IDs and override performs re-auth first',async()=>{
  fixture({
    'GET /assessment/progression/chapters':c=>{assert.match(c.search,/syllabusVersionId=syl&studentUserId=stud/);return {chapters:[{chapterId:'a',state:'UNLOCKED',scorePercent:'50'},{chapterId:'b',title:'Next',state:'LOCKED'}]};},
    'POST /auth/reauth':{reauthenticated:true},
    'POST /assessment/progression/overrides':{override:{status:'PENDING_APPROVAL'},chapterUnlock:{state:'OVERRIDE_PENDING'}}
  });
  const locked=await api.locked('syl',{id:'stud',fullName:'Learner'});
  assert.equal(locked[0].sourceChapterId,'a');assert.equal(locked[0].targetChapterId,'b');
  const body={studentUserId:'stud',sourceChapterId:'a',targetChapterId:'b',reasonCode:'CLASS_PARTICIPATION',writtenEvidence:'Sufficient evidence'};
  const r=await api.override(body,'fixture-password');
  assert.equal(calls[1].route,'POST /auth/reauth');assert.deepEqual(calls[2].body,body);assert.equal(r.override.status,'PENDING_APPROVAL');
});
test('Quest storage persists done/keys/coins under separate student keys without network',()=>{
  const script=readFileSync(new URL('../public/quest-storage.js',import.meta.url),'utf8');
  const map=new Map();
  const make=(id)=>{const context={window:{},location:{search:'?student='+id},URLSearchParams,localStorage:{getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}};runInNewContext(script,context);return context.window.QuestProgressStore;};
  const a=make('00000000-0000-4000-8000-000000000001'),b=make('00000000-0000-4000-8000-000000000002');
  a.save({version:2,active:'explorer',explorers:[]},{done:[0,1],keys:0,coins:200});
  assert.deepEqual(JSON.parse(JSON.stringify(a.load().progress)),{done:[0,1],keys:0,coins:200});
  assert.equal(b.load(),null);assert.notEqual(a.key,b.key);
});

test('file transport sends bearer header, raw bytes, and clears expired session',async()=>{
  const {requestFile}=await import('../src/api.ts');
  fixture({'POST /auth/login':{accessToken:'file-token',user:user()},'GET /users/me':user()});
  await api.login({email:'sample@example.local',password:'fixture-password'});
  const file=new File(['test bytes'],'test.pdf',{type:'application/pdf'});
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/api/v1/library/materials/material/upload');
    assert.equal(options.method,'POST');
    assert.equal(options.headers.Authorization,'Bearer file-token');
    assert.equal(options.headers['Content-Type'],'application/pdf');
    assert.equal(await options.body.text(),'test bytes');
    return new Response(JSON.stringify({uploaded:true}),{status:200});
  };
  assert.deepEqual(JSON.parse(await (await requestFile('/library/materials/material/upload','POST',file)).text()),{uploaded:true});
  globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:'Session expired'}}),{status:401});
  await assert.rejects(requestFile('/library/materials/material/file'),/Session expired/);
  assert.equal(hasSession(),false);
});
