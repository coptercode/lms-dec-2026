import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CreditCard,
  Edit3,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/toastContext';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  sa3Service,
  type SchoolSubscriptionRecord,
  type SubscriptionPlanRecord,
} from '../../services/sa3Service';
import { extractApiError } from '../../services/subjectCatalogService';

const PAGE_SIZE = 10;

export function SubscriptionsPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'plans' | 'subscriptions'>('plans');
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [subs, setSubs] = useState<SchoolSubscriptionRecord[]>([]);
  const [subTotal, setSubTotal] = useState(0);
  const [subTotalPages, setSubTotalPages] = useState(1);
  const [subPage, setSubPage] = useState(1);
  const [schoolFilter, setSchoolFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'past_due' | 'cancelled'>('');
  const [loading, setLoading] = useState(true);
  const [subsLoading, setSubsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subsError, setSubsError] = useState<string | null>(null);

  // Plan modal
  const [planOpen, setPlanOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlanRecord | null>(null);
  const [pName, setPName] = useState('');
  const [pStudents, setPStudents] = useState('500');
  const [pTeachers, setPTeachers] = useState('50');
  const [pStorage, setPStorage] = useState('2048');
  const [pAiTokens, setPAiTokens] = useState('200000');
  const [pPrice, setPPrice] = useState('0');
  const [pFeaturesJson, setPFeaturesJson] = useState('');
  const [pError, setPError] = useState<string | null>(null);
  const [pBusy, setPBusy] = useState(false);

  // Assign subscription modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [aSchoolId, setASchoolId] = useState('');
  const [aPlanId, setAPlanId] = useState('');
  const [aStatus, setAStatus] = useState<'active' | 'past_due' | 'cancelled'>('active');
  const [aStart, setAStart] = useState('');
  const [aEnd, setAEnd] = useState('');
  const [aSync, setASync] = useState(true);
  const [aError, setAError] = useState<string | null>(null);
  const [aBusy, setABusy] = useState(false);

  const loadPlansAndSchools = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planList, schoolRes] = await Promise.all([
        sa3Service.listPlans(),
        platformService.listSchools({ page: 1, limit: 100 }),
      ]);
      setPlans(planList);
      setSchools(schoolRes.items);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load subscription plans.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSubscriptions = useCallback(async () => {
    setSubsLoading(true);
    setSubsError(null);
    try {
      const res = await sa3Service.listSubscriptions({
        page: subPage,
        limit: PAGE_SIZE,
        ...(schoolFilter ? { schoolId: schoolFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      setSubs(res.items);
      setSubTotal(res.pagination.total);
      setSubTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (err) {
      setSubsError(extractApiError(err, 'Unable to load school subscriptions.'));
    } finally {
      setSubsLoading(false);
    }
  }, [subPage, schoolFilter, statusFilter]);

  useEffect(() => {
    void loadPlansAndSchools();
  }, [loadPlansAndSchools]);

  useEffect(() => {
    if (tab === 'subscriptions') {
      void loadSubscriptions();
    }
  }, [tab, loadSubscriptions]);

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPName('');
    setPStudents('500');
    setPTeachers('50');
    setPStorage('2048');
    setPAiTokens('200000');
    setPPrice('0');
    setPFeaturesJson('');
    setPError(null);
    setPlanOpen(true);
  };

  const openEditPlan = (plan: SubscriptionPlanRecord) => {
    setEditingPlan(plan);
    setPName(plan.name);
    setPStudents(String(plan.maxStudents));
    setPTeachers(String(plan.maxTeachers));
    setPStorage(String(plan.storageLimitMb));
    setPAiTokens(String(plan.aiTokenLimit));
    setPPrice(String(plan.priceMonthly));
    setPFeaturesJson(plan.features ? JSON.stringify(plan.features, null, 2) : '');
    setPError(null);
    setPlanOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPError(null);

    let features: Record<string, unknown> | null = null;
    if (pFeaturesJson.trim()) {
      try {
        const parsed = JSON.parse(pFeaturesJson);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setPError('Features must be a valid JSON object.');
          return;
        }
        features = parsed as Record<string, unknown>;
      } catch {
        setPError('Features must be valid JSON.');
        return;
      }
    }

    const payload = {
      name: pName.trim(),
      maxStudents: Number(pStudents),
      maxTeachers: Number(pTeachers),
      storageLimitMb: Number(pStorage),
      aiTokenLimit: Number(pAiTokens),
      priceMonthly: Number(pPrice),
      features,
    };

    if (
      payload.name.length < 2 ||
      !Number.isInteger(payload.maxStudents) ||
      payload.maxStudents <= 0 ||
      !Number.isInteger(payload.maxTeachers) ||
      payload.maxTeachers <= 0 ||
      !Number.isInteger(payload.storageLimitMb) ||
      payload.storageLimitMb <= 0 ||
      !Number.isInteger(payload.aiTokenLimit) ||
      payload.aiTokenLimit <= 0 ||
      Number.isNaN(payload.priceMonthly) ||
      payload.priceMonthly < 0
    ) {
      setPError('Verify name and ensure all limits are positive integers and price is non-negative.');
      return;
    }

    setPBusy(true);
    try {
      if (editingPlan) {
        await sa3Service.updatePlan(editingPlan.id, payload);
        showToast('success', `Updated plan "${payload.name}".`);
      } else {
        await sa3Service.createPlan(payload);
        showToast('success', `Created plan "${payload.name}".`);
      }
      setPlanOpen(false);
      await loadPlansAndSchools();
    } catch (err) {
      setPError(extractApiError(err, 'Failed to save subscription plan.'));
    } finally {
      setPBusy(false);
    }
  };

  const openAssign = () => {
    setASchoolId(schoolFilter || schools[0]?.id || '');
    setAPlanId(plans[0]?.id || '');
    setAStatus('active');
    setAStart(new Date().toISOString().slice(0, 10));
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setAEnd(nextYear.toISOString().slice(0, 10));
    setASync(true);
    setAError(null);
    setAssignOpen(true);
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setAError(null);
    if (!aSchoolId || !aPlanId) {
      setAError('Please select both a school and a plan.');
      return;
    }
    if (aEnd <= aStart) {
      setAError('End date must be after start date.');
      return;
    }
    setABusy(true);
    try {
      await sa3Service.createSubscription({
        schoolId: aSchoolId,
        planId: aPlanId,
        status: aStatus,
        startDate: aStart,
        endDate: aEnd,
        syncSchoolLimits: aSync,
      });
      showToast('success', 'Subscription assigned to school.');
      setAssignOpen(false);
      setTab('subscriptions');
      await loadSubscriptions();
    } catch (err) {
      setAError(extractApiError(err, 'Failed to assign subscription.'));
    } finally {
      setABusy(false);
    }
  };

  const subColumns: Array<DataColumn<SchoolSubscriptionRecord>> = [
    {
      key: 'school',
      header: 'School',
      render: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.school?.name || s.schoolId}</p>
          <p className="font-mono text-xs text-slate-500">{s.school?.code || ''}</p>
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Plan',
      render: (s) => (
        <div>
          <p className="font-medium text-slate-800">{s.plan?.name || s.planId}</p>
          {s.plan && (
            <p className="text-xs text-slate-500">
              {s.plan.maxStudents} stu · {s.plan.maxTeachers} tch · {s.plan.storageLimitMb} MB
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'dates',
      header: 'Period',
      className: 'whitespace-nowrap text-xs text-slate-700',
      render: (s) =>
        `${new Date(s.startDate).toLocaleDateString()} → ${new Date(s.endDate).toLocaleDateString()}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <StatusBadge
          label={s.status.replace('_', ' ')}
          variant={s.status === 'active' ? 'success' : s.status === 'past_due' ? 'warning' : 'danger'}
        />
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Subscription Management</h2>
          <p className="mt-1 text-sm text-slate-600">
            Configure subscription plans with seat, storage, and AI limits and assign them to schools.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              void loadPlansAndSchools();
              if (tab === 'subscriptions') void loadSubscriptions();
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreatePlan}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Plan
          </button>
          <button
            type="button"
            disabled={plans.length === 0 || schools.length === 0}
            onClick={openAssign}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Assign Subscription
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          Existing backend APIs support creating/editing plans and creating/listing school
          subscriptions. Cancellation, renewal, and expiry status mutation endpoints
          (<code>PATCH /billing/subscriptions/:id</code>) are not yet implemented and are not simulated here.
        </p>
      </div>

      <div className="border-b border-slate-200">
        <nav className="flex gap-1" aria-label="Subscription tabs">
          <button
            type="button"
            onClick={() => setTab('plans')}
            className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium ${
              tab === 'plans'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            Subscription Plans ({plans.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('subscriptions')}
            className={`inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-medium ${
              tab === 'subscriptions'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            School Subscriptions
          </button>
        </nav>
      </div>

      {tab === 'plans' ? (
        loading ? (
          <LoadingState message="Loading subscription plans..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadPlansAndSchools()} />
        ) : plans.length === 0 ? (
          <EmptyState
            title="No subscription plans created yet"
            description="Create a plan to define student, teacher, storage, and AI token quotas."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {plans.map((plan) => (
              <div key={plan.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{plan.name}</h3>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-blue-700">
                      {plan.priceMonthly.toLocaleString()}
                      <span className="ml-1 text-xs font-normal text-slate-500">/ month</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditPlan(plan)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </button>
                </div>
                <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Max Students</dt>
                    <dd className="font-semibold text-slate-900">{plan.maxStudents.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Max Teachers</dt>
                    <dd className="font-semibold text-slate-900">{plan.maxTeachers.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Storage Limit</dt>
                    <dd className="font-semibold text-slate-900">{plan.storageLimitMb.toLocaleString()} MB</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">AI Token Limit</dt>
                    <dd className="font-semibold text-slate-900">{plan.aiTokenLimit.toLocaleString()} / mo</dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
            <select
              aria-label="Filter subscriptions by school"
              value={schoolFilter}
              onChange={(e) => {
                setSchoolFilter(e.target.value);
                setSubPage(1);
              }}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm sm:min-w-64"
            >
              <option value="">All schools</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter subscriptions by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | 'active' | 'past_due' | 'cancelled');
                setSubPage(1);
              }}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="past_due">Past due</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <DataTable
            columns={subColumns}
            rows={subs}
            rowKey={(s) => s.id}
            loading={subsLoading}
            loadingMessage="Loading subscriptions..."
            error={subsError}
            onRetry={() => void loadSubscriptions()}
            emptyTitle="No subscriptions found"
            emptyDescription="Assign a subscription plan to a school using the Assign Subscription button."
            page={subPage}
            totalPages={subTotalPages}
            totalItems={subTotal}
            onPageChange={setSubPage}
          />
        </div>
      )}

      {/* Plan Modal */}
      <Modal
        open={planOpen}
        title={editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Create Subscription Plan'}
        busy={pBusy}
        onClose={() => setPlanOpen(false)}
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          {pError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {pError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Plan Name</label>
              <input type="text" required value={pName} onChange={(e) => setPName(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Max Students</label>
              <input type="number" min={1} required value={pStudents} onChange={(e) => setPStudents(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Max Teachers</label>
              <input type="number" min={1} required value={pTeachers} onChange={(e) => setPTeachers(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Storage Limit (MB)</label>
              <input type="number" min={1} required value={pStorage} onChange={(e) => setPStorage(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">AI Token Limit / mo</label>
              <input type="number" min={1} required value={pAiTokens} onChange={(e) => setPAiTokens(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Monthly Price</label>
              <input type="number" min={0} step="0.01" required value={pPrice} onChange={(e) => setPPrice(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700">Features JSON (optional)</label>
              <textarea rows={3} value={pFeaturesJson} onChange={(e) => setPFeaturesJson(e.target.value)} placeholder='{"aiTutor": true}' className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPlanOpen(false)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" disabled={pBusy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {pBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editingPlan ? 'Save Plan' : 'Create Plan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Subscription Modal */}
      <Modal
        open={assignOpen}
        title="Assign Subscription Plan to School"
        busy={aBusy}
        onClose={() => setAssignOpen(false)}
      >
        <form onSubmit={handleAssign} className="space-y-4">
          {aError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {aError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">School</label>
            <select required value={aSchoolId} onChange={(e) => setASchoolId(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select school...</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Plan</label>
            <select required value={aPlanId} onChange={(e) => setAPlanId(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">Select plan...</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.priceMonthly}/mo)
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">Status</label>
              <select value={aStatus} onChange={(e) => setAStatus(e.target.value as 'active' | 'past_due' | 'cancelled')} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="active">Active</option>
                <option value="past_due">Past due</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Start Date</label>
              <input type="date" required value={aStart} onChange={(e) => setAStart(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">End Date</label>
              <input type="date" required value={aEnd} onChange={(e) => setAEnd(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={aSync} onChange={(e) => setASync(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-blue-600" />
            Sync school storage and AI token limits to match this plan
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignOpen(false)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" disabled={aBusy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {aBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Assign Plan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
