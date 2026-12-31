import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  IndianRupee,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { DataTable, type DataColumn } from '../../components/ui/DataTable';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { StatCard } from '../../components/ui/StatCard';
import { useToast } from '../../components/ui/toastContext';
import { dashboardService } from '../../services/dashboardService';
import { platformService, type SchoolRecord } from '../../services/platformService';
import {
  sa3Service,
  type PaymentRecordItem,
  type SchoolSubscriptionRecord,
} from '../../services/sa3Service';
import { extractApiError } from '../../services/subjectCatalogService';

const PAGE_SIZE = 10;

export function PaymentsPage() {
  const { showToast } = useToast();
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecordItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [page, setPage] = useState(1);
  const [schoolFilter, setSchoolFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'paid' | 'pending' | 'failed'>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Record manual payment modal
  const [formOpen, setFormOpen] = useState(false);
  const [fSchoolId, setFSchoolId] = useState('');
  const [fSubId, setFSubId] = useState('');
  const [schoolSubs, setSchoolSubs] = useState<SchoolSubscriptionRecord[]>([]);
  const [fAmount, setFAmount] = useState('');
  const [fCurrency, setFCurrency] = useState('INR');
  const [fStatus, setFStatus] = useState<'paid' | 'pending' | 'failed'>('paid');
  const [fRefNo, setFRefNo] = useState('');
  const [fPaidAt, setFPaidAt] = useState('');
  const [fError, setFError] = useState<string | null>(null);
  const [fBusy, setFBusy] = useState(false);

  const loadSchools = useCallback(async () => {
    try {
      const res = await platformService.listSchools({ page: 1, limit: 100 });
      setSchools(res.items);
    } catch {
      // Non-fatal
    }
  }, []);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [payRes, ovRes] = await Promise.all([
        sa3Service.listPayments({
          page,
          limit: PAGE_SIZE,
          ...(schoolFilter ? { schoolId: schoolFilter } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        }),
        dashboardService.getPlatformOverview(),
      ]);
      setPayments(payRes.items);
      setTotalItems(payRes.pagination.total);
      setTotalPages(Math.max(1, payRes.pagination.totalPages));
      setTotalRevenue(ovRes.totalRevenue);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load payment ledger.'));
    } finally {
      setLoading(false);
    }
  }, [page, schoolFilter, statusFilter]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const loadSubsForSchool = async (schoolId: string) => {
    if (!schoolId) {
      setSchoolSubs([]);
      return;
    }
    try {
      const res = await sa3Service.listSubscriptions({ schoolId, page: 1, limit: 50 });
      setSchoolSubs(res.items);
    } catch {
      setSchoolSubs([]);
    }
  };

  const openRecordPayment = () => {
    const initialSchool = schoolFilter || schools[0]?.id || '';
    setFSchoolId(initialSchool);
    setFSubId('');
    setFAmount('');
    setFCurrency('INR');
    setFStatus('paid');
    setFRefNo('');
    setFPaidAt(new Date().toISOString().slice(0, 10));
    setFError(null);
    setFormOpen(true);
    if (initialSchool) void loadSubsForSchool(initialSchool);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFError(null);
    const amount = Number(fAmount);
    if (!fSchoolId) {
      setFError('Select a school.');
      return;
    }
    if (Number.isNaN(amount) || amount <= 0) {
      setFError('Amount must be greater than zero.');
      return;
    }
    if (fRefNo.trim().length < 3) {
      setFError('Reference number must be at least 3 characters.');
      return;
    }
    setFBusy(true);
    try {
      await sa3Service.createPayment({
        schoolId: fSchoolId,
        subscriptionId: fSubId || null,
        amount,
        currency: fCurrency.trim().toUpperCase(),
        status: fStatus,
        referenceNo: fRefNo.trim(),
        paidAt: fPaidAt || null,
      });
      showToast('success', `Recorded manual ledger entry "${fRefNo.trim()}".`);
      setFormOpen(false);
      await loadPayments();
    } catch (err) {
      setFError(extractApiError(err, 'Failed to record manual payment entry.'));
    } finally {
      setFBusy(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.referenceNo.toLowerCase().includes(q) ||
        (p.school?.name || '').toLowerCase().includes(q) ||
        (p.school?.code || '').toLowerCase().includes(q)
    );
  }, [payments, search]);

  const paidOnPage = payments
    .filter((p) => p.status === 'paid')
    .reduce((acc, p) => acc + p.amount, 0);

  const columns: Array<DataColumn<PaymentRecordItem>> = [
    {
      key: 'ref',
      header: 'Reference',
      render: (p) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{p.referenceNo}</p>
          <StatusBadge label="Manual Ledger" variant="neutral" className="mt-1" />
        </div>
      ),
    },
    {
      key: 'school',
      header: 'School',
      render: (p) => (
        <div>
          <p className="font-medium text-slate-900">{p.school?.name || p.schoolId}</p>
          <p className="font-mono text-xs text-slate-500">{p.school?.code || ''}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      className: 'whitespace-nowrap font-semibold tabular-nums text-slate-900',
      render: (p) => `${p.currency} ${p.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => (
        <StatusBadge
          label={p.status}
          variant={p.status === 'paid' ? 'success' : p.status === 'pending' ? 'warning' : 'danger'}
        />
      ),
    },
    {
      key: 'date',
      header: 'Paid / Created',
      className: 'whitespace-nowrap text-xs text-slate-500',
      render: (p) =>
        p.paidAt
          ? new Date(p.paidAt).toLocaleDateString()
          : new Date(p.createdAt).toLocaleDateString(),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Payment Monitoring</h2>
          <p className="mt-1 text-sm text-slate-600">
            Review recorded payment entries and add verified manual ledger transactions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadPayments()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            disabled={schools.length === 0}
            onClick={openRecordPayment}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record Manual Payment
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          <strong>Manual Ledger Mode:</strong> No external payment gateway (Razorpay / Stripe) is
          configured yet. Entries below are manually recorded ledger records, not verified online
          gateway webhook transactions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Paid Revenue"
          value={totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          subtitle="Platform-wide paid manual entries"
          tone="emerald"
          icon={<IndianRupee className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard label="Ledger Records" value={totalItems} subtitle="Matching current filters" tone="blue" />
        <StatCard
          label="Paid (This Page)"
          value={paidOnPage.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          tone="slate"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter this page by reference or school..."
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
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | 'paid' | 'pending' | 'failed');
            setPage(1);
          }}
          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={filteredRows}
        rowKey={(p) => p.id}
        loading={loading}
        loadingMessage="Loading payment ledger..."
        error={error}
        onRetry={() => void loadPayments()}
        emptyTitle="No payment records found"
        emptyDescription="Use Record Manual Payment to log verified offline or bank-transfer receipts."
        page={page}
        totalPages={totalPages}
        totalItems={totalItems}
        onPageChange={setPage}
      />

      <Modal
        open={formOpen}
        title="Record Manual Payment Ledger Entry"
        subtitle="Creates an internal ledger record (not a live gateway charge)."
        busy={fBusy}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {fError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {fError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">School</label>
            <select
              required
              value={fSchoolId}
              onChange={(e) => {
                setFSchoolId(e.target.value);
                setFSubId('');
                void loadSubsForSchool(e.target.value);
              }}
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
            <label className="block text-sm font-medium text-slate-700">Subscription (optional)</label>
            <select
              value={fSubId}
              onChange={(e) => setFSubId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">None / Unlinked</option>
              {schoolSubs.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.plan?.name || sub.planId} ({sub.status})
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">Amount</label>
              <input type="number" min={0.01} step="0.01" required value={fAmount} onChange={(e) => setFAmount(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Currency</label>
              <input type="text" minLength={3} maxLength={6} required value={fCurrency} onChange={(e) => setFCurrency(e.target.value.toUpperCase())} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm uppercase" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Status</label>
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value as 'paid' | 'pending' | 'failed')} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Reference Number</label>
              <input type="text" required minLength={3} value={fRefNo} onChange={(e) => setFRefNo(e.target.value)} placeholder="e.g. NEFT-2026-001" className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Paid Date (optional)</label>
              <input type="date" value={fPaidAt} onChange={(e) => setFPaidAt(e.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" disabled={fBusy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {fBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Record Entry
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
