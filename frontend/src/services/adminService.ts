import { api } from './api';
import type { ApiResponse, Role, UserProfile } from '../types/auth';
import type { PaginatedResult } from './dashboardService';

export type InvitationStatus = 'pending' | 'accepted' | 'expired' | 'cancelled';

export interface FacultyAssignmentInput {
  sectionId: string;
  subjectId: string;
  academicYearId: string;
}

export interface InvitationRecord {
  id: string;
  schoolId: string | null;
  school?: { id: string; name: string; code: string } | null;
  email: string;
  fullName: string;
  role: Role;
  phone: string | null;
  sectionId: string | null;
  academicYearId: string | null;
  admissionNo: string | null;
  rollNumber: string | null;
  employeeCode: string | null;
  qualification: string | null;
  facultyAssignments: FacultyAssignmentInput[];
  linkedStudentIds: string[];
  status: InvitationStatus;
  deliveryStatus: string;
  resendCount: number;
  expiresAt: string;
  lastSentAt: string;
  acceptedAt: string | null;
  cancelledAt: string | null;
  invitedBy?: { id: string; fullName: string; email: string } | null;
  createdUserId: string | null;
  createdAt: string;
}

export interface CreateInvitationPayload {
  email: string;
  fullName: string;
  role: Role;
  schoolId?: string | null;
  phone?: string | null;
  sectionId?: string | null;
  academicYearId?: string | null;
  admissionNo?: string | null;
  rollNumber?: string | null;
  guardianContact?: string | null;
  employeeCode?: string | null;
  qualification?: string | null;
  facultyAssignments?: FacultyAssignmentInput[];
  linkedStudentIds?: string[];
  ttlHours?: number;
}

export interface ParentLinkRecord {
  id: string;
  parentId: string;
  studentId: string;
  relationship: string;
  createdAt: string;
  parent: { id: string; fullName: string; email: string; isActive: boolean; schoolId: string | null };
  student: {
    id: string;
    admissionNo: string;
    rollNumber: string | null;
    schoolId: string;
    user: { id: string; fullName: string; email: string; isActive: boolean };
    section?: { id: string; name: string; classRoom?: { id: string; name: string } | null } | null;
  };
}

export interface AcademicYearItem {
  id: string;
  schoolId: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface ClassRoomItem {
  id: string;
  schoolId: string;
  gradeLevelId: string;
  academicYearId: string;
  name: string;
  gradeLevel?: { id: string; gradeNumber: number; name: string };
  academicYear?: { id: string; name: string; isCurrent: boolean };
  sections?: SectionItem[];
  _count?: { sections: number };
}

export interface SectionItem {
  id: string;
  classRoomId: string;
  name: string;
  classTeacherId: string | null;
  classRoom?: { id: string; name: string; gradeLevelId: string; academicYearId: string };
  classTeacher?: { id: string; fullName: string; email: string } | null;
  _count?: { students: number };
}

export interface SubjectItem {
  id: string;
  schoolId: string | null;
  gradeLevelId: string;
  code: string;
  name: string;
  curriculumVersion?: string | null;
  isArchived?: boolean;
  isActive?: boolean;
  effectiveIsActive?: boolean;
  gradeLevel?: { id: string; gradeNumber: number; name: string; boardId: string };
  _count?: { chapters: number };
}

export interface ChapterItem {
  id: string;
  subjectId: string;
  title: string;
  description?: string | null;
  orderIndex: number;
  isArchived?: boolean;
  _count?: { topics: number };
}

export interface TopicItem {
  id: string;
  chapterId: string;
  title: string;
  summary?: string | null;
  orderIndex: number;
  learningObjectives?: string[];
  isArchived?: boolean;
}

export interface CurriculumVersionItem {
  id: string;
  boardId: string;
  gradeLevelId: string;
  schoolId: string | null;
  versionLabel: string;
  notes: string | null;
  isActive: boolean;
  publishedAt: string | null;
  createdAt: string;
  board?: { id: string; name: string; code: string };
  gradeLevel?: { id: string; gradeNumber: number; name: string };
}

export interface TeacherAssignmentItem {
  id: string;
  teacherId: string;
  sectionId: string;
  subjectId: string;
  academicYearId: string;
  teacher?: { id: string; employeeCode: string; user: { id: string; fullName: string; email: string } };
  section?: { id: string; name: string; classRoom?: { id: string; name: string } };
  subject?: { id: string; name: string; code: string };
  academicYear?: { id: string; name: string };
}

export interface ImportJobRecord {
  id: string;
  schoolId: string | null;
  importType: 'curriculum' | 'students' | 'teachers' | 'parents';
  format: string;
  fileName: string | null;
  status: string;
  totalRows: number;
  validRows: number;
  createdCount: number;
  skippedCount: number;
  errorCount: number;
  createdAt: string;
  errors?: Array<{ row?: number; field?: string; code?: string; message: string }>;
}

export interface ImportPreviewResult {
  jobId?: string;
  valid: boolean;
  totalRows: number;
  validRows: number;
  wouldCreate?: number;
  wouldSkip?: number;
  createdCount?: number;
  skippedCount?: number;
  errorCount?: number;
  activationTokensQueued?: number;
  errors: Array<{ row?: number; field?: string; code?: string; message: string }>;
}

export interface StudyMaterialRecord {
  id: string;
  title: string;
  type: string;
  status: 'draft' | 'published' | 'archived';
  url: string | null;
  storedFileId: string | null;
  description: string | null;
  publishedAt: string | null;
  createdAt: string;
  topic?: {
    id: string;
    title: string;
    chapter?: { id: string; title: string; subject?: { id: string; name: string; code: string } };
  };
}

export interface AiVideoRecord {
  id: string;
  title: string;
  status: 'draft' | 'approved' | 'published' | 'rejected';
  jobStatus: string;
  videoUrl: string | null;
  scriptApproved: boolean;
  reviewNotes: string | null;
  errorMessage: string | null;
  createdAt: string;
  topic?: { id: string; title: string };
}

export interface LiveClassRecord {
  id: string;
  sectionId: string;
  subjectId: string;
  teacherId: string;
  title: string;
  meetingUrl: string;
  scheduledStart: string;
  scheduledEnd: string;
  section?: { id: string; name: string; classRoom?: { name: string } };
  subject?: { id: string; name: string; code: string };
  teacher?: { id: string; user?: { fullName: string } };
}

export interface AssessmentRecord {
  id: string;
  title: string;
  type: string;
  totalMarks: number;
  durationMinutes: number;
  isPublished: boolean;
  resultsPublished: boolean;
  scheduledAt: string | null;
  endsAt: string | null;
  maxAttempts: number;
  subject?: { id: string; name: string; code: string };
  section?: { id: string; name: string } | null;
  _count?: { questions: number; attempts: number };
}

export interface QuestionBankRecord {
  id: string;
  questionType: string;
  prompt: string;
  marks: number;
  difficulty: string;
  tags: string[];
  isArchived: boolean;
  subject?: { id: string; name: string; code: string };
}

export interface AssignmentRecord {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  maxMarks: number;
  sectionId: string;
  subjectId: string;
  subject?: { id: string; name: string; code: string };
  section?: { id: string; name: string; classRoom?: { name: string } };
  _count?: { submissions: number };
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  body: string;
  targetRole: Role | null;
  sectionId: string | null;
  createdAt: string;
  author?: { id: string; fullName: string; role: Role };
  section?: { id: string; name: string; classRoom?: { name: string } } | null;
}

export interface HolidayRecord {
  id: string;
  academicYearId: string;
  title: string;
  date: string;
  description: string | null;
}

export interface CalendarEventRecord {
  id: string;
  academicYearId: string;
  title: string;
  eventType: 'exam' | 'event' | 'meeting' | 'deadline';
  startDate: string;
  endDate: string;
  description: string | null;
}

export interface TimetableSlotRecord {
  id: string;
  sectionId: string;
  subjectId: string;
  teacherId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string | null;
  section?: { id: string; name: string; classRoom?: { name: string } };
  subject?: { id: string; name: string; code: string };
  teacher?: { id: string; user?: { fullName: string } };
}

export interface AttendanceRecordItem {
  id: string;
  date: string;
  status: string;
  remarks: string | null;
  student?: { id: string; admissionNo: string; user?: { fullName: string } };
  teacher?: { id: string; employeeCode: string; user?: { fullName: string } };
  section?: { id: string; name: string };
}

export const adminService = {
  // Invitations
  async listInvitations(params?: {
    schoolId?: string;
    role?: Role;
    status?: InvitationStatus;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<InvitationRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<InvitationRecord>>>('/invitations', { params });
    return res.data.data;
  },
  async createInvitation(payload: CreateInvitationPayload): Promise<InvitationRecord> {
    const res = await api.post<ApiResponse<InvitationRecord>>('/invitations', payload);
    return res.data.data;
  },
  async bulkCreateInvitations(payload: {
    schoolId?: string | null;
    previewOnly?: boolean;
    ttlHours?: number;
    invitations: CreateInvitationPayload[];
  }): Promise<{
    valid?: boolean;
    totalRows?: number;
    validRows?: number;
    errorCount?: number;
    errors?: Array<{ row: number; email: string; field: string; message: string }>;
    createdCount?: number;
    deliverySummary?: { sent: number; skipped: number; failed: number };
    invitations?: InvitationRecord[];
  }> {
    const res = await api.post<ApiResponse<Record<string, unknown>>>('/invitations/bulk', payload);
    return res.data.data as never;
  },
  async resendInvitation(id: string, ttlHours = 72): Promise<InvitationRecord> {
    const res = await api.post<ApiResponse<InvitationRecord>>(`/invitations/${id}/resend`, { ttlHours });
    return res.data.data;
  },
  async cancelInvitation(id: string): Promise<InvitationRecord> {
    const res = await api.post<ApiResponse<InvitationRecord>>(`/invitations/${id}/cancel`, {});
    return res.data.data;
  },
  async verifyInvitation(token: string): Promise<{
    email: string;
    fullName: string;
    role: Role;
    schoolName: string | null;
    expiresAt: string;
  }> {
    const res = await api.get<
      ApiResponse<{ email: string; fullName: string; role: Role; schoolName: string | null; expiresAt: string }>
    >('/invitations/verify', { params: { token } });
    return res.data.data;
  },
  async acceptInvitation(payload: { token: string; password: string; fullName?: string; phone?: string }): Promise<UserProfile> {
    const res = await api.post<ApiResponse<UserProfile>>('/invitations/accept', payload);
    return res.data.data;
  },

  // Parent Links
  async listParentLinks(params?: {
    schoolId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<ParentLinkRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<ParentLinkRecord>>>('/users/parent-links', { params });
    return res.data.data;
  },
  async createParentLink(payload: { schoolId: string; parentId: string; studentId: string; relationship: string }) {
    const res = await api.post<ApiResponse<unknown>>('/users/parent-links', payload);
    return res.data.data;
  },
  async deleteParentLink(id: string, schoolId?: string) {
    await api.delete(`/users/parent-links/${id}`, { params: schoolId ? { schoolId } : undefined });
  },

  // Academics
  async listYears(schoolId: string): Promise<AcademicYearItem[]> {
    const res = await api.get<ApiResponse<AcademicYearItem[]>>('/academics/years', { params: { schoolId } });
    return res.data.data;
  },
  async createYear(payload: { schoolId: string; name: string; startDate: string; endDate: string; isCurrent: boolean }) {
    const res = await api.post<ApiResponse<AcademicYearItem>>('/academics/years', payload);
    return res.data.data;
  },
  async updateYear(id: string, payload: { schoolId: string; isCurrent?: boolean; name?: string }) {
    const res = await api.patch<ApiResponse<AcademicYearItem>>(`/academics/years/${id}`, payload);
    return res.data.data;
  },
  async listClassRooms(schoolId: string, academicYearId?: string): Promise<ClassRoomItem[]> {
    const res = await api.get<ApiResponse<ClassRoomItem[]>>('/academics/classrooms', {
      params: { schoolId, ...(academicYearId ? { academicYearId } : {}) },
    });
    return res.data.data;
  },
  async createClassRoom(payload: { schoolId: string; gradeLevelId: string; academicYearId: string; name: string }) {
    const res = await api.post<ApiResponse<ClassRoomItem>>('/academics/classrooms', payload);
    return res.data.data;
  },
  async listSections(schoolId: string, classRoomId?: string): Promise<SectionItem[]> {
    const res = await api.get<ApiResponse<SectionItem[]>>('/academics/sections', {
      params: { schoolId, ...(classRoomId ? { classRoomId } : {}) },
    });
    return res.data.data;
  },
  async createSection(payload: { schoolId: string; classRoomId: string; name: string; classTeacherId?: string | null }) {
    const res = await api.post<ApiResponse<SectionItem>>('/academics/sections', payload);
    return res.data.data;
  },
  async updateSection(id: string, payload: { schoolId: string; name?: string; classTeacherId?: string | null }) {
    const res = await api.patch<ApiResponse<SectionItem>>(`/academics/sections/${id}`, payload);
    return res.data.data;
  },
  async previewRollover(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<Record<string, unknown>>>('/academics/rollover/preview', payload);
    return res.data.data;
  },
  async executeRollover(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<Record<string, unknown>>>('/academics/rollover/execute', payload);
    return res.data.data;
  },

  // Curriculum & Teacher Assignments
  async listSubjects(params: { schoolId: string; gradeLevelId?: string; includeArchived?: boolean; includeInactive?: boolean }): Promise<SubjectItem[]> {
    const res = await api.get<ApiResponse<SubjectItem[]>>('/curriculum/subjects', {
      params: {
        schoolId: params.schoolId,
        ...(params.gradeLevelId ? { gradeLevelId: params.gradeLevelId } : {}),
        ...(params.includeArchived ? { includeArchived: 'true' } : {}),
        ...(params.includeInactive ? { includeInactive: 'true' } : {}),
      },
    });
    return res.data.data;
  },
  async createSubject(payload: { schoolId?: string; isGlobal?: boolean; gradeLevelId: string; name: string; code: string; curriculumVersion?: string }) {
    const res = await api.post<ApiResponse<SubjectItem>>('/curriculum/subjects', payload);
    return res.data.data;
  },
  async archiveSubject(id: string, schoolId: string) {
    await api.post(`/curriculum/subjects/${id}/archive`, { schoolId });
  },
  async restoreSubject(id: string, schoolId: string) {
    await api.post(`/curriculum/subjects/${id}/restore`, { schoolId });
  },
  async listChapters(subjectId: string, schoolId: string, includeArchived = true): Promise<ChapterItem[]> {
    const res = await api.get<ApiResponse<ChapterItem[]>>(`/curriculum/subjects/${subjectId}/chapters`, {
      params: { schoolId, includeArchived: includeArchived ? 'true' : 'false' },
    });
    return res.data.data;
  },
  async createChapter(payload: { schoolId: string; subjectId: string; title: string; orderIndex: number; description?: string }) {
    const res = await api.post<ApiResponse<ChapterItem>>('/curriculum/chapters', payload);
    return res.data.data;
  },
  async archiveChapter(id: string, schoolId: string) {
    await api.post(`/curriculum/chapters/${id}/archive`, { schoolId });
  },
  async restoreChapter(id: string, schoolId: string) {
    await api.post(`/curriculum/chapters/${id}/restore`, { schoolId });
  },
  async listTopics(chapterId: string, schoolId: string, includeArchived = true): Promise<TopicItem[]> {
    const res = await api.get<ApiResponse<TopicItem[]>>(`/curriculum/chapters/${chapterId}/topics`, {
      params: { schoolId, includeArchived: includeArchived ? 'true' : 'false' },
    });
    return res.data.data;
  },
  async createTopic(payload: { schoolId: string; chapterId: string; title: string; orderIndex: number; summary?: string; learningObjectives?: string[] }) {
    const res = await api.post<ApiResponse<TopicItem>>('/curriculum/topics', payload);
    return res.data.data;
  },
  async archiveTopic(id: string, schoolId: string) {
    await api.post(`/curriculum/topics/${id}/archive`, { schoolId });
  },
  async restoreTopic(id: string, schoolId: string) {
    await api.post(`/curriculum/topics/${id}/restore`, { schoolId });
  },
  async listCurriculumVersions(schoolId: string): Promise<CurriculumVersionItem[]> {
    const res = await api.get<ApiResponse<CurriculumVersionItem[]>>('/curriculum/versions', { params: { schoolId } });
    return res.data.data;
  },
  async createCurriculumVersion(payload: {
    schoolId: string;
    boardId: string;
    gradeLevelId: string;
    versionLabel: string;
    notes?: string;
    publish?: boolean;
  }) {
    const res = await api.post<ApiResponse<CurriculumVersionItem>>('/curriculum/versions', payload);
    return res.data.data;
  },
  async listTeacherAssignments(schoolId: string): Promise<TeacherAssignmentItem[]> {
    const res = await api.get<ApiResponse<TeacherAssignmentItem[]>>('/curriculum/teacher-assignments', {
      params: { schoolId },
    });
    return res.data.data;
  },
  async createTeacherAssignment(payload: {
    schoolId: string;
    teacherId: string;
    sectionId: string;
    subjectId: string;
    academicYearId: string;
  }) {
    const res = await api.post<ApiResponse<TeacherAssignmentItem>>('/curriculum/teacher-assignments', payload);
    return res.data.data;
  },
  async deleteTeacherAssignment(id: string, schoolId: string) {
    await api.delete(`/curriculum/teacher-assignments/${id}`, { params: { schoolId } });
  },

  // Bulk Imports
  async downloadImportTemplate(type: 'curriculum' | 'students' | 'teachers' | 'parents', format: 'csv' | 'xlsx') {
    const res = await api.get(`/imports/templates/${type}`, { params: { format }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${type}-template.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  },
  async previewImport(type: string, payload: Record<string, unknown>): Promise<ImportPreviewResult> {
    const res = await api.post<ApiResponse<ImportPreviewResult>>(`/imports/${type}/preview`, payload);
    return res.data.data;
  },
  async commitImport(type: string, payload: Record<string, unknown>): Promise<ImportPreviewResult> {
    const res = await api.post<ApiResponse<ImportPreviewResult>>(`/imports/${type}/commit`, payload);
    return res.data.data;
  },
  async listImportJobs(params?: { schoolId?: string; page?: number; limit?: number }): Promise<PaginatedResult<ImportJobRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<ImportJobRecord>>>('/imports', { params });
    return res.data.data;
  },

  // Study Materials & AI Videos
  async listMaterials(params: { schoolId: string; status?: string; type?: string; page?: number; limit?: number }): Promise<PaginatedResult<StudyMaterialRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<StudyMaterialRecord>>>('/study-materials', { params });
    return res.data.data;
  },
  async createMaterial(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<StudyMaterialRecord>>('/study-materials', payload);
    return res.data.data;
  },
  async publishMaterial(id: string, schoolId: string) {
    await api.post(`/study-materials/${id}/publish`, { schoolId });
  },
  async archiveMaterial(id: string, schoolId: string) {
    await api.post(`/study-materials/${id}/archive`, { schoolId });
  },
  async deleteMaterial(id: string, schoolId: string) {
    await api.delete(`/study-materials/${id}`, { params: { schoolId } });
  },
  async getAiVideoCapabilities() {
    const res = await api.get<ApiResponse<Record<string, unknown>>>('/ai-videos/capabilities');
    return res.data.data;
  },
  async listAiVideos(params: { schoolId: string; status?: string; page?: number; limit?: number }): Promise<PaginatedResult<AiVideoRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<AiVideoRecord>>>('/ai-videos', { params });
    return res.data.data;
  },
  async approveAiVideo(id: string, schoolId: string) {
    await api.post(`/ai-videos/${id}/approve`, { schoolId });
  },
  async rejectAiVideo(id: string, schoolId: string, reason: string) {
    await api.post(`/ai-videos/${id}/reject`, { schoolId, reason });
  },
  async publishAiVideo(id: string, schoolId: string, publishAsStudyMaterial = false) {
    await api.post(`/ai-videos/${id}/publish`, { schoolId, publishAsStudyMaterial });
  },
  async deleteAiVideo(id: string, schoolId: string) {
    await api.delete(`/ai-videos/${id}`, { params: { schoolId } });
  },

  // Live Classes & Announcements
  async listLiveClasses(params: { schoolId: string; page?: number; limit?: number }): Promise<PaginatedResult<LiveClassRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<LiveClassRecord>>>('/communication/live-classes', { params });
    return res.data.data;
  },
  async createLiveClass(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<LiveClassRecord>>('/communication/live-classes', payload);
    return res.data.data;
  },
  async deleteLiveClass(id: string, schoolId: string) {
    await api.delete(`/communication/live-classes/${id}`, { params: { schoolId } });
  },
  async listAnnouncements(params: { schoolId: string; page?: number; limit?: number }): Promise<PaginatedResult<AnnouncementRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<AnnouncementRecord>>>('/communication/announcements', { params });
    return res.data.data;
  },
  async createAnnouncement(payload: { schoolId: string; title: string; body: string; targetRole?: Role | null; sectionId?: string | null }) {
    const res = await api.post<ApiResponse<AnnouncementRecord>>('/communication/announcements', payload);
    return res.data.data;
  },
  async deleteAnnouncement(id: string, schoolId: string) {
    await api.delete(`/communication/announcements/${id}`, { params: { schoolId } });
  },

  // Assessments, Question Bank & Assignments
  async listAssessments(params: { schoolId: string; page?: number; limit?: number }): Promise<PaginatedResult<AssessmentRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<AssessmentRecord>>>('/assessments', { params });
    return res.data.data;
  },
  async createAssessment(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<AssessmentRecord>>('/assessments', payload);
    return res.data.data;
  },
  async publishAssessment(id: string, schoolId: string) {
    await api.post(`/assessments/${id}/publish`, { schoolId });
  },
  async publishResults(id: string, schoolId: string) {
    await api.post(`/assessments/${id}/publish-results`, { schoolId });
  },
  async deleteAssessment(id: string, schoolId: string) {
    await api.delete(`/assessments/${id}`, { params: { schoolId } });
  },
  async listQuestionBank(params: { schoolId: string; search?: string; difficulty?: string; page?: number; limit?: number }): Promise<PaginatedResult<QuestionBankRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<QuestionBankRecord>>>('/question-bank', { params });
    return res.data.data;
  },
  async createQuestionBankItem(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<QuestionBankRecord>>('/question-bank', payload);
    return res.data.data;
  },
  async listAssignments(params: { schoolId: string; page?: number; limit?: number }): Promise<PaginatedResult<AssignmentRecord>> {
    const res = await api.get<ApiResponse<PaginatedResult<AssignmentRecord>>>('/assignments', { params });
    return res.data.data;
  },
  async createAssignment(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<AssignmentRecord>>('/assignments', payload);
    return res.data.data;
  },
  async deleteAssignment(id: string, schoolId: string) {
    await api.delete(`/assignments/${id}`, { params: { schoolId } });
  },

  // Attendance & Scheduling
  async listStudentAttendance(params: { schoolId: string; sectionId?: string; date?: string; page?: number; limit?: number }): Promise<PaginatedResult<AttendanceRecordItem>> {
    const res = await api.get<ApiResponse<PaginatedResult<AttendanceRecordItem>>>('/attendance/students', { params });
    return res.data.data;
  },
  async listTeacherAttendance(params: { schoolId: string; date?: string; page?: number; limit?: number }): Promise<PaginatedResult<AttendanceRecordItem>> {
    const res = await api.get<ApiResponse<PaginatedResult<AttendanceRecordItem>>>('/attendance/teachers', { params });
    return res.data.data;
  },
  async markTeacherAttendanceBulk(payload: { schoolId: string; date: string; records: Array<{ teacherId: string; status: string; remarks?: string }> }) {
    await api.post('/attendance/teachers/bulk', payload);
  },
  async listTimetable(schoolId: string, sectionId?: string): Promise<TimetableSlotRecord[]> {
    const res = await api.get<ApiResponse<TimetableSlotRecord[]>>('/scheduling/timetable', {
      params: { schoolId, ...(sectionId ? { sectionId } : {}) },
    });
    return res.data.data;
  },
  async createTimetableSlot(payload: Record<string, unknown>) {
    const res = await api.post<ApiResponse<TimetableSlotRecord>>('/scheduling/timetable', payload);
    return res.data.data;
  },
  async deleteTimetableSlot(id: string, schoolId: string) {
    await api.delete(`/scheduling/timetable/${id}`, { params: { schoolId } });
  },
  async listHolidays(schoolId: string): Promise<HolidayRecord[]> {
    const res = await api.get<ApiResponse<HolidayRecord[]>>('/scheduling/holidays', { params: { schoolId } });
    return res.data.data;
  },
  async createHoliday(payload: { schoolId: string; academicYearId: string; title: string; date: string; description?: string }) {
    const res = await api.post<ApiResponse<HolidayRecord>>('/scheduling/holidays', payload);
    return res.data.data;
  },
  async deleteHoliday(id: string, schoolId: string) {
    await api.delete(`/scheduling/holidays/${id}`, { params: { schoolId } });
  },
  async listCalendarEvents(schoolId: string): Promise<CalendarEventRecord[]> {
    const res = await api.get<ApiResponse<CalendarEventRecord[]>>('/scheduling/calendar-events', { params: { schoolId } });
    return res.data.data;
  },
  async createCalendarEvent(payload: { schoolId: string; academicYearId: string; title: string; eventType: string; startDate: string; endDate: string; description?: string }) {
    const res = await api.post<ApiResponse<CalendarEventRecord>>('/scheduling/calendar-events', payload);
    return res.data.data;
  },
  async deleteCalendarEvent(id: string, schoolId: string) {
    await api.delete(`/scheduling/calendar-events/${id}`, { params: { schoolId } });
  },
};
