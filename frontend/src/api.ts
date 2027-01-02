// The browser talks to Vite's /api proxy in development; production can override the base URL.
const BASE = (import.meta.env?.VITE_API_BASE_URL ?? "/api/v1").replace(/\/$/, "");
const TOKEN_KEY = "learnsphere.accessToken";
export const AUTH_EXPIRED = "learnsphere:auth-expired";
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.name = "ApiError"; this.status = status; }
}
let accessToken: string | null = null;
try { accessToken = sessionStorage.getItem(TOKEN_KEY); } catch { /* storage may be unavailable */ }
function setToken(token: string | null) {
  accessToken = token;
  try { if (token) sessionStorage.setItem(TOKEN_KEY, token); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* in-memory fallback */ }
}
function clearSession() {
  setToken(null);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EXPIRED));
}
export function hasSession() { return Boolean(accessToken); }
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export async function request<T>(path: string, method: Method = "GET", body?: unknown, authenticated = true): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const requestToken = authenticated ? accessToken : null;
  if (requestToken) headers.Authorization = `Bearer ${requestToken}`;
  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers, credentials: "omit", ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch { throw new ApiError(0, "Could not reach the LMS backend. Check that it is running on port 3000."); }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Ignore a stale 401 arriving after a newer successful login.
    if (res.status === 401 && (!authenticated || requestToken === accessToken)) clearSession();
    const message = data?.error?.message ?? data?.message ?? "Something went wrong";
    throw new ApiError(res.status, typeof message === "string" ? message : "Something went wrong");
  }
  return data as T;
}
export const ROLES = ["SUPER_ADMIN", "SCHOOL_ADMIN", "COORDINATOR", "TEACHER", "STUDENT", "PARENT", "CONTENT_REVIEWER", "SUPPORT"] as const;
export type Role = typeof ROLES[number];
export type User = { id: string; fullName: string; email: string; schoolId: string | null; schoolName?: string | null; roles: (Role | { code: Role })[] };
export function roleCodes(user: User): Role[] {
  const codes = user.roles.map(r => typeof r === "string" ? r : r.code);
  return ROLES.filter(role => codes.includes(role));
}
type LoginResponse = { accessToken: string; user: User } | { mfaRequired: true; challengeToken: string; expiresAt: string };
export type LoginInput = { email: string; password: string };
export type Row = Record<string, string | number | null>;
export type Dashboard = {
  role: Role; roles: Role[]; userId: string; name: string; school: string | null;
  stats: Row; sections: Record<string, Row[]>; results: Row[]; warnings: string[];
};
type Items<T> = { items: T[]; total?: number };
type Named = { id: string; name: string; code?: string };
type Syllabus = { id: string; title: string; subject?: Named; class?: Named; board?: Named; status: string };
type SyllabusDetail = Syllabus & { units: { chapters: { id: string; title: string; topics?: {topicKey:string;title:string}[] }[] }[] };
type ProgressChapter = { chapterId: string; title: string; state: string; scorePercent: string | null; requiredTestCount: number };
type Progression = { thresholdPercent: string; operator: "GT"; chapters: ProgressChapter[] };
type AssessmentSummary = {
  assessmentId: string; title: string; chapterId: string; status: string; isUpcoming: boolean;
  maxAttempts: number; attemptsUsed: number; availableUntil?: string | null;
  latestPublishedScore: { percentage: string } | null;
};
type AssessmentListItem = { id: string; title: string; chapterId: string; syllabusVersionId: string; status: string };
export type Chapter = { syllabusVersionId: string; id: string; title: string; subject: string; status: string; threshold?: string; score?: string | null; tests: AssessmentSummary[] };
export type Question = { id: string; prompt: string; questionType: string; options: string[] | null; marks: string };
export type TestSession = { assessmentId: string; attemptId: string; title: string; questions: Question[]; threshold: string; idempotencyKey: string };
export type Locked = { studentUserId: string; sourceChapterId: string; targetChapterId: string; student: string; chapter: string; score: string | null };
type ReviewStudent = { id: string; fullName: string };
type OverrideInput = { studentUserId: string; sourceChapterId: string; targetChapterId: string; assessmentId?: string; reasonCode: string; writtenEvidence: string };
type Video = { title: string; subject?: { name: string } | null; progress?: { completionPercent: number; isCompleted: boolean } | null; status: string };
type VideoDashboard = { stats: Row; allLectures: Video[]; upcomingLiveClasses: {title: string; scheduledStartAt: string; teacher?: { fullName: string }}[] };
type Learner = { student: ReviewStudent; relationship: string };
type ParentDashboard = { publishedAssessmentResults?: {title:string; earnedMarks:string; maxMarks:string; percentage:string; status:string; attemptNumber:number}[]; attendanceSummary: Row; chapterUnlocks: {state: string}[]; publishedAssignmentFeedback: { feedback: string; earnedMarks: string | null }[]; practicals: {title: string; earnedMarks: string | null; maxMarks: string; status: string}[] };
const query = (params: Record<string, string>) => new URLSearchParams(params).toString();
export async function allPages<T>(path: string, params: Record<string, string> = {}, paging: "page" | "offset" = "page"): Promise<T[]> {
  const items: T[] = [];
  for (let n = 0; ; n++) {
    const pagination: Record<string, string> = paging === "page" ? { page: String(n + 1), pageSize: "100" } : { limit: "100", offset: String(n * 100) };
    const page = await request<Items<T>>(`${path}?${query({...params, ...pagination})}`);
    items.push(...page.items);
    if (page.items.length < 100 || (page.total !== undefined && items.length >= page.total)) return items;
  }
}
const syllabi = () => allPages<Syllabus>("/curriculum/syllabi");
const summary = () => allPages<AssessmentSummary>("/assessment/student/summary", {}, "offset");
const progression = (syllabusVersionId: string, studentUserId?: string) =>
  request<Progression>(`/assessment/progression/chapters?${query({ syllabusVersionId, ...(studentUserId ? { studentUserId } : {}) })}`);
async function completeLogin(token: string) {
  setToken(token);
  try { return await request<User>("/users/me"); } catch (e) { setToken(null); throw e; }
}
const personRow = (u: {fullName: string; email?: string; status?: string}): Row =>
  ({ name: u.fullName, ...(u.email ? { email: u.email } : {}), ...(u.status ? { status: u.status } : {}) });
export const api = {
  async login(body: LoginInput) {
    const result = await request<LoginResponse>("/auth/login", "POST", body, false);
    if ("mfaRequired" in result) return result;
    return { user: await completeLogin(result.accessToken) };
  },
  async verifyMfa(challengeToken: string, code: string) {
    const result = await request<{accessToken: string}>("/auth/mfa/verify", "POST", { challengeToken, code }, false);
    return completeLogin(result.accessToken);
  },
  me: () => request<User>("/users/me"),
  async logout() { try { if (hasSession()) await request("/auth/logout", "POST", {}); } finally { clearSession(); } },
  async dashboard(): Promise<Dashboard> {
    const user = await request<User>("/users/me");
    const roles = roleCodes(user);
    if (!roles.length) throw new ApiError(403, "No supported role is assigned to this account.");
    const role = roles[0];
    const d: Dashboard = { role, roles, userId: user.id, name: user.fullName, school: user.schoolName ?? null, stats: {}, sections: {}, results: [], warnings: [] };
    // Optional widgets fail independently; authorization and session expiry are still enforced.
    async function optional(work: () => Promise<void>) {
      try { await work(); } catch (e) {
        if (e instanceof ApiError && e.status === 401) throw e;
        d.warnings.push((e as Error).message);
      }
    }
    if (role === "STUDENT") {
      await optional(async () => {
        const v = await request<VideoDashboard>("/video-learning/dashboard");
        d.stats = { lectures: v.stats.totalLectures, videoCompletion: v.stats.avgCompletionPercent, streakDays: v.stats.streakDays };
        d.sections.videos = v.allLectures.map(l => ({ title: l.title, subject: l.subject?.name ?? null, completion: l.progress?.completionPercent ?? null, status: l.progress?.isCompleted ? "COMPLETED" : l.status }));
        d.sections.live_classes = v.upcomingLiveClasses.map(l => ({ title: l.title, teacher: l.teacher?.fullName ?? null, startsAt: l.scheduledStartAt }));
      });
      await optional(async () => {
        const assessments = await summary();
        d.results = assessments.filter(a => a.latestPublishedScore !== null).map(a => ({ assessment: a.title, student: user.fullName, percentage: a.latestPublishedScore!.percentage }));
        d.sections.results = d.results;
        d.sections.assessments = assessments.map(a => ({ title: a.title, status: a.status, attemptsUsed: a.attemptsUsed, maxAttempts: a.maxAttempts }));
      });
      await optional(async () => {
        const versions = await syllabi();
        const topics = new Map<string,string>();
        for (const v of versions) {
          const [detail, progress] = await Promise.all([api.syllabusDetail(v.id), progression(v.id)]);
          const unlocked = new Set(progress.chapters.filter(c=>c.state==="UNLOCKED").map(c=>c.chapterId));
          for(const unit of detail.units) for(const chapter of unit.chapters) if(unlocked.has(chapter.id)) for(const topic of chapter.topics??[]) topics.set(topic.topicKey,v.subject?.name??v.title);
        }
        const lessons = await allPages<{title:string;topicKey:string;status:string;publishedAt:string}>("/learning/lessons",{status:"PUBLISHED"},"offset");
        d.sections.lessons = lessons.filter(l=>l.status==="PUBLISHED"&&topics.has(l.topicKey)).map(l=>({title:l.title,subject:topics.get(l.topicKey)??null,publishedAt:l.publishedAt}));
      });
      await optional(async () => { d.sections.subjects = (await syllabi()).map(s => ({title:s.title,subject:s.subject?.name??s.title})); });
      await optional(async () => { const r=await request<Items<{title:string;dueAt:string;status:string}>>("/assignments"); d.sections.assignments=r.items.map(a=>({title:a.title,dueAt:a.dueAt,status:a.status})); });
      await optional(async () => { const r=await request<Items<{status:string;session:{sessionDate:string}}>>("/attendance/students/"+encodeURIComponent(user.id)); d.sections.attendance=r.items.map(a=>({date:a.session.sessionDate,status:a.status})); });
    } else if (role === "TEACHER") {
      await optional(async () => { d.stats = await request<Row>("/dashboards/teacher"); });
      await optional(async () => {
        const r = await request<Items<{student: User; section: Named}>>("/curriculum/my-students");
        d.sections.members = r.items.map(e => ({ ...personRow(e.student), section: e.section.name }));
      });
    } else if (role === "PARENT") {
      await optional(async () => {
        const learners = await request<Items<Learner>>("/guardian-links/learners");
        d.sections.learners = learners.items.map(l => ({ name: l.student.fullName, relationship: l.relationship }));
        d.sections.attendance = []; d.sections.feedback = []; d.sections.practicals = []; d.sections.results = [];
        for (const l of learners.items) {
          await optional(async () => {
            const p = await request<ParentDashboard>(`/dashboards/parent/${l.student.id}`);
            d.sections.results.push(...(p.publishedAssessmentResults??[]).map(r=>({learner:l.student.fullName,assessment:r.title,earnedMarks:r.earnedMarks,maxMarks:r.maxMarks,percentage:r.percentage,attempt:r.attemptNumber,status:r.status})));
            d.sections.attendance.push({ learner: l.student.fullName, ...p.attendanceSummary });
            d.sections.feedback.push(...p.publishedAssignmentFeedback.map(f => ({ learner: l.student.fullName, feedback: f.feedback, marks: f.earnedMarks })));
            d.sections.practicals.push(...p.practicals.map(f => ({ learner: l.student.fullName, title: f.title, earnedMarks: f.earnedMarks, maxMarks: f.maxMarks, status: f.status })));
          });
        }
      });
    } else if (role === "SCHOOL_ADMIN" || role === "SUPER_ADMIN") {
      if (user.schoolId) await optional(async () => { d.stats = await request<Row>("/video-learning/admin/overview"); });
      await optional(async () => { d.sections.members = (await allPages<User>("/users")).map(personRow); });
      await optional(async () => { d.sections.classes = (await request<Items<Named>>("/curriculum/sections")).items.map(s => ({ name: s.name, code: s.code ?? null })); });
      if (role === "SUPER_ADMIN") await optional(async () => {
        const r = await request<{schools: (Named & {status: string})[]}>("/platform/schools");
        d.sections.schools = r.schools.map(s => ({ name: s.name, code: s.code ?? null, status: s.status }));
      });
    } else if (role === "COORDINATOR" || role === "CONTENT_REVIEWER") {
      await optional(async () => { d.sections.syllabi = (await syllabi()).map(s => ({ title: s.title, board: s.board?.name ?? null, subject: s.subject?.name ?? null, status: s.status })); });
    } else if (role === "SUPPORT") {
      await optional(async () => {
        const r = await request<{tickets: { title?: string; subject?: string; status: string; createdAt: string }[]}>("/support/tickets");
        d.sections.tickets = r.tickets.map(t => ({ title: t.title ?? t.subject ?? "Support ticket", status: t.status, createdAt: t.createdAt }));
      });
    }
    return d;
  },
  async chapters(): Promise<Chapter[]> {
    const versions = await syllabi();
    const assessments = await summary();
    const chapters: Chapter[] = [];
    for (const s of versions) {
      const p = await progression(s.id);
      chapters.push(...p.chapters.map(c => ({ syllabusVersionId: s.id, id: c.chapterId, title: c.title, subject: s.subject?.name ?? s.title, status: c.state, threshold: p.thresholdPercent, score: c.scorePercent, tests: assessments.filter(a => a.chapterId === c.chapterId) })));
    }
    return chapters;
  },
  async test(assessmentId: string): Promise<TestSession> {
    const detail = await request<{ assessment: {title: string; thresholdPercent: string}; items: Question[] }>(`/assessment/assessments/${assessmentId}`);
    if (!detail.items.length) throw new Error("This assessment contains no questions.");
    const attempts = await allPages<{id: string; assessmentId: string; status: string}>("/assessment/attempts/mine", {}, "offset");
    const open = attempts.find(a => a.assessmentId === assessmentId && a.status === "IN_PROGRESS");
    const attemptId = open?.id ?? (await request<{attempt: {id: string}}>(`/assessment/assessments/${assessmentId}/attempts`, "POST", {})).attempt.id;
    return { assessmentId, attemptId, title: detail.assessment.title, questions: detail.items, threshold: detail.assessment.thresholdPercent, idempotencyKey: crypto.randomUUID() };
  },
  saveResponses: (attemptId: string, responses: {assessmentItemId: string; answer: unknown}[]) =>
    request(`/assessment/attempts/${attemptId}/responses`, "PUT", { responses }),
  submitTest: (session: TestSession, responses: {assessmentItemId: string; answer: unknown}[]) =>
    request<{attempt: {status: string}; score: unknown}>(`/assessment/attempts/${session.attemptId}/submit`, "POST", { idempotencyKey: session.idempotencyKey, responses }),
  syllabi,
  syllabusDetail: async (id: string) => (await request<{syllabus: SyllabusDetail}>(`/curriculum/syllabi/${id}`)).syllabus,
  progression,
  assessments: () => allPages<AssessmentListItem>("/assessment/assessments", {}, "offset"),
  async reviewStudents(role: Role): Promise<ReviewStudent[]> {
    if (role === "TEACHER") {
      const r = await request<Items<{student: ReviewStudent}>>("/curriculum/my-students");
      return Array.from(new Map(r.items.map(e => [e.student.id, e.student])).values());
    }
    // Enrolment lists are school scoped and available to admins/coordinators.
    const r = await allPages<{student: ReviewStudent; status: string}>("/curriculum/enrolments", {}, "offset");
    return Array.from(new Map(r.filter(e => e.status === "ACTIVE").map(e => [e.student.id, e.student])).values());
  },
  async locked(syllabusVersionId: string, student: ReviewStudent): Promise<Locked[]> {
    const p = await progression(syllabusVersionId, student.id);
    return p.chapters.flatMap((c, i) => i > 0 && c.state === "LOCKED" ? [{
      studentUserId: student.id, student: student.fullName, sourceChapterId: p.chapters[i - 1].chapterId,
      targetChapterId: c.chapterId, chapter: c.title, score: p.chapters[i - 1].scorePercent,
    }] : []);
  },
  async override(body: OverrideInput, password: string) {
    await request("/auth/reauth", "POST", { password });
    return request<{override: {status: string}; chapterUnlock: {state: string}}>("/assessment/progression/overrides", "POST", body);
  },
};

// File routes use the same bearer session. Never append an access token to a URL.
export async function requestFile(path: string, method: Method = "GET", file?: File): Promise<Blob> {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Invalid API path");
  const token = accessToken;
  const headers: Record<string, string> = { Accept: "*/*" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (file) headers["Content-Type"] = file.type || "application/octet-stream";
  let res: Response;
  try { res = await fetch(BASE + path, { method, headers, body: file, credentials: "omit" }); }
  catch { throw new ApiError(0, "Could not reach the backend."); }
  if (!res.ok) {
    if (res.status === 401 && token === accessToken) clearSession();
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error?.message ?? data?.message ?? "File request failed");
  }
  return res.blob();
}
