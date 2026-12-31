import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, GraduationCap, KeyRound, Loader2 } from 'lucide-react';
import { ROLE_CONFIG } from '../config/roles';
import { adminService } from '../services/adminService';
import { extractApiError } from '../services/subjectCatalogService';
import type { Role } from '../types/auth';

export function ActivateAccountPage() {
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [verifying, setVerifying] = useState(Boolean(initialToken));
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [inviteInfo, setInviteInfo] = useState<{
    email: string;
    fullName: string;
    role: Role;
    schoolName: string | null;
    expiresAt: string;
  } | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activated, setActivated] = useState(false);

  const runVerify = async (rawToken: string) => {
    const cleaned = rawToken.trim();
    if (cleaned.length < 16) {
      setVerifyError('Please enter a valid invitation token.');
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    try {
      const info = await adminService.verifyInvitation(cleaned);
      setInviteInfo(info);
      setFullName(info.fullName);
    } catch (err) {
      setInviteInfo(null);
      setVerifyError(extractApiError(err, 'Invitation token is invalid, expired, or already used.'));
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (initialToken) {
      void runVerify(initialToken);
    }
  }, [initialToken]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (password.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await adminService.acceptInvitation({
        token: token.trim(),
        password,
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      setActivated(true);
    } catch (err) {
      setSubmitError(extractApiError(err, 'Failed to activate account.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Activate Your Account</h1>
            <p className="text-xs text-slate-500">Multi-Board LMS secure invitation setup</p>
          </div>
        </div>

        {activated ? (
          <div className="mt-6 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Account activated</h2>
            <p className="text-sm text-slate-600">
              Your password has been securely set. You can now sign in to your portal.
            </p>
            <Link
              to="/login"
              className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Go to Sign In
            </Link>
          </div>
        ) : !inviteInfo ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-slate-600">
              Enter your single-use invitation token to verify your details and set up your password.
            </p>
            {verifyError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{verifyError}</span>
              </div>
            )}
            <div>
              <label htmlFor="invite-token" className="block text-sm font-medium text-slate-700">
                Invitation Token
              </label>
              <input
                id="invite-token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your invitation token"
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs"
              />
            </div>
            <button
              type="button"
              disabled={verifying || token.trim().length < 16}
              onClick={() => void runVerify(token)}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              )}
              Verify Token
            </button>
            <p className="text-center text-xs text-slate-500">
              Already activated?{' '}
              <Link to="/login" className="font-semibold text-blue-600 hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        ) : (
          <form onSubmit={handleAccept} className="mt-6 space-y-4">
            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900">
              <p className="font-semibold">{inviteInfo.email}</p>
              <p className="mt-0.5">
                Role: <strong>{ROLE_CONFIG[inviteInfo.role]?.label || inviteInfo.role}</strong>
                {inviteInfo.schoolName ? ` · ${inviteInfo.schoolName}` : ' · Platform'}
              </p>
              <p className="mt-0.5 text-blue-700">
                Expires {new Date(inviteInfo.expiresAt).toLocaleString()}
              </p>
            </div>

            {submitError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {submitError}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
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
              <label className="block text-sm font-medium text-slate-700">New Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Confirm Password</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Complete Account Setup
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
