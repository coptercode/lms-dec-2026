import { useCallback, useEffect, useMemo, useState } from "react";
import { request, type Dashboard } from "../api";
import { Empty, Loading } from "../ui";
import { ErrorText, safeLink } from "./Workspace";

export type ScoreBucket = {
  label: string;
  count: number;
  isPassing: boolean;
};

export type SubjectPerformance = {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  assessedCount: number;
  passedCount: number;
  belowThresholdCount: number;
  avgScorePercent: string | null;
  passRatePercent: string | null;
  avgVideoCompletionPercent: number | null;
  isWeak: boolean;
};

export type TopicPerformance = {
  topicKey: string;
  topicTitle: string;
  chapterTitle: string;
  subjectId: string;
  subjectName: string;
  syllabusVersionId: string;
  assessedCount: number;
  passedCount: number;
  belowThresholdCount: number;
  avgScorePercent: string | null;
  passRatePercent: string | null;
  videoCompletionCount: number;
  notesViewedCount: number;
  isWeak: boolean;
  severity: "CRITICAL" | "NEEDS_ATTENTION" | "ON_TRACK";
};

export type RevisionSuggestion = {
  topicKey: string;
  topicTitle: string;
  chapterTitle: string;
  subjectId: string;
  subjectName: string;
  priority: "HIGH" | "MEDIUM";
  status: "DRAFT_ADVISORY";
  requiresTeacherReview: boolean;
  evidence: string;
  suggestedActions: string[];
  recommendedResources: {
    sourceType: "LESSON" | "RESOURCE" | "VIDEO_LECTURE" | "STUDY_MATERIAL";
    id: string;
    title: string;
    url: string | null;
  }[];
  resourceGap: boolean;
};

export type HistoricalPoint = {
  timestampMs: number;
  dateIso: string;
  label: string;
  percent: number;
};

export type PredictionData = {
  available: boolean;
  method: "LINEAR_TREND_OLS" | null;
  reason: string | null;
  dataPointsCount: number;
  distinctDatesCount: number;
  minRequiredDataPoints: number;
  minRequiredDistinctDates: number;
  trendDirection: "IMPROVING" | "DECLINING" | "STABLE" | null;
  trendSlopePerWeek: number | null;
  projectedNextScorePercent: number | null;
  projectedAboveThreshold: boolean | null;
  confidenceBand: { lower: number; upper: number } | null;
  historicalPoints: HistoricalPoint[];
  requiresTeacherReview: boolean;
  disclaimer: string;
};

export type StudentSummary = {
  studentUserId: string;
  fullName: string;
  sectionNames: string[];
  avgScorePercent: string | null;
  passedCount: number;
  belowThresholdCount: number;
  attendanceRatePercent: string | null;
  topicsAccessed: number;
  needsAttention: boolean;
};

export type PerformanceAnalyticsPayload = {
  scope: {
    schoolId: string;
    role: string;
    filters: {
      syllabusVersionId: string | null;
      subjectId: string | null;
      sectionId: string | null;
      studentUserId: string | null;
    };
    studentCount: number;
    sectionCount: number;
    subjectCount: number;
    policy: {
      thresholdPercent: string;
      operator: "GT";
      attemptPolicy: string;
    };
  };
  dataAvailability: {
    hasAssessments: boolean;
    hasAttendance: boolean;
    hasLearningProgress: boolean;
    hasExaminations: boolean;
  };
  kpis: {
    averageScorePercent: string | null;
    strictPassRatePercent: string | null;
    totalEvaluations: number;
    passedCount: number;
    belowThresholdCount: number;
    pendingTeacherSelectionCount?: number;
    attendanceRatePercent: string | null;
    examSessionAvgPercent: number | null;
    activeInterventionsCount: number;
  };
  scoreDistribution: ScoreBucket[];
  subjectPerformance: SubjectPerformance[];
  topicPerformance: TopicPerformance[];
  weakSubjects: SubjectPerformance[];
  weakTopics: TopicPerformance[];
  attendanceBreakdown: {
    present: number;
    absent: number;
    late: number;
    excused: number;
    total: number;
    sessionsCount: number;
    ratePercent: string | null;
    byDate: {
      date: string;
      present: number;
      absent: number;
      late: number;
      excused: number;
      total: number;
      ratePercent: string | null;
    }[];
  };
  learningProgress: {
    topicsAccessed: number;
    notesViewedCount: number;
    videoCompletedCount: number;
    videosTracked: number;
    videosCompleted: number;
    avgVideoCompletionPercent: number | null;
    materialsTracked: number;
    avgMaterialCompletionPercent: number | null;
    coursesTracked: number;
    coursesCompleted: number;
    videoCompletionCountedAsMastery: false;
    note: string;
  };
  examSummary: {
    totalSubmittedSessions: number;
    avgPercentage: number | null;
    passedCount: number;
    failedCount: number;
    weakTopics: { topic: string; count: number }[];
  };
  revisionSuggestions: RevisionSuggestion[];
  prediction: PredictionData;
  students: StudentSummary[];
  filterOptions: {
    syllabi: { id: string; title: string; subjectId: string; subjectName: string }[];
    subjects: { id: string; name: string; code: string }[];
    sections: { id: string; name: string; code: string }[];
    students: { id: string; fullName: string }[];
  };
};

type SchoolOption = { id: string; name: string; code: string; status: string };

const fmtPct = (v: string | number | null | undefined) => (v === null || v === undefined ? "—" : `${String(v)}%`);
const humanize = (s: string) => s.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());

function AttendanceDonut({
  present,
  late,
  absent,
  excused,
  ratePercent,
}: {
  present: number;
  late: number;
  absent: number;
  excused: number;
  ratePercent: string | null;
}) {
  const total = present + late + absent + excused;
  if (total === 0) return <Empty text="No attendance records yet for this scope." />;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const segments = [
    { key: "Present", count: present, color: "#0f7c86" },
    { key: "Late", count: late, color: "#e58a12" },
    { key: "Excused", count: excused, color: "#5b7cf0" },
    { key: "Absent", count: absent, color: "#d14343" },
  ];

  let offset = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <svg
        width="140"
        height="140"
        viewBox="0 0 140 140"
        role="img"
        aria-label={`Attendance breakdown: ${String(present)} present, ${String(late)} late, ${String(absent)} absent, ${String(excused)} excused`}
      >
        <title>Attendance breakdown donut chart</title>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#edf1f4" strokeWidth="18" />
        {segments.map((seg) => {
          if (seg.count === 0) return null;
          const length = (seg.count / total) * circumference;
          const dashOffset = -offset;
          offset += length;
          return (
            <circle
              key={seg.key}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="18"
              strokeDasharray={`${String(length)} ${String(circumference - length)}`}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 70 70)"
            />
          );
        })}
        <text x="70" y="68" textAnchor="middle" className="fill-[#1d2433] text-lg font-bold">
          {ratePercent !== null ? `${ratePercent}%` : "—"}
        </text>
        <text x="70" y="86" textAnchor="middle" className="fill-[#64748b] text-[10px]">
          attendance
        </text>
      </svg>
      <ul className="space-y-1.5 text-sm">
        {segments.map((seg) => (
          <li key={seg.key} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: seg.color }} />
            <span className="text-slate-600">{seg.key}:</span>
            <b className="tabular-nums">{seg.count}</b>
            <span className="text-xs text-slate-400">({Math.trunc((seg.count / total) * 100)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScoreDistributionChart({ buckets, threshold }: { buckets: ScoreBucket[]; threshold: string }) {
  const total = buckets.reduce((sum, b) => sum + b.count, 0);
  if (total === 0) return <Empty text="No finalized assessment scores yet for this scope." />;
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 items-end gap-2 pt-2" role="img" aria-label="Score distribution histogram">
        {buckets.map((b) => {
          const pctHeight = b.count === 0 ? 4 : Math.max(12, Math.round((b.count / maxCount) * 100));
          const isExactThreshold = b.label.startsWith("=");
          const barColor = b.isPassing
            ? "bg-[#0f7c86]"
            : isExactThreshold
              ? "bg-[#e58a12]"
              : "bg-[#d14343]";
          return (
            <div key={b.label} className="flex flex-col items-center gap-1 text-center">
              <span className="text-xs font-bold tabular-nums text-slate-700">{b.count}</span>
              <div className="flex h-36 w-full items-end justify-center rounded-t-lg bg-slate-100/80 px-1">
                <div
                  className={`w-full max-w-14 rounded-t-lg transition-all ${barColor}`}
                  style={{ height: `${String(pctHeight)}%` }}
                  title={`${b.label}: ${String(b.count)} evaluation${b.count === 1 ? "" : "s"}`}
                />
              </div>
              <span className="min-h-8 text-[11px] leading-tight text-slate-600">{b.label}</span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#0f7c86]" />
          Strictly &gt; {threshold}% (Passed)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#e58a12]" />
          Exactly {threshold}% (Not passed)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#d14343]" />
          Below {threshold}% (Not passed)
        </span>
      </div>
    </div>
  );
}

function SubjectComparisonChart({
  subjects,
  thresholdNum,
}: {
  subjects: SubjectPerformance[];
  thresholdNum: number;
}) {
  if (!subjects.length) return <Empty text="No subject performance records available yet." />;
  const clampedThr = Math.min(100, Math.max(0, thresholdNum));

  return (
    <div className="space-y-3">
      {subjects.map((subj) => {
        const avg = subj.avgScorePercent !== null ? Number(subj.avgScorePercent) : null;
        const barWidth = avg !== null ? Math.min(100, Math.max(0, avg)) : 0;
        const barColor = subj.isWeak ? "bg-[#d14343]" : "bg-[#0f7c86]";
        return (
          <div key={subj.subjectId} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2">
                <b className="text-slate-800">{subj.subjectName}</b>
                {subj.isWeak && <span className="an-badge an-badge-danger">Weak</span>}
                {!subj.isWeak && avg !== null && <span className="an-badge an-badge-ok">On track</span>}
              </div>
              <span className="text-xs text-slate-600 tabular-nums">
                Score: <b>{fmtPct(subj.avgScorePercent)}</b> · Pass: {fmtPct(subj.passRatePercent)} (
                {subj.passedCount}/{subj.assessedCount})
                {subj.avgVideoCompletionPercent !== null && (
                  <> · Video eng.: {subj.avgVideoCompletionPercent}%</>
                )}
              </span>
            </div>
            <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-100">
              {avg !== null && (
                <div
                  className={`h-full rounded-full transition-all ${barColor}`}
                  style={{ width: `${String(barWidth)}%` }}
                  aria-label={`${subj.subjectName} average ${String(avg)}%`}
                />
              )}
              <div
                className="absolute inset-y-0 w-0.5 bg-slate-800/70"
                style={{ left: `${String(clampedThr)}%` }}
                title={`Strict pass threshold: >${String(thresholdNum)}%`}
              />
            </div>
          </div>
        );
      })}
      <p className="text-xs text-slate-500">
        Vertical marker indicates the school&apos;s strict &gt;{thresholdNum}% threshold. Video engagement is
        shown separately and never counted as mastery.
      </p>
    </div>
  );
}

function PredictionTrendChart({
  prediction,
  thresholdNum,
}: {
  prediction: PredictionData;
  thresholdNum: number;
}) {
  const pts = prediction.historicalPoints;
  const width = 560;
  const height = 210;
  const padL = 42;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yOf = (pct: number) => padT + ((100 - Math.min(100, Math.max(0, pct))) / 100) * plotH;
  const totalSlots = pts.length + (prediction.projectedNextScorePercent !== null ? 1 : 0);
  const xOf = (idx: number) => (totalSlots <= 1 ? padL + plotW / 2 : padL + (idx / (totalSlots - 1)) * plotW);

  const histPath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(p.percent).toFixed(1)}`).join(" ");
  const lastHist = pts[pts.length - 1];
  const projVal = prediction.projectedNextScorePercent;
  const projX = xOf(pts.length);

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        className="w-full max-w-2xl"
        role="img"
        aria-label="Historical score trend and linear projection chart"
      >
        <title>Historical score trend and advisory projection</title>
        {[0, 25, 50, 75, 100].map((tick) => (
          <g key={tick}>
            <line x1={padL} y1={yOf(tick)} x2={width - padR} y2={yOf(tick)} stroke="#e8edf2" strokeWidth="1" />
            <text x={padL - 8} y={yOf(tick) + 4} textAnchor="end" className="fill-[#64748b] text-[10px]">
              {tick}%
            </text>
          </g>
        ))}
        {/* Threshold line */}
        <line
          x1={padL}
          y1={yOf(thresholdNum)}
          x2={width - padR}
          y2={yOf(thresholdNum)}
          stroke="#e58a12"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
        <text x={width - padR} y={yOf(thresholdNum) - 5} textAnchor="end" className="fill-[#b86d0a] text-[10px] font-semibold">
          &gt;{thresholdNum}% pass
        </text>
        {/* Confidence band on projection */}
        {prediction.confidenceBand && projVal !== null && pts.length > 0 && (
          <polygon
            points={`${String(xOf(pts.length - 1))},${String(yOf(lastHist.percent))} ${String(projX)},${String(yOf(prediction.confidenceBand.upper))} ${String(projX)},${String(yOf(prediction.confidenceBand.lower))}`}
            fill="#0f7c86"
            fillOpacity="0.14"
          />
        )}
        {/* Historical line */}
        {pts.length > 1 && <path d={histPath} fill="none" stroke="#0f7c86" strokeWidth="2.5" />}
        {/* Projection dashed segment */}
        {pts.length > 0 && projVal !== null && (
          <line
            x1={xOf(pts.length - 1)}
            y1={yOf(lastHist.percent)}
            x2={projX}
            y2={yOf(projVal)}
            stroke="#5b7cf0"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
        )}
        {pts.map((p, i) => (
          <g key={`${p.dateIso}-${String(i)}`}>
            <circle cx={xOf(i)} cy={yOf(p.percent)} r="4.5" fill="#0f7c86">
              <title>
                {p.label} ({p.dateIso.slice(0, 10)}): {p.percent}%
              </title>
            </circle>
            {(i === 0 || i === pts.length - 1 || pts.length <= 6) && (
              <text x={xOf(i)} y={height - 10} textAnchor="middle" className="fill-[#64748b] text-[10px]">
                {p.dateIso.slice(5, 10)}
              </text>
            )}
          </g>
        ))}
        {projVal !== null && (
          <g>
            <circle cx={projX} cy={yOf(projVal)} r="5.5" fill="#5b7cf0" stroke="#fff" strokeWidth="2">
              <title>Projected next (+7d): {projVal}% (advisory)</title>
            </circle>
            <text x={projX} y={height - 10} textAnchor="middle" className="fill-[#4a3fc4] text-[10px] font-semibold">
              +7d est.
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

export function AnalyticsDashboard({ data }: { data: Dashboard }) {
  const isSuperAdmin = data.roles.includes("SUPER_ADMIN");
  const isTeacherOnly =
    data.roles.includes("TEACHER") &&
    !data.roles.includes("COORDINATOR") &&
    !data.roles.includes("SCHOOL_ADMIN") &&
    !isSuperAdmin;

  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [schoolId, setSchoolId] = useState<string>("");
  const [syllabusVersionId, setSyllabusVersionId] = useState<string>("");
  const [subjectId, setSubjectId] = useState<string>("");
  const [sectionId, setSectionId] = useState<string>("");
  const [studentUserId, setStudentUserId] = useState<string>("");

  const [payload, setPayload] = useState<PerformanceAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [topicFilter, setTopicFilter] = useState<"ALL" | "WEAK" | "CRITICAL">("ALL");
  const [topicSearch, setTopicSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  useEffect(() => {
    if (!isSuperAdmin || data.school) return;
    let active = true;
    request<{ schools: SchoolOption[] }>("/platform/schools")
      .then((res) => {
        if (!active) return;
        setSchools(res.schools);
        const firstSchool = res.schools[0] as SchoolOption | undefined;
        if (firstSchool) setSchoolId((prev) => prev || firstSchool.id);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Failed to load schools");
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin, data.school]);

  const loadAnalytics = useCallback(async () => {
    if (isSuperAdmin && !data.school && !schoolId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (schoolId) params.set("schoolId", schoolId);
    if (syllabusVersionId) params.set("syllabusVersionId", syllabusVersionId);
    if (subjectId) params.set("subjectId", subjectId);
    if (sectionId) params.set("sectionId", sectionId);
    if (studentUserId) params.set("studentUserId", studentUserId);
    const qs = params.toString();
    try {
      const result = await request<PerformanceAnalyticsPayload>(
        `/analytics/performance${qs ? `?${qs}` : ""}`,
      );
      setPayload(result);
    } catch (e) {
      setError((e as Error).message);
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, data.school, schoolId, syllabusVersionId, subjectId, sectionId, studentUserId]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const filteredTopics = useMemo(() => {
    if (!payload) return [];
    const q = topicSearch.trim().toLowerCase();
    return payload.topicPerformance.filter((t) => {
      if (topicFilter === "WEAK" && !t.isWeak) return false;
      if (topicFilter === "CRITICAL" && t.severity !== "CRITICAL") return false;
      if (q && !`${t.topicTitle} ${t.chapterTitle} ${t.subjectName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [payload, topicFilter, topicSearch]);

  const filteredStudents = useMemo(() => {
    if (!payload) return [];
    const q = studentSearch.trim().toLowerCase();
    return payload.students.filter(
      (s) => !q || `${s.fullName} ${s.sectionNames.join(" ")}`.toLowerCase().includes(q),
    );
  }, [payload, studentSearch]);

  function resetFilters() {
    setSyllabusVersionId("");
    setSubjectId("");
    setSectionId("");
    setStudentUserId("");
    setTopicFilter("ALL");
    setTopicSearch("");
    setStudentSearch("");
  }

  const thresholdNum = payload ? Number(payload.scope.policy.thresholdPercent) : 70;
  const activeStudent = payload?.filterOptions.students.find((s) => s.id === studentUserId);

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <section className="card space-y-3" aria-label="Analytics filters">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold">AI Performance Analytics</h2>
            <p className="text-xs text-slate-500">
              {isTeacherOnly
                ? "Scoped strictly to your active section and subject allocations."
                : "School-scoped performance overview across assessments, attendance, and learning progress."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ws-secondary" onClick={resetFilters}>
              Reset filters
            </button>
            <button type="button" className="btn" onClick={() => void loadAnalytics()} disabled={loading}>
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>

        <div className="ws-form-grid">
          {isSuperAdmin && !data.school && (
            <label className="ws-field">
              School
              <select
                className="field"
                value={schoolId}
                onChange={(e) => {
                  setSchoolId(e.target.value);
                  setSectionId("");
                  setSubjectId("");
                  setStudentUserId("");
                }}
              >
                <option value="">Select school…</option>
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="ws-field">
            Section
            <select
              className="field"
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value);
                setStudentUserId("");
              }}
            >
              <option value="">All authorized sections</option>
              {(payload?.filterOptions.sections ?? []).map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.name}
                </option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            Subject
            <select
              className="field"
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setSyllabusVersionId("");
              }}
            >
              <option value="">All authorized subjects</option>
              {(payload?.filterOptions.subjects ?? []).map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.name}
                </option>
              ))}
            </select>
          </label>
          <label className="ws-field">
            Syllabus
            <select
              className="field"
              value={syllabusVersionId}
              onChange={(e) => {
                setSyllabusVersionId(e.target.value);
              }}
            >
              <option value="">All syllabi</option>
              {(payload?.filterOptions.syllabi ?? [])
                .filter((s) => !subjectId || s.subjectId === subjectId)
                .map((syl) => (
                  <option key={syl.id} value={syl.id}>
                    {syl.title}
                  </option>
                ))}
            </select>
          </label>
          <label className="ws-field">
            Student
            <select
              className="field"
              value={studentUserId}
              onChange={(e) => {
                setStudentUserId(e.target.value);
              }}
            >
              <option value="">All authorized students</option>
              {(payload?.filterOptions.students ?? []).map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <ErrorText text={error} />
      {loading && <Loading />}

      {!loading && !error && payload && (
        <>
          {/* Policy & Integrity Notice */}
          <div className="an-policy-bar">
            <div className="flex flex-wrap items-center gap-2">
              <span className="ws-chip">Role: {humanize(payload.scope.role)}</span>
              <span className="ws-chip">
                Strict pass: &gt;{payload.scope.policy.thresholdPercent}% (never rounded)
              </span>
              <span className="ws-chip">Attempt policy: {humanize(payload.scope.policy.attemptPolicy)}</span>
              <span className="ws-chip">
                {payload.scope.studentCount} student{payload.scope.studentCount === 1 ? "" : "s"} ·{" "}
                {payload.scope.sectionCount} section{payload.scope.sectionCount === 1 ? "" : "s"} ·{" "}
                {payload.scope.subjectCount} subject{payload.scope.subjectCount === 1 ? "" : "s"}
              </span>
              {activeStudent && (
                <button
                  type="button"
                  className="an-badge an-badge-info cursor-pointer"
                  onClick={() => {
                    setStudentUserId("");
                  }}
                >
                  Student: {activeStudent.fullName} ×
                </button>
              )}
            </div>
            <p className="text-xs text-teal-900">
              {payload.learningProgress.note} AI insights and revision suggestions require human review.
            </p>
          </div>

          {payload.scope.studentCount === 0 && (
            <section className="card">
              <Empty
                text={
                  isTeacherOnly
                    ? "No active students are currently allocated to your sections and subjects. Ask your coordinator or school admin to confirm teacher allocations."
                    : "No active enrolled students found for the selected school and filters."
                }
              />
            </section>
          )}

          {/* KPI Cards */}
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" aria-label="Key performance indicators">
            <article className="an-kpi">
              <span className="an-kpi-label">Avg. Assessment Score</span>
              <strong className="an-kpi-value">{fmtPct(payload.kpis.averageScorePercent)}</strong>
              <span className="an-kpi-sub">{payload.kpis.totalEvaluations} finalized evals</span>
            </article>
            <article className="an-kpi">
              <span className="an-kpi-label">Strict Pass Rate</span>
              <strong className="an-kpi-value">{fmtPct(payload.kpis.strictPassRatePercent)}</strong>
              <span className="an-kpi-sub">
                {payload.kpis.passedCount} passed · {payload.kpis.belowThresholdCount} ≤{payload.scope.policy.thresholdPercent}%
                {(payload.kpis.pendingTeacherSelectionCount ?? 0) > 0 && (
                  <> · {String(payload.kpis.pendingTeacherSelectionCount)} awaiting selection</>
                )}
              </span>
            </article>
            <article className="an-kpi">
              <span className="an-kpi-label">Attendance Rate</span>
              <strong className="an-kpi-value">{fmtPct(payload.kpis.attendanceRatePercent)}</strong>
              <span className="an-kpi-sub">
                {payload.attendanceBreakdown.sessionsCount} session
                {payload.attendanceBreakdown.sessionsCount === 1 ? "" : "s"}
              </span>
            </article>
            <article className="an-kpi">
              <span className="an-kpi-label">Weak Topics</span>
              <strong className={`an-kpi-value ${payload.weakTopics.length > 0 ? "text-[#b91c1c]" : ""}`}>
                {payload.weakTopics.length}
              </strong>
              <span className="an-kpi-sub">
                {payload.weakSubjects.length} weak subject{payload.weakSubjects.length === 1 ? "" : "s"}
              </span>
            </article>
            <article className="an-kpi">
              <span className="an-kpi-label">Exam Average</span>
              <strong className="an-kpi-value">{fmtPct(payload.kpis.examSessionAvgPercent)}</strong>
              <span className="an-kpi-sub">
                {payload.examSummary.totalSubmittedSessions} submitted exam
                {payload.examSummary.totalSubmittedSessions === 1 ? "" : "s"}
              </span>
            </article>
            <article className="an-kpi">
              <span className="an-kpi-label">Active Interventions</span>
              <strong className="an-kpi-value">{payload.kpis.activeInterventionsCount}</strong>
              <span className="an-kpi-sub">
                <a href="#module/interventions" className="ws-link text-xs">
                  Manage plans →
                </a>
              </span>
            </article>
          </section>

          {/* Charts Row 1 */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold">Score Distribution</h3>
                <span className="ws-chip">Strict &gt;{payload.scope.policy.thresholdPercent}%</span>
              </div>
              <ScoreDistributionChart
                buckets={payload.scoreDistribution}
                threshold={payload.scope.policy.thresholdPercent}
              />
            </section>

            <section className="card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold">Attendance Overview</h3>
                <span className="ws-chip">{payload.attendanceBreakdown.total} records</span>
              </div>
              <AttendanceDonut
                present={payload.attendanceBreakdown.present}
                late={payload.attendanceBreakdown.late}
                absent={payload.attendanceBreakdown.absent}
                excused={payload.attendanceBreakdown.excused}
                ratePercent={payload.attendanceBreakdown.ratePercent}
              />
              {payload.attendanceBreakdown.byDate.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-semibold text-slate-600">Recent session attendance rates</p>
                  <div className="flex h-16 items-end gap-1" role="img" aria-label="Daily attendance trend bars">
                    {payload.attendanceBreakdown.byDate.map((day) => {
                      const pct = day.ratePercent !== null ? Number(day.ratePercent) : 0;
                      return (
                        <div
                          key={day.date}
                          className="flex flex-1 flex-col items-center gap-0.5"
                          title={`${day.date}: ${day.ratePercent ?? "0"}% (${String(day.present + day.late)}/${String(day.total)})`}
                        >
                          <div
                            className={`w-full rounded-t ${pct < 75 ? "bg-[#d14343]" : "bg-[#0f7c86]"}`}
                            style={{ height: `${String(Math.max(4, Math.round((pct / 100) * 44)))}px` }}
                          />
                          <span className="hidden text-[9px] text-slate-400 sm:inline">{day.date.slice(8)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Charts Row 2: Subject Performance + Learning Progress */}
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card space-y-3 lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold">Subject Performance Comparison</h3>
                <span className="ws-chip">{payload.subjectPerformance.length} subjects</span>
              </div>
              <SubjectComparisonChart subjects={payload.subjectPerformance} thresholdNum={thresholdNum} />
            </section>

            <section className="card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold">Learning Progress</h3>
                <span className="an-badge an-badge-info">Engagement only</span>
              </div>
              <dl className="ws-details">
                <div>
                  <dt>Topics accessed</dt>
                  <dd className="font-semibold tabular-nums">{payload.learningProgress.topicsAccessed}</dd>
                </div>
                <div>
                  <dt>Notes viewed</dt>
                  <dd className="font-semibold tabular-nums">{payload.learningProgress.notesViewedCount}</dd>
                </div>
                <div>
                  <dt>Topic videos finished</dt>
                  <dd className="font-semibold tabular-nums">{payload.learningProgress.videoCompletedCount}</dd>
                </div>
                <div>
                  <dt>Avg. video classroom</dt>
                  <dd className="font-semibold tabular-nums">
                    {fmtPct(payload.learningProgress.avgVideoCompletionPercent)} (
                    {payload.learningProgress.videosCompleted}/{payload.learningProgress.videosTracked})
                  </dd>
                </div>
                <div>
                  <dt>Avg. library reading</dt>
                  <dd className="font-semibold tabular-nums">
                    {fmtPct(payload.learningProgress.avgMaterialCompletionPercent)} (
                    {payload.learningProgress.materialsTracked} tracked)
                  </dd>
                </div>
                <div>
                  <dt>Course completions</dt>
                  <dd className="font-semibold tabular-nums">
                    {payload.learningProgress.coursesCompleted}/{payload.learningProgress.coursesTracked}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500">
                Video/reading completion never satisfies strict assessment mastery.
              </p>
            </section>
          </div>

          {/* Prediction Panel */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold">Performance Prediction</h3>
              <span className={payload.prediction.available ? "an-badge an-badge-info" : "an-badge an-badge-warn"}>
                {payload.prediction.available ? "Advisory Linear Trend" : "Prediction Unavailable"}
              </span>
            </div>

            {!payload.prediction.available ? (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-semibold text-amber-900">
                  {payload.prediction.reason ?? "Insufficient historical data for a reliable projection."}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-amber-900">
                      <span>Finalized evaluations</span>
                      <b className="tabular-nums">
                        {payload.prediction.dataPointsCount}/{payload.prediction.minRequiredDataPoints}
                      </b>
                    </div>
                    <progress
                      className="w-full accent-amber-600"
                      max={payload.prediction.minRequiredDataPoints}
                      value={Math.min(payload.prediction.dataPointsCount, payload.prediction.minRequiredDataPoints)}
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-amber-900">
                      <span>Distinct calendar dates</span>
                      <b className="tabular-nums">
                        {payload.prediction.distinctDatesCount}/{payload.prediction.minRequiredDistinctDates}
                      </b>
                    </div>
                    <progress
                      className="w-full accent-amber-600"
                      max={payload.prediction.minRequiredDistinctDates}
                      value={Math.min(payload.prediction.distinctDatesCount, payload.prediction.minRequiredDistinctDates)}
                    />
                  </div>
                </div>
                <p className="text-xs text-amber-800">{payload.prediction.disclaimer}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="an-kpi">
                    <span className="an-kpi-label">Projected Next (+7d)</span>
                    <strong className="an-kpi-value">{fmtPct(payload.prediction.projectedNextScorePercent)}</strong>
                    <span className="an-kpi-sub">
                      {payload.prediction.projectedAboveThreshold
                        ? `Above >${String(thresholdNum)}% threshold`
                        : `At or below ${String(thresholdNum)}%`}
                    </span>
                  </div>
                  <div className="an-kpi">
                    <span className="an-kpi-label">Trend Direction</span>
                    <strong className="an-kpi-value text-base">
                      {payload.prediction.trendDirection ? humanize(payload.prediction.trendDirection) : "—"}
                    </strong>
                    <span className="an-kpi-sub">
                      {payload.prediction.trendSlopePerWeek !== null
                        ? `${payload.prediction.trendSlopePerWeek > 0 ? "+" : ""}${String(payload.prediction.trendSlopePerWeek)}% / week`
                        : "—"}
                    </span>
                  </div>
                  <div className="an-kpi">
                    <span className="an-kpi-label">Uncertainty Band</span>
                    <strong className="an-kpi-value text-base tabular-nums">
                      {payload.prediction.confidenceBand
                        ? `${String(payload.prediction.confidenceBand.lower)}% – ${String(payload.prediction.confidenceBand.upper)}%`
                        : "—"}
                    </strong>
                    <span className="an-kpi-sub">Based on residual error</span>
                  </div>
                  <div className="an-kpi">
                    <span className="an-kpi-label">Historical Sample</span>
                    <strong className="an-kpi-value text-base tabular-nums">
                      {payload.prediction.dataPointsCount} evals
                    </strong>
                    <span className="an-kpi-sub">{payload.prediction.distinctDatesCount} distinct dates</span>
                  </div>
                </div>
                <PredictionTrendChart prediction={payload.prediction} thresholdNum={thresholdNum} />
                <p className="text-xs text-slate-500">{payload.prediction.disclaimer}</p>
              </div>
            )}
          </section>

          {/* Topic-Wise Performance Table */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold">Topic-Wise Performance Summary</h3>
              <div className="flex flex-wrap gap-2">
                {(["ALL", "WEAK", "CRITICAL"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={topicFilter === mode ? "btn" : "ws-secondary"}
                    onClick={() => {
                      setTopicFilter(mode);
                    }}
                  >
                    {mode === "ALL" ? "All topics" : mode === "WEAK" ? "Weak only" : "Critical"}
                  </button>
                ))}
                <input
                  className="field mt-0 max-w-xs"
                  type="search"
                  placeholder="Search topic or subject"
                  aria-label="Search topic or subject"
                  value={topicSearch}
                  onChange={(e) => {
                    setTopicSearch(e.target.value);
                  }}
                />
              </div>
            </div>
            {!filteredTopics.length ? (
              <Empty text="No evaluated topics match the current filter." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b-2 border-[#0f7c86] text-xs uppercase text-slate-600">
                      <th className="p-2">Topic</th>
                      <th className="p-2">Subject</th>
                      <th className="p-2">Evaluated</th>
                      <th className="p-2">Passed (&gt;{payload.scope.policy.thresholdPercent}%)</th>
                      <th className="p-2">Below</th>
                      <th className="p-2">Avg. Score</th>
                      <th className="p-2">Engagement</th>
                      <th className="p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTopics.map((t) => (
                      <tr key={`${t.syllabusVersionId}:${t.topicKey}`} className="border-b border-slate-100 hover:bg-[#e3f4f5]/40">
                        <td className="p-2">
                          <b className="block text-slate-800">{t.topicTitle}</b>
                          <span className="text-xs text-slate-500">{t.chapterTitle}</span>
                        </td>
                        <td className="p-2">{t.subjectName}</td>
                        <td className="p-2 tabular-nums">{t.assessedCount}</td>
                        <td className="p-2 tabular-nums text-teal-800">{t.passedCount}</td>
                        <td className="p-2 tabular-nums text-[#b91c1c]">{t.belowThresholdCount}</td>
                        <td className="p-2 font-semibold tabular-nums">{fmtPct(t.avgScorePercent)}</td>
                        <td className="p-2 text-xs text-slate-600 tabular-nums">
                          {t.notesViewedCount} notes · {t.videoCompletionCount} videos
                        </td>
                        <td className="p-2">
                          <span
                            className={`an-badge ${
                              t.severity === "CRITICAL"
                                ? "an-badge-danger"
                                : t.severity === "NEEDS_ATTENTION"
                                  ? "an-badge-warn"
                                  : "an-badge-ok"
                            }`}
                          >
                            {humanize(t.severity)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Personalized Revision Suggestions */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold">Personalized Revision Suggestions</h3>
                <p className="text-xs text-slate-500">
                  Generated strictly from real weak-topic data and published learning content. Drafts are never
                  auto-published to students without teacher review.
                </p>
              </div>
              <span className="an-badge an-badge-warn">Draft Advisory · Human Review Required</span>
            </div>

            {!payload.revisionSuggestions.length ? (
              <Empty text="No weak topics currently flagged for revision suggestions in this scope." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {payload.revisionSuggestions.map((s) => (
                  <article key={s.topicKey} className="an-suggestion space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-slate-900">{s.topicTitle}</h4>
                        <p className="text-xs text-slate-500">
                          {s.subjectName} · {s.chapterTitle}
                        </p>
                      </div>
                      <span
                        className={`an-badge ${s.priority === "HIGH" ? "an-badge-danger" : "an-badge-warn"}`}
                      >
                        {s.priority} priority
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{s.evidence}</p>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                      {s.suggestedActions.map((act, idx) => (
                        <li key={idx}>{act}</li>
                      ))}
                    </ul>
                    {s.recommendedResources.length > 0 ? (
                      <div className="border-t border-slate-100 pt-2">
                        <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                          Linked published resources
                        </p>
                        <ul className="space-y-1 text-xs">
                          {s.recommendedResources.map((res) => {
                            const href = safeLink(res.url);
                            return (
                              <li key={`${res.sourceType}-${res.id}`} className="flex items-center gap-2">
                                <span className="ws-chip">{humanize(res.sourceType)}</span>
                                {href ? (
                                  <a href={href} target="_blank" rel="noreferrer" className="ws-link">
                                    {res.title}
                                  </a>
                                ) : (
                                  <span>{res.title}</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : (
                      <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                        Resource gap: no published lesson, video, or study material is linked yet.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        Status: Draft Advisory (Review before sharing)
                      </span>
                      <a href="#module/interventions" className="ws-link text-xs">
                        Create intervention →
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Online Examination Weak Topics */}
          {payload.examSummary.weakTopics.length > 0 && (
            <section className="card space-y-2">
              <h3 className="font-display text-base font-semibold">
                Online Examination Weak Topics ({payload.examSummary.totalSubmittedSessions} sessions)
              </h3>
              <div className="flex flex-wrap gap-2">
                {payload.examSummary.weakTopics.map((wt) => (
                  <span key={wt.topic} className="an-badge an-badge-danger">
                    {wt.topic} ({wt.count})
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Authorized Students Breakdown */}
          <section className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold">Authorized Student Breakdown</h3>
              <input
                className="field mt-0 max-w-xs"
                type="search"
                placeholder="Search student or section"
                aria-label="Search student or section"
                value={studentSearch}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                }}
              />
            </div>
            {!filteredStudents.length ? (
              <Empty text="No authorized students match the search." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b-2 border-[#0f7c86] text-xs uppercase text-slate-600">
                      <th className="p-2">Student</th>
                      <th className="p-2">Section(s)</th>
                      <th className="p-2">Avg. Score</th>
                      <th className="p-2">Passed / Below</th>
                      <th className="p-2">Attendance</th>
                      <th className="p-2">Topics Accessed</th>
                      <th className="p-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStudents.map((stu) => (
                      <tr key={stu.studentUserId} className="border-b border-slate-100 hover:bg-[#e3f4f5]/40">
                        <td className="p-2">
                          <b className="text-slate-800">{stu.fullName}</b>
                          {stu.needsAttention && (
                            <span className="an-badge an-badge-danger ml-2">Needs attention</span>
                          )}
                        </td>
                        <td className="p-2">{stu.sectionNames.join(", ") || "—"}</td>
                        <td className="p-2 font-semibold tabular-nums">{fmtPct(stu.avgScorePercent)}</td>
                        <td className="p-2 tabular-nums">
                          {stu.passedCount} / {stu.belowThresholdCount}
                        </td>
                        <td className="p-2 tabular-nums">{fmtPct(stu.attendanceRatePercent)}</td>
                        <td className="p-2 tabular-nums">{stu.topicsAccessed}</td>
                        <td className="p-2">
                          <button
                            type="button"
                            className="ws-link text-xs"
                            onClick={() => {
                              setStudentUserId(stu.studentUserId);
                            }}
                          >
                            {studentUserId === stu.studentUserId ? "Selected" : "Inspect"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
