import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Users,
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
import { extractApiError } from '../../services/subjectCatalogService';
import type { Role, UserProfile } from '../../types/auth';

const PAGE_SIZE = 10;
const ALL_ROLES: Role[] = [
  'student',
  'teacher',
  'parent',
  'super_admin',
];

export function UsersPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [schoolFilter, setSchoolFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | Role>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Register modal
  const [regOpen, setRegOpen] = useState(false);
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<Role>('student');
  const [regSchoolId, setRegSchoolId] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAdmissionNo, setRegAdmissionNo] = useState('');
  const [regRollNumber, setRegRollNumber] = useState('');
  const [regGuardianContact, setRegGuardianContact] = useState('');
  const [regEmployeeCode, setRegEmployeeCode] = useState('');
  const [regQualification, setRegQualification] = useState('');
  const [regError, setRegError] = useState<string | null>(null);
  const [regBusy, setRegBusy] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<UserProfile | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRollNumber, setEditRollNumber] = useState('');
  const [editQualification, setEditQualification] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);

  // Status & activation confirmations
  const [statusTarget, setStatusTarget] = useState<UserProfile | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [activationTarget, setActivationTarget] = useState<UserProfile | null>(null);
  const [activationBusy, setActivationBusy] = useState(false);
  const [lastActivationInfo, setLastActivationInfo] = useState<{
    email: string;
    deliveryStatus: string;
    expiresAt?: string;
  } | null>(null);

  const loadSchools = useCallback(async () => {
    try {
      const res = await platformService.listSchools({ page: 1, limit: 100 });
      setSchools(res.items);
    } catch {
      // Non-fatal; school filter falls back to all schools
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await sa3Service.listUsers({
        page,
        limit: PAGE_SIZE,
        ...(schoolFilter ? { schoolId: schoolFilter } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(statusFilter ? { isActive: statusFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setUsers(res.items);
      setTotalItems(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      setError(extractApiError(err, 'Unable to load users.'));
    } finally {
      setLoading(false);
    }
  }, [page, schoolFilter, roleFilter, statusFilter, search]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const schoolNameById = new Map(schools.map((s) => [s.id, `${s.name} (${s.code})`]));

  const openRegister = () => {
    setRegFullName('');
    setRegEmail('');
    setRegPassword('');
    setRegRole('student');
    setRegSchoolId(schoolFilter || schools[0]?.id || '');
    setRegPhone('');
    setRegAdmissionNo('');
    setRegRollNumber('');
    setRegGuardianContact('');
    setRegEmployeeCode('');
    setRegQualification('');
    setRegError(null);
    setRegOpen(true);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (regPassword.length < 8) {
      setRegError('Password must be at least 8 characters long.');
      return;
    }
    if (regRole !== 'super_admin' && !regSchoolId) {
      setRegError('Please select a school for non-super-admin accounts.');
      return;
    }
    if (regRole === 'student' && regAdmissionNo.trim().length < 2) {
      setRegError('Admission number (min 2 chars) is required for students.');
      return;
    }
    if (regRole === 'teacher' && regEmployeeCode.trim().length < 2) {
      setRegError('Employee code (min 2 chars) is required for teachers.');
      return;
    }

    setRegBusy(true);
    try {
      await sa3Service.registerUser({
        fullName: regFullName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        role: regRole,
        schoolId: regRole === 'super_admin' ? null : regSchoolId,
        ...(regPhone.trim() ? { phone: regPhone.trim() } : {}),
        ...(regRole === 'student'
          ? {
              admissionNo: regAdmissionNo.trim(),
              ...(regRollNumber.trim() ? { rollNumber: regRollNumber.trim() } : {}),
              ...(regGuardianContact.trim() ? { guardianContact: regGuardianContact.trim() } : {}),
            }
          : {}),
        ...(regRole === 'teacher'
          ? {
              employeeCode: regEmployeeCode.trim(),
              ...(regQualification.trim() ? { qualification: regQualification.trim() } : {}),
            }
          : {}),
      });
      showToast('success', `Registered ${ROLE_CONFIG[regRole].label} account for ${regEmail.trim()}.`);
      setRegPassword('');
      setRegOpen(false);
      await loadUsers();
    } catch (err) {
      setRegError(extractApiError(err, 'Failed to register user.'));
    } finally {
      setRegBusy(false);
    }
  };

  const openEdit = (u: UserProfile) => {
    setEditTarget(u);
    setEditFullName(u.fullName);
    setEditPhone(u.phone || '');
    setEditRollNumber(u.studentProfile?.rollNumber || '');
    setEditQualification(u.teacherProfile?.qualification || '');
    setEditError(null);
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError(null);
    const phone = editPhone.trim();
    if (phone && (phone.length < 6 || phone.length > 20)) {
      setEditError('Phone number must be between 6 and 20 characters.');
      return;
    }
    setEditBusy(true);
    try {
      await sa3Service.updateUser(
        editTarget.id,
        {
          fullName: editFullName.trim(),
          phone: phone || null,
          ...(editTarget.studentProfile ? { rollNumber: editRollNumber.trim() || null } : {}),
          ...(editTarget.teacherProfile ? { qualification: editQualification.trim() || null } : {}),
        },
        editTarget.schoolId
      );
      showToast('success', `Updated "${editFullName.trim()}".`);
      setEditTarget(null);
      await loadUsers();
    } catch (err) {
      setEditError(extractApiError(err, 'Failed to update user.'));
    } finally {
      setEditBusy(false);
    }
  };

  const handleConfirmStatus = async () => {
    if (!statusTarget) return;
    setStatusBusy(true);
    try {
      const nextActive = !statusTarget.isActive;
      await sa3Service.updateUser(
        statusTarget.id,
        { isActive: nextActive },
        statusTarget.schoolId
      );
      showToast(
        'success',
        `${statusTarget.fullName} has been ${nextActive ? 'activated' : 'deactivated'}.`
      );
      setStatusTarget(null);
      await loadUsers();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to update account status.'));
    } finally {
      setStatusBusy(false);
    }
  };

  const handleConfirmActivation = async () => {
    if (!activationTarget) return;
    setActivationBusy(true);
    try {
      const res = await sa3Service.issueActivation(activationTarget.id, activationTarget.schoolId);
      setLastActivationInfo({
        email: activationTarget.email,
        deliveryStatus: res.deliveryStatus,
        expiresAt: res.expiresAt,
      });
      setActivationTarget(null);
      showToast(
        res.deliveryStatus === 'sent' ? 'success' : 'info',
        `Activation token issued (delivery status: ${res.deliveryStatus}).`
      );
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to issue activation token.'));
    } finally {
      setActivationBusy(false);
    }
  };

  const columns: Array<DataColumn<UserProfile>> = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div>
          <p className="font-medium text-slate-900">{u.fullName}</p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => <StatusBadge label={ROLE_CONFIG[u.role].label} variant="info" />,
    },
    {
      key: 'school',
      header: 'School',
      className: 'text-xs text-slate-700',
      render: (u) =>
        u.schoolId ? schoolNameById.get(u.schoolId) || u.schoolId.slice(0, 8) : 'Platform (Global)',
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <StatusBadge
          label={u.isActive ? 'Active' : 'Inactive'}
          variant={u.isActive ? 'success' : 'danger'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'whitespace-nowrap text-right',
      render: (u) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(u)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setActivationTarget(u)}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Activate Link
          </button>
          <button
            type="button"
            onClick={() => setStatusTarget(u)}
            className={`inline-flex min-h-8 items-center rounded-lg border px-2 py-1 text-xs font-medium ${
              u.isActive
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {u.isActive ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">User Management</h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage accounts across all four active roles, filter by school, and issue hashed single-use activation tokens.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openRegister}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register User
          </button>
        </div>
      </div>

      {lastActivationInfo && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Activation token queued for <strong>{lastActivationInfo.email}</strong> — delivery
              status: <strong>{lastActivationInfo.deliveryStatus}</strong>
              {lastActivationInfo.expiresAt
                ? ` (expires ${new Date(lastActivationInfo.expiresAt).toLocaleString()})`
                : ''}
              . Tokens are never exposed in responses. If status is <code>skipped</code>, an email
              provider must be configured in backend environment variables to send the link.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLastActivationInfo(null)}
            className="shrink-0 font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Matching Users"
          value={totalItems}
          tone="blue"
          icon={<Users className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard label="Active (This Page)" value={users.filter((u) => u.isActive).length} tone="emerald" />
        <StatCard label="Inactive (This Page)" value={users.filter((u) => !u.isActive).length} tone="rose" />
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
          {ALL_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_CONFIG[r].label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | 'true' | 'false');
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={users}
        rowKey={(u) => u.id}
        loading={loading}
        loadingMessage="Loading users..."
        error={error}
        onRetry={() => void loadUsers()}
        emptyTitle="No users found"
        emptyDescription="Register a user or adjust your filters."
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      {/* Register User Modal */}
      <Modal
        open={regOpen}
        title="Register User Account"
        subtitle="Passwords are hashed with bcrypt and never stored or displayed in plaintext."
        size="lg"
        busy={regBusy}
        onClose={() => setRegOpen(false)}
      >
        <form onSubmit={handleRegister} className="space-y-4">
          {regError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {regError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Role</label>
              <select
                value={regRole}
                onChange={(e) => setRegRole(e.target.value as Role)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_CONFIG[r].label}
                  </option>
                ))}
              </select>
            </div>
            {regRole !== 'super_admin' && (
              <div>
                <label className="block text-sm font-medium text-slate-700">School</label>
                <select
                  required
                  value={regSchoolId}
                  onChange={(e) => setRegSchoolId(e.target.value)}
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
              <label className="block text-sm font-medium text-slate-700">Initial Password (min 8)</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Phone (optional)</label>
              <input
                type="text"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            {regRole === 'student' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Admission No *</label>
                  <input
                    type="text"
                    required
                    value={regAdmissionNo}
                    onChange={(e) => setRegAdmissionNo(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Roll Number</label>
                  <input
                    type="text"
                    value={regRollNumber}
                    onChange={(e) => setRegRollNumber(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">Guardian Contact</label>
                  <input
                    type="text"
                    value={regGuardianContact}
                    onChange={(e) => setRegGuardianContact(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </>
            )}

            {regRole === 'teacher' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Employee Code *</label>
                  <input
                    type="text"
                    required
                    value={regEmployeeCode}
                    onChange={(e) => setRegEmployeeCode(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Qualification</label>
                  <input
                    type="text"
                    value={regQualification}
                    onChange={(e) => setRegQualification(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={regBusy}
              onClick={() => setRegOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={regBusy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {regBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Register User
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={`Edit User — ${editTarget?.fullName || ''}`}
        subtitle={editTarget?.email}
        busy={editBusy}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={handleEdit} className="space-y-4">
          {editError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {editError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">Full Name</label>
            <input
              type="text"
              required
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Phone</label>
            <input
              type="text"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          {editTarget?.studentProfile && (
            <div>
              <label className="block text-sm font-medium text-slate-700">Roll Number</label>
              <input
                type="text"
                value={editRollNumber}
                onChange={(e) => setEditRollNumber(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          )}
          {editTarget?.teacherProfile && (
            <div>
              <label className="block text-sm font-medium text-slate-700">Qualification</label>
              <input
                type="text"
                value={editQualification}
                onChange={(e) => setEditQualification(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={editBusy}
              onClick={() => setEditTarget(null)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editBusy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {editBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.isActive ? 'Deactivate User Account?' : 'Activate User Account?'}
        message={
          statusTarget?.isActive
            ? `Deactivating "${statusTarget.fullName}" immediately revokes existing JWT sessions via tokenVersion increment.`
            : `Activating "${statusTarget?.fullName}" allows them to sign in again.`
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        variant={statusTarget?.isActive ? 'danger' : 'default'}
        loading={statusBusy}
        onConfirm={() => void handleConfirmStatus()}
        onCancel={() => setStatusTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(activationTarget)}
        title="Issue Account Activation Token?"
        message={`Generates a single-use hashed activation token for ${activationTarget?.email || ''}. Raw tokens are never displayed or logged; email delivery depends on configured provider credentials.`}
        confirmLabel="Issue Token"
        loading={activationBusy}
        onConfirm={() => void handleConfirmActivation()}
        onCancel={() => setActivationTarget(null)}
      />
    </div>
  );
}
