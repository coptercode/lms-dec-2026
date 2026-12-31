import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  MailPlus,
  RefreshCw,
  RotateCw,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { StatCard } from '../../components/ui/StatCard';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ui/toastContext';
import { ROLE_CONFIG } from '../../config/roles';
import { platformService, type SchoolRecord } from '../../services/platformService';
import { sa3Service } from '../../services/sa3Service';
import {
  adminService,
  type AcademicYearItem,
  type CreateInvitationPayload,
  type FacultyAssignmentInput,
  type InvitationRecord,
  type InvitationStatus,
  type SectionItem,
  type SubjectItem,
} from '../../services/adminService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { Role, UserProfile } from '../../types/auth';

const PAGE_SIZE = 10;
const INVITE_ROLES: Role[] = ['student', 'teacher', 'parent', 'super_admin'];

export function InvitationsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [items, setItems] = useState<InvitationRecord[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [schoolFilter, setSchoolFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | Role>('');
  const [statusFilter, setStatusFilter] = useState<'' | InvitationStatus>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deliveryNotice, setDeliveryNotice] = useState<string | null>(null);

  // Single invite modal state
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('student');
  const [schoolId, setSchoolId] = useState('');
  const [phone, setPhone] = useState('');
  const [ttlHours, setTtlHours] = useState(72);
  const [admissionNo, setAdmissionNo] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [qualification, setQualification] = useState('');
  const [facultyAssignments, setFacultyAssignments] = useState<FacultyAssignmentInput[]>([]);
  const [faYearId, setFaYearId] = useState('');
  const [faSectionId, setFaSectionId] = useState('');
  const [faSubjectId, setFaSubjectId] = useState('');
  const [linkedStudentIds, setLinkedStudentIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reference options for selected school
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [schoolStudents, setSchoolStudents] = useState<UserProfile[]>([]);

  // Bulk invite modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSchoolId, setBulkSchoolId] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkPreview, setBulkPreview] = useState<{
    valid?: boolean;
    totalRows?: number;
    validRows?: number;
    errors?: Array<{ row: number; email: string; field?: string; message: string }>;
  } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Resend / cancel confirms
  const [resendTarget, setResendTarget] = useState<InvitationRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<InvitationRecord | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadSchools = useCallback(async () => {
    try {
      const res = await platformService.listSchools({ page: 1, limit: 100 });
      setSchools(res.items);
    } catch {
      // Non-fatal
    }
  }, []);

  const loadInvitations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.listInvitations({
        page,
        limit: PAGE_SIZE,
        ...(schoolFilter ? { schoolId: schoolFilter } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setItems(res.items);
      setTotalItems(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      setError(extractApiError(err, 'Unable to load invitations.'));
    } finally {
      setLoading(false);
    }
  }, [page, schoolFilter, roleFilter, statusFilter, search]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  useEffect(() => {
    void loadInvitations();
  }, [loadInvitations]);

  // Load school-specific academic options when modal school changes
  useEffect(() => {
    if (!open || !schoolId || role === 'super_admin') {
      setYears([]);
      setSections([]);
      setSubjects([]);
      setSchoolStudents([]);
      return;
    }
    let active = true;
    void Promise.all([
      adminService.listYears(schoolId).catch(() => []),
      adminService.listSections(schoolId).catch(() => []),
      adminService.listSubjects({ schoolId }).catch(() => []),
      sa3Service.listUsers({ schoolId, role: 'student', limit: 100 }).catch(() => ({ items: [] as UserProfile[] })),
    ]).then(([y, sec, sub, stu]) => {
      if (!active) return;
      setYears(y);
      setSections(sec);
      setSubjects(sub);
      setSchoolStudents(stu.items);
    });
    return () => {
      active = false;
    };
  }, [open, schoolId, role]);

  const openCreateModal = () => {
    setFullName('');
    setEmail('');
    setRole('student');
    setSchoolId(schoolFilter || schools[0]?.id || '');
    setPhone('');
    setTtlHours(72);
    setAdmissionNo('');
    setRollNumber('');
    setGuardianContact('');
    setSectionId('');
    setAcademicYearId('');
    setEmployeeCode('');
    setQualification('');
    setFacultyAssignments([]);
    setLinkedStudentIds([]);
    setFormError(null);
    setOpen(true);
  };

  const addFacultyAssignment = () => {
    if (!faYearId || !faSectionId || !faSubjectId) return;
    if (
      facultyAssignments.some(
        (a) => a.academicYearId === faYearId && a.sectionId === faSectionId && a.subjectId === faSubjectId
      )
    ) {
      return;
    }
    setFacultyAssignments((prev) => [
      ...prev,
      { academicYearId: faYearId, sectionId: faSectionId, subjectId: faSubjectId },
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (role !== 'super_admin' && !schoolId) {
      setFormError('Please select a school.');
      return;
    }
    setBusy(true);
    try {
      const payload: CreateInvitationPayload = {
        fullName: fullName.trim(),
        email: email.trim(),
        role,
        schoolId: role === 'super_admin' ? null : schoolId,
        ttlHours,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(role === 'student'
          ? {
              admissionNo: admissionNo.trim(),
              ...(rollNumber.trim() ? { rollNumber: rollNumber.trim() } : {}),
              ...(guardianContact.trim() ? { guardianContact: guardianContact.trim() } : {}),
              ...(academicYearId ? { academicYearId } : {}),
              ...(sectionId ? { sectionId } : {}),
            }
          : {}),
        ...(role === 'teacher'
          ? {
              employeeCode: employeeCode.trim(),
              ...(qualification.trim() ? { qualification: qualification.trim() } : {}),
              facultyAssignments,
            }
          : {}),
        ...(role === 'parent' ? { linkedStudentIds } : {}),
      };
      const created = await adminService.createInvitation(payload);
      if (created.deliveryStatus === 'skipped') {
        setDeliveryNotice(
          `Invitation created for ${created.email}, but email delivery status is "skipped" because no email provider is configured. Configure SMTP/email credentials before expecting automatic email delivery. Tokens are stored hashed and never displayed in API responses.`
        );
      }
      showToast('success', `Invitation created for ${created.email} (delivery: ${created.deliveryStatus}).`);
      setOpen(false);
      await loadInvitations();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to create invitation.'));
    } finally {
      setBusy(false);
    }
  };

  const parseBulkJson = (): CreateInvitationPayload[] | null => {
    try {
      const parsed = JSON.parse(bulkText);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setBulkError('Provide a non-empty JSON array of invitation objects.');
        return null;
      }
      return parsed as CreateInvitationPayload[];
    } catch {
      setBulkError('Invalid JSON format. Expected an array of objects with fullName, email, role, and required profile codes.');
      return null;
    }
  };

  const runBulk = async (previewOnly: boolean) => {
    setBulkError(null);
    const list = parseBulkJson();
    if (!list) return;
    setBulkBusy(true);
    try {
      const res = await adminService.bulkCreateInvitations({
        schoolId: bulkSchoolId || null,
        previewOnly,
        ttlHours: 72,
        invitations: list,
      });
      if (previewOnly) {
        setBulkPreview(res);
      } else {
        showToast(
          res.deliverySummary?.sent ? 'success' : 'info',
          `Created ${res.createdCount} invitation(s). Sent: ${res.deliverySummary?.sent ?? 0}, Skipped (no email provider): ${res.deliverySummary?.skipped ?? 0}.`
        );
        if ((res.deliverySummary?.skipped ?? 0) > 0) {
          setDeliveryNotice(
            `${res.deliverySummary?.skipped} bulk invitation(s) were stored with deliveryStatus="skipped" because no email provider is configured.`
          );
        }
        setBulkOpen(false);
        setBulkPreview(null);
        await loadInvitations();
      }
    } catch (err) {
      setBulkError(extractApiError(err, 'Bulk invitation failed.'));
    } finally {
      setBulkBusy(false);
    }
  };

  const confirmResend = async () => {
    if (!resendTarget) return;
    setActionBusy(true);
    try {
      const res = await adminService.resendInvitation(resendTarget.id, 72);
      showToast('info', `Invitation rotated & resent (delivery: ${res.deliveryStatus}).`);
      setResendTarget(null);
      await loadInvitations();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to resend invitation.'));
    } finally {
      setActionBusy(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setActionBusy(true);
    try {
      await adminService.cancelInvitation(cancelTarget.id);
      showToast('success', `Invitation cancelled for ${cancelTarget.email}.`);
      setCancelTarget(null);
      await loadInvitations();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to cancel invitation.'));
    } finally {
      setActionBusy(false);
    }
  };

  const statusVariant = (s: InvitationStatus) => {
    if (s === 'accepted') return 'success';
    if (s === 'pending') return 'info';
    if (s === 'expired') return 'warning';
    return 'danger';
  };

  const columns: Array<DataColumn<InvitationRecord>> = [
    {
      key: 'invitee',
      header: 'Invitee',
      render: (inv) => (
        <div>
          <p className="font-medium text-slate-900">{inv.fullName}</p>
          <p className="text-xs text-slate-500">{inv.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (inv) => <StatusBadge label={ROLE_CONFIG[inv.role]?.label || inv.role} variant="neutral" />,
    },
    {
      key: 'school',
      header: 'School',
      className: 'text-xs text-slate-700',
      render: (inv) => (inv.school ? `${inv.school.name} (${inv.school.code})` : 'Platform (Global)'),
    },
    {
      key: 'status',
      header: 'Status',
      render: (inv) => (
        <div className="space-y-0.5">
          <StatusBadge label={inv.status} variant={statusVariant(inv.status)} />
          <p className="text-[11px] text-slate-500">Email: {inv.deliveryStatus}</p>
        </div>
      ),
    },
    {
      key: 'expires',
      header: 'Expires',
      className: 'whitespace-nowrap text-xs text-slate-600',
      render: (inv) => (
        <div>
          <p>{new Date(inv.expiresAt).toLocaleDateString()}</p>
          {inv.resendCount > 0 && <p className="text-[11px] text-slate-400">Resent {inv.resendCount}×</p>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (inv) =>
        inv.status === 'pending' || inv.status === 'expired' ? (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setResendTarget(inv)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Resend
            </button>
            <button
              type="button"
              onClick={() => setCancelTarget(inv)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">User Invitations</h2>
          <p className="mt-1 text-sm text-slate-600">
            Invite Faculty, Students, Parents, and Admins using expiring single-use hashed tokens.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadInvitations()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkSchoolId(schoolFilter || schools[0]?.id || '');
              setBulkText('');
              setBulkError(null);
              setBulkPreview(null);
              setBulkOpen(true);
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Bulk Invite (JSON)
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <MailPlus className="h-4 w-4" aria-hidden="true" />
            Invite User
          </button>
        </div>
      </div>

      {deliveryNotice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{deliveryNotice}</p>
          </div>
          <button type="button" onClick={() => setDeliveryNotice(null)} className="font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Matching Invitations" value={totalItems} tone="blue" />
        <StatCard label="Pending (Page)" value={items.filter((i) => i.status === 'pending').length} tone="indigo" />
        <StatCard label="Accepted (Page)" value={items.filter((i) => i.status === 'accepted').length} tone="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name or email..."
            className="min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter by school"
          value={schoolFilter}
          onChange={(e) => {
            setSchoolFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All schools</option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.code})
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value as '' | Role);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All roles</option>
          {INVITE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_CONFIG[r].label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | InvitationStatus);
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="accepted">Accepted</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={items}
        rowKey={(i) => i.id}
        loading={loading}
        loadingMessage="Loading invitations..."
        error={error}
        onRetry={() => void loadInvitations()}
        emptyTitle="No invitations found"
        emptyDescription="Send an individual or bulk invitation to onboard users securely."
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      {/* Individual Invitation Modal */}
      <Modal
        open={open}
        title="Send User Invitation"
        subtitle="Creates a hashed single-use token. Raw tokens are never exposed in responses or logs."
        size="lg"
        busy={busy}
        onClose={() => setOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {INVITE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_CONFIG[r].label}
                  </option>
                ))}
              </select>
            </div>
            {role !== 'super_admin' && (
              <div>
                <label className="block text-sm font-medium text-slate-700">School *</label>
                <select
                  required
                  value={schoolId}
                  onChange={(e) => setSchoolId(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Select school...</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-700">Phone (optional)</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Expires In (Hours)</label>
              <input
                type="number"
                min={1}
                max={168}
                value={ttlHours}
                onChange={(e) => setTtlHours(Number(e.target.value) || 72)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            {role === 'student' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Admission No *</label>
                  <input
                    type="text"
                    required
                    value={admissionNo}
                    onChange={(e) => setAdmissionNo(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Roll Number</label>
                  <input
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Academic Year</label>
                  <select
                    value={academicYearId}
                    onChange={(e) => setAcademicYearId(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">None / assign later</option>
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Class / Section</label>
                  <select
                    value={sectionId}
                    onChange={(e) => setSectionId(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">None / assign later</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.classRoom?.name || 'Class'} – {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">Guardian Contact</label>
                  <input
                    type="text"
                    value={guardianContact}
                    onChange={(e) => setGuardianContact(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </>
            )}

            {role === 'teacher' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Employee Code *</label>
                  <input
                    type="text"
                    required
                    value={employeeCode}
                    onChange={(e) => setEmployeeCode(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Qualification</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold text-slate-700">
                    Pre-Assign Classes & Subjects (applied upon acceptance)
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-4">
                    <select
                      aria-label="Assignment academic year"
                      value={faYearId}
                      onChange={(e) => setFaYearId(e.target.value)}
                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                    >
                      <option value="">Year...</option>
                      {years.map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Assignment section"
                      value={faSectionId}
                      onChange={(e) => setFaSectionId(e.target.value)}
                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                    >
                      <option value="">Section...</option>
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.classRoom?.name} – {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Assignment subject"
                      value={faSubjectId}
                      onChange={(e) => setFaSubjectId(e.target.value)}
                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                    >
                      <option value="">Subject...</option>
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.name} ({sub.code})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={addFacultyAssignment}
                      className="min-h-9 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700"
                    >
                      + Add
                    </button>
                  </div>
                  {facultyAssignments.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs">
                      {facultyAssignments.map((a, idx) => (
                        <li key={idx} className="flex items-center justify-between rounded bg-white px-2 py-1 border border-slate-200">
                          <span>
                            {sections.find((s) => s.id === a.sectionId)?.classRoom?.name}{' '}
                            {sections.find((s) => s.id === a.sectionId)?.name} ·{' '}
                            {subjects.find((s) => s.id === a.subjectId)?.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFacultyAssignments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-rose-600 hover:underline"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}

            {role === 'parent' && (
              <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-700">
                  Link Children (applied upon acceptance)
                </p>
                {schoolStudents.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">No students found in the selected school yet.</p>
                ) : (
                  <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                    {schoolStudents.map((stu) => {
                      const spId = stu.studentProfile?.id;
                      if (!spId) return null;
                      const checked = linkedStudentIds.includes(spId);
                      return (
                        <label key={spId} className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setLinkedStudentIds((prev) =>
                                checked ? prev.filter((id) => id !== spId) : [...prev, spId]
                              )
                            }
                          />
                          <span>
                            {stu.fullName} ({stu.studentProfile?.admissionNo})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Send Invitation
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Invite Modal */}
      <Modal
        open={bulkOpen}
        title="Bulk User Invitations (JSON)"
        subtitle="Preview validates all rows with zero writes before atomic commit."
        size="lg"
        busy={bulkBusy}
        onClose={() => setBulkOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700">Default School</label>
            <select
              value={bulkSchoolId}
              onChange={(e) => setBulkSchoolId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Select school...</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Invitations JSON Array</label>
            <textarea
              rows={8}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder='[{"fullName":"...","email":"...","role":"student","admissionNo":"..."}]'
              className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs"
            />
          </div>
          {bulkError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {bulkError}
            </div>
          )}
          {bulkPreview && (
            <div className={`rounded-lg border p-3 text-xs ${bulkPreview.valid ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
              <p className="font-semibold">
                Preview: {bulkPreview.validRows}/{bulkPreview.totalRows} valid row(s),{' '}
                {bulkPreview.errors?.length || 0} error(s)
              </p>
              {bulkPreview.errors && bulkPreview.errors.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-4">
                  {bulkPreview.errors.slice(0, 10).map((e, idx) => (
                    <li key={idx}>
                      Row {e.row} ({e.email || e.field}): {e.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void runBulk(true)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Preview
            </button>
            <button
              type="button"
              disabled={bulkBusy || (bulkPreview !== null && !bulkPreview.valid)}
              onClick={() => void runBulk(false)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {bulkBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Commit Invitations
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(resendTarget)}
        title="Resend Invitation?"
        message={`Rotates the token and extends expiration by 72 hours for ${resendTarget?.email || ''}. Delivery depends on email provider configuration.`}
        confirmLabel="Resend"
        loading={actionBusy}
        onConfirm={() => void confirmResend()}
        onCancel={() => setResendTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Invitation?"
        message={`Immediately invalidates the pending token for ${cancelTarget?.email || ''}.`}
        confirmLabel="Cancel Invitation"
        variant="danger"
        loading={actionBusy}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
