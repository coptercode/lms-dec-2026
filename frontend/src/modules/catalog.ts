import rawCatalog from "./backend-catalog.generated.json";
import { ROLES, type Role } from "../api";

export type Field = { type: string; optional?: boolean; nullable?: boolean; default?: unknown; options?: string[]; fields?: Record<string, Field>; item?: Field; integer?: boolean; min?: number; max?: number; value?: unknown; source?: string };
export type Operation = { method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string; allowed: string; summary?: string; source?: string; line?: number; raw?: boolean; stepUp?: boolean; body?: Field; query?: Field };
export const operations = rawCatalog as Operation[];
export const groups: Record<string, { title: string; icon: string; description: string; section: string }> = {
  subjects: { title: "My subjects", icon: "📚", description: "Assigned subjects, grade rules and chapter content.", section: "Learning" },
  learning: { title: "Learning resources", icon: "📖", description: "Topic packages, lesson progress, notes and reviewed resources.", section: "Learning" },
  "video-learning": { title: "Video classroom", icon: "▶️", description: "Lectures, playback progress, embedded questions and doubts.", section: "Learning" },
  library: { title: "Digital library", icon: "📕", description: "Books, study materials, reading progress, bookmarks and notes.", section: "Learning" },
  "course-completion": { title: "Course tasks", icon: "🎯", description: "Task submissions, course completion, notes and certificates.", section: "Learning" },
  assessment: { title: "Assessments", icon: "🧩", description: "Chapter tests, rubrics, grading, release and progression.", section: "Assessment" },
  examinations: { title: "Examinations", icon: "📝", description: "Timed exams, question bank, monitoring, scores and feedback.", section: "Assessment" },
  assignments: { title: "Assignments & projects", icon: "📋", description: "Assignments, group work, submissions and graded feedback.", section: "Assessment" },
  practicals: { title: "Practicals", icon: "🔬", description: "Practical records and grading.", section: "Assessment" },
  portfolios: { title: "Portfolio", icon: "🎨", description: "Student work, visibility controls, evidence and feedback.", section: "Learning" },
  ai: { title: "AI learning tools", icon: "💡", description: "Curriculum tutor, study planning, AI content review and escalation.", section: "Learning" },
  calendar: { title: "Calendar & live classes", icon: "📅", description: "Upcoming classes, exams, deadlines and meeting links.", section: "Community" },
  attendance: { title: "Attendance records", icon: "✅", description: "Attendance sessions, records and locks.", section: "Community" },
  timetable: { title: "Timetable & substitutions", icon: "🕐", description: "Rooms, timetable slots and substitute teachers.", section: "School management" },
  notifications: { title: "Notifications", icon: "🔔", description: "Your alerts and delivery preferences.", section: "Community" },
  communication: { title: "Messages", icon: "💬", description: "Moderated channels, notices, parent meetings and concerns.", section: "Community" },
  "guardian-links": { title: "My children", icon: "🤝", description: "Linked learners, approval and consent.", section: "Community" },
  dashboards: { title: "Academic progress", icon: "📊", description: "Teacher and linked-child performance summaries.", section: "Insights" },
  analytics: { title: "Student performance", icon: "📈", description: "School and allocation-scoped performance insights.", section: "Insights" },
  interventions: { title: "Learning support", icon: "🌱", description: "Learning support plans and progress.", section: "Insights" },
  exports: { title: "Reports & exports", icon: "📥", description: "Request scoped exports and download reports.", section: "Insights" },
  curriculum: { title: "Curriculum", icon: "🏫", description: "Boards, syllabi, subjects, sections, enrolment and allocation.", section: "School management" },
  faculty: { title: "Faculty management", icon: "👩‍🏫", description: "Departments, faculty, workload, allocations and transfers.", section: "School management" },
  invitations: { title: "Invitations", icon: "✉️", description: "Invite faculty, students and parents; manage invitation lifecycle.", section: "School management" },
  users: { title: "User management", icon: "👥", description: "Profiles, membership, invitations and role administration.", section: "School management" },
  platform: { title: "Platform administration", icon: "⚙️", description: "Schools, feature flags, audit events, health and imports.", section: "Administration" },
  "data-requests": { title: "Privacy settings", icon: "🔐", description: "Request access, export or deletion; authorised review.", section: "Account & support" },
  support: { title: "Support centre", icon: "🎧", description: "Tickets and consent-controlled support access.", section: "Account & support" },
  auth: { title: "Account security", icon: "🛡️", description: "Sessions, re-authentication and multi-factor authentication.", section: "Account & support" },
  live: { title: "Live session controls", icon: "🎥", description: "Requires a configured live provider; see Calendar for scheduled links.", section: "Provider-dependent" },
  billing: { title: "Billing & subscriptions", icon: "💳", description: "Requires a configured payment provider.", section: "Provider-dependent" },
};
export const groupOf = (op: Operation) => op.path.split("/")[3] ?? "";
const schoolStaff: Role[] = ["SCHOOL_ADMIN","COORDINATOR","TEACHER"];
const staffAndReviewer: Role[] = [...schoolStaff,"CONTENT_REVIEWER","SUPER_ADMIN"];
const all = [...ROLES];
const publicPaths = /\/auth\/(csrf|signup-options|register|login|refresh|accept-invite|otp\/\w+|password-reset\/\w+|mfa\/verify)$|\/invitations\/(verify|accept|reject)$/;
export function disposition(op: Operation): "workspace" | "public" | "transport" | "provider" | "deferred" {
  if (/\/auth\/(csrf|refresh)$/.test(op.path)) return "transport";
  if (publicPaths.test(op.path)) return "public";
  if (!op.path.startsWith("/api/v1/") || op.path.endsWith("/auth/logout") || /\/uploads\/:token$|\/downloads\/:token$|\/billing\/webhooks/.test(op.path)) return "transport";
  if (["live","billing"].includes(groupOf(op))) return "provider";
  // The secondary assistant chat has no open-graded-exam guard in this source snapshot.
  if (op.path.endsWith("/ai/assistant/chat")) return "deferred";
  return "workspace";
}
export function allowedRoles(op: Operation): Role[] {
  const p = op.path.replace("/api/v1", ""), m = groupOf(op), a = op.allowed.split(";").filter(x=>!x.includes("403")).join(";").replace(/\(blocks [^)]+\)|\(never parent\)/gi,"").toUpperCase();
  if (m==="platform" && p.includes("/imports/users")) return ["SCHOOL_ADMIN","SUPER_ADMIN"];
  if (m==="curriculum" && p.includes("/import/")) return ["CONTENT_REVIEWER","SUPER_ADMIN"];
  if (m==="guardian-links" && p.endsWith("/approve")) return ["SCHOOL_ADMIN","COORDINATOR","SUPER_ADMIN"];
  if (["video-learning","library"].includes(m) && /Owner user only/i.test(op.allowed)) return [...schoolStaff,"STUDENT","SUPER_ADMIN"];
  if (m==="auth" || m==="support" && !/assign|access|linked-records/.test(p) || m==="data-requests" && !p.endsWith("/review")) return all;
  if (p==="/users/me") return all;
  if (p==="/users/:userId" && op.method==="GET") return ["SCHOOL_ADMIN","SUPER_ADMIN","TEACHER","PARENT"];
  if (m==="ai" && p.includes("/assistant/")) return ["STUDENT"];
  if (m==="ai" && /\/jobs|\/assets/.test(p)) return staffAndReviewer;
  if (m==="data-requests" && p==="/data-requests" && op.method==="POST") return all;
  if (m==="assessment" && p.endsWith("/rubrics")) return schoolStaff;
  if (m==="assessment" && /assessments\/:id$/.test(p)) return [...schoolStaff,"STUDENT"];
  if (p.includes("/assessment/assessments/:id/publish")) return schoolStaff;
  if (m==="learning" && /\/download-url|\/lessons$|\/resources$/.test(p) && op.method==="GET") return [...staffAndReviewer,"STUDENT"];
  if (m==="learning" && p.includes("/topics/")) return [...staffAndReviewer,"STUDENT"];
  if (m==="learning" && /Author|creator/i.test(op.allowed)) return staffAndReviewer;
  if (m==="learning" && op.method!=="GET" && /allocated|reviewer/i.test(op.allowed)) return staffAndReviewer;
  if (m==="curriculum" && /assigned reviewer|board-assigned reviewer/i.test(op.allowed)) return ["SUPER_ADMIN","CONTENT_REVIEWER"];
  if (m==="communication" && /channels$|\/messages$|\/report$|\/acknowledge$/.test(p) && !((p.endsWith("/channels") && op.method==="POST"))) return [...schoolStaff,"STUDENT","PARENT"];
  if (m==="communication" && /Moderator/i.test(op.allowed)) return schoolStaff;
  if (m==="subjects" && p.endsWith("/:id") && op.method==="GET") return [...schoolStaff,"STUDENT"];
  if (m==="exports") return schoolStaff;
  if (m==="invitations" && p.endsWith("/parent-links")) return ["TEACHER","SCHOOL_ADMIN","SUPER_ADMIN"];
  if (m==="course-completion" && p.endsWith("/complete")) return ["STUDENT"];
  if (m==="portfolios" && /\/upload-url$/.test(p)) return [...schoolStaff,"STUDENT"];
  if (m==="guardian-links" && p.endsWith("/consents")) return ["PARENT","SCHOOL_ADMIN","SUPER_ADMIN"];
  if (/^AUTHENTICATED(?:\s*\(|$)/.test(a) && !/STUDENT|PARENT|TEACHER|ADMIN|COORD|SUPPORT|REVIEWER/.test(a.replace(/\(STUDENT:.*\)/,""))) {
    if (["curriculum","users","notifications","auth"].includes(m)) return all;
    if (["video-learning","library","course-completion","examinations","calendar","subjects","assessment"].includes(m)) return [...schoolStaff,"STUDENT","SUPER_ADMIN"];
  }
  if (m==="curriculum" && op.method==="GET" && /boards|streams|subjects|syllabi|classes|academic-years|template/.test(p) && !p.includes("/enrolments")) return [...staffAndReviewer,"STUDENT"];
  if (m==="calendar" && op.method==="GET") return [...schoolStaff,"STUDENT","PARENT","SUPER_ADMIN"];
  if (m==="examinations" && p.endsWith("/exams") && op.method==="GET") return [...schoolStaff,"STUDENT","SUPER_ADMIN"];
  if (m==="assessment" && p.endsWith("/assessments") && op.method==="GET") return [...schoolStaff,"STUDENT"];
  if (m==="assessment" && p.endsWith("/policies") && op.method==="GET") return [...schoolStaff,"STUDENT"];
  const roles = all.filter(r=>new RegExp("\\b"+r+"\\b").test(a));
  if (/\bADMIN\b/.test(a)) roles.push("SCHOOL_ADMIN");
  if (/\bCOORD\b/.test(a)) roles.push("COORDINATOR");
  if (/STAFF/.test(a)) roles.push(...schoolStaff);
  if (/REVIEWER/.test(a)) roles.push("CONTENT_REVIEWER");
  if (/\bOWN\b.*\bSTUDENT\b/.test(a)) roles.push("STUDENT");
  if (m==="attendance" && op.method==="GET") roles.push("STUDENT","PARENT");
  if (m==="platform" && p.includes("/template")) roles.push("SCHOOL_ADMIN","SUPER_ADMIN");
  if (m==="data-requests" && p.endsWith("/review")) return ["SCHOOL_ADMIN","SUPER_ADMIN"];
  if (m==="support" && p.endsWith("/linked-records")) return ["SUPPORT"];
  return [...new Set(roles)];
}
export const available = (roles: Role[]) => operations.filter(o => disposition(o)==="workspace" && allowedRoles(o).some(r=>roles.includes(r)));
export const moduleKeys = (roles: Role[]) => Object.keys(groups).filter(k=>available(roles).some(o=>groupOf(o)===k) || (k==="live" && roles.some(r=>schoolStaff.includes(r)||r==="STUDENT")) || (k==="billing" && roles.some(r=>r==="SCHOOL_ADMIN"||r==="SUPER_ADMIN")));
export const operationName = (op: Operation) => (op.path==="/api/v1/curriculum/syllabi"&&op.method==="GET"?"Published syllabus":op.summary) || `${({GET:"View",POST:"Create / run",PUT:"Save",PATCH:"Update",DELETE:"Delete"})[op.method]} ${op.path.split("/").slice(4).map(s=>s.startsWith(":")?"":s.replace(/-/g," ")).filter(Boolean).join(" · ") || groups[groupOf(op)]?.title || "record"}`;
export const pathFields = (op: Operation) => [...op.path.matchAll(/:(\w+)/g)].map(m=>m[1]);
export const isFile = (op: Operation) => op.method==="GET" && /\/stream\/|\/file$|\/notes-pdf$|\/certificate$|\/pdf$|\/receipt$/.test(op.path);
