import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Eye, EyeOff, GraduationCap, ShieldCheck, Users } from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import { getHomePathForRole } from '../config/roles';

type ApiStatus = 'checking' | 'online' | 'offline';

export function LoginPage() {
  const { user, isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    let active = true;
    authService
      .checkHealth()
      .then((res) => {
        if (active) {
          setApiStatus(res.success && res.status === 'ok' && res.database === 'connected' ? 'online' : 'offline');
        }
      })
      .catch(() => {
        if (active) setApiStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  if (isAuthenticated && user) {
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const signedInUser = await login({ email: email.trim(), password });
      const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
      const target = from && from !== '/login' ? from : getHomePathForRole(signedInUser.role);
      navigate(target, { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const message = err.response?.data?.error;
        setError(typeof message === 'string' ? message : 'Unable to sign in. Please verify your credentials.');
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 lg:grid lg:grid-cols-2">
      {/* Left Brand / Landing Panel */}
      <section className="flex flex-col justify-between bg-slate-900 px-6 py-10 text-white sm:px-10 lg:px-14 lg:py-14">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <GraduationCap className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-bold tracking-tight">Multi-Board LMS</p>
              <p className="text-xs text-slate-300">TN State · CBSE · ICSE · ISC</p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              apiStatus === 'online'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                : apiStatus === 'offline'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  : 'border-slate-600 bg-slate-800 text-slate-300'
            }`}
            aria-live="polite"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                apiStatus === 'online'
                  ? 'bg-emerald-400'
                  : apiStatus === 'offline'
                    ? 'bg-rose-400'
                    : 'bg-slate-400'
              }`}
              aria-hidden="true"
            />
            {apiStatus === 'online'
              ? 'API Connected'
              : apiStatus === 'offline'
                ? 'API Offline'
                : 'Checking API…'}
          </span>
        </div>

        <div className="my-10 max-w-lg lg:my-0">
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            One platform for every board, school, and classroom.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-300">
            Secure, role-based access for administrators, faculty, students, and parents.
          </p>

          <dl className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/60 p-4">
              <BookOpen className="h-5 w-5 text-blue-400" aria-hidden="true" />
              <dt className="mt-3 text-sm font-semibold text-white">Structured Mastery</dt>
              <dd className="mt-1 text-xs text-slate-300">Board-aligned chapters &amp; strict progression.</dd>
            </div>
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/60 p-4">
              <Users className="h-5 w-5 text-emerald-400" aria-hidden="true" />
              <dt className="mt-3 text-sm font-semibold text-white">4 Role Portals</dt>
              <dd className="mt-1 text-xs text-slate-300">Tailored workspaces with school isolation.</dd>
            </div>
            <div className="rounded-xl border border-slate-700/80 bg-slate-800/60 p-4">
              <ShieldCheck className="h-5 w-5 text-amber-400" aria-hidden="true" />
              <dt className="mt-3 text-sm font-semibold text-white">Audit &amp; Security</dt>
              <dd className="mt-1 text-xs text-slate-300">JWT auth, revocation &amp; tenant guards.</dd>
            </div>
          </dl>
        </div>

        <p className="text-xs text-slate-400">
          Multi-Board LMS Backend API · Connected to{' '}
          <span className="font-mono text-slate-300">/api/v1</span>
        </p>
      </section>

      {/* Right Sign-In Form Panel */}
      <main className="flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 id="signin-heading" className="text-2xl font-bold tracking-tight text-slate-900">
              Sign in to your account
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              You will be redirected to your assigned role portal automatically.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <form method="post" onSubmit={handleSubmit} aria-labelledby="signin-heading" className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-800">
                Email address <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="name@school.edu"
                className="mt-1.5 block min-h-12 w-full rounded-lg border border-slate-400 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-800">
                Password <span className="text-rose-600" aria-hidden="true">*</span>
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  className="block min-h-12 w-full rounded-lg border border-slate-400 bg-white px-3.5 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex min-w-12 items-center justify-center rounded-r-lg text-slate-600 hover:text-slate-900"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-12 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-base font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">
            Have an invitation token?{' '}
            <Link to="/activate" className="font-semibold text-blue-600 hover:underline">
              Activate your account
            </Link>
          </p>
          <p className="mt-2 text-center text-xs text-slate-400">
            Accounts are provisioned by your platform Admin.
          </p>
        </div>
      </main>
    </div>
  );
}
