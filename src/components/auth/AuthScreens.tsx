import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
  UserCheck,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { ROLE_ORDER, ROLES } from '../../data/roles';
import { ACADEMIC_YEARS, BOARDS, SCHOOLS } from '../../data/boards';
import { BoardId, ClassLevel, UserRole } from '../../types/lms';
import { InlineAlert } from '../ui/Primitives';
import authHeroImg from '../../assets/auth-hero.jpg';
import './auth.css';

type AuthView = 'signin' | 'register' | 'otp' | 'forgot' | 'reset' | 'select_context';

export const AuthScreens: React.FC = () => {
  const { signIn, pushToast } = useLMS();
  const [view, setView] = useState<AuthView>('signin');
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [email, setEmail] = useState('kavya.s@cvmhs.edu.in');
  const [password, setPassword] = useState('••••••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Registration & Academic Context
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [otp, setOtp] = useState(['4', '8', '2', '9', '1', '0']);
  const [school, setSchool] = useState(SCHOOLS[0].name);
  const [board, setBoard] = useState<BoardId>('TN_STATE');
  const [classLevel, setClassLevel] = useState<ClassLevel>(12);
  const [academicYear, setAcademicYear] = useState(ACADEMIC_YEARS[0]);
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const switchView = (next: AuthView) => {
    setError('');
    setView(next);
  };

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    const identifier = email.trim();
    if (!identifier) {
      setError('Enter your email address or username.');
      return;
    }
    if (!password) {
      setError('Enter your password to continue.');
      return;
    }
    setError('');
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setView('select_context');
    }, 350);
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms and Conditions to continue.');
      return;
    }
    setError('');
    pushToast('Preview only. No OTP was sent.', 'info');
    setView('otp');
  };

  const handleRolePick = (roleId: UserRole) => {
    setSelectedRole(roleId);
    setEmail(ROLES[roleId].defaultUser.email);
    setBoard(ROLES[roleId].defaultUser.board);
    setClassLevel(ROLES[roleId].defaultUser.classLevel);
    setSchool(ROLES[roleId].defaultUser.school);
  };

  const availableClasses = BOARDS[board].classes;

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row overflow-x-clip bg-[var(--lms-secondary)]">
      {/* Left Section — 55% Educational Hero */}
      <section
        className="relative lg:w-[55%] auth-hero-bg text-white overflow-hidden flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-9 lg:px-12 lg:py-10 xl:px-16"
        aria-label="LMS Overview"
      >
        {/* Subtle decorative pattern & ambient glows */}
        <div className="auth-dot-pattern absolute inset-0 opacity-60 pointer-events-none" aria-hidden="true" />
        <div
          className="auth-anim-glow absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[var(--lms-accent)]/20 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="auth-anim-glow absolute -bottom-28 right-0 h-80 w-80 rounded-full bg-[var(--lms-accent)]/15 blur-3xl pointer-events-none"
          style={{ animationDelay: '3s' }}
          aria-hidden="true"
        />
        {/* Decorative geometric rings */}
        <div
          className="hidden lg:block absolute top-14 right-12 h-28 w-28 rounded-full border border-white/10 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="hidden lg:block absolute bottom-20 left-10 h-16 w-16 rounded-2xl border border-[var(--lms-accent)]/25 rotate-12 pointer-events-none"
          aria-hidden="true"
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between auth-anim-enter">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl bg-[var(--lms-accent)] flex items-center justify-center shadow-lg shadow-[#FF6B5B]/25">
              <GraduationCap className="h-5 w-5 sm:h-6 sm:w-6 text-[#14213D]" />
            </div>
            <div>
              <p className="text-lg sm:text-xl font-bold tracking-tight text-white leading-none">LMS</p>
              <p className="text-[11px] text-[#F4EDED]/75 mt-1">Academic Learning Platform</p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-medium text-[#F4EDED]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--lms-accent)]" />
            <span>Classes 9–12</span>
          </div>
        </div>

        {/* Hero Copy + Layered Student Photography & Floating Cards */}
        <div className="relative z-10 my-6 lg:my-auto py-2 lg:py-6 flex flex-col gap-6 lg:gap-7">
          <div className="max-w-xl auth-anim-enter">
            <h1 className="text-3xl sm:text-4xl xl:text-[44px] font-bold tracking-tight leading-[1.12] text-white">
              Learn Today.{' '}
              <span className="text-[var(--lms-accent)]">Lead Tomorrow.</span>
            </h1>
            <p className="mt-3 sm:mt-4 text-sm sm:text-[15px] text-[#F4EDED]/80 leading-relaxed max-w-lg">
              Discover personalized learning, interactive lessons and exciting challenges designed to help you achieve more.
            </p>
          </div>

          {/* Layered Photo Stage (Desktop & Tablet) */}
          <div className="relative hidden md:block max-w-[580px] w-full mx-auto lg:mx-0 pt-3 pb-4 px-2 lg:px-4 auth-anim-enter-delay">
            {/* Soft back layer frame */}
            <div
              className="absolute inset-x-8 top-6 bottom-2 rounded-3xl bg-[var(--lms-accent)]/20 border border-white/10 -rotate-1 pointer-events-none"
              aria-hidden="true"
            />

            {/* Main Photography Card */}
            <div className="relative rounded-3xl overflow-hidden border border-white/20 shadow-2xl shadow-black/40 aspect-[4/3] bg-[#0f1930]">
              <img
                src={authHeroImg}
                alt="Students collaborating on a laptop with textbooks and digital tools"
                className="w-full h-full object-cover object-center"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#14213D]/65 via-transparent to-[#14213D]/20 pointer-events-none"
                aria-hidden="true"
              />
            </div>

            {/* Floating Card 1: Learning Progress */}
            <div className="auth-glass-card auth-anim-float-1 hidden lg:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl absolute -top-2 -left-3 z-20 min-w-[178px]">
              <div className="h-9 w-9 rounded-xl bg-[#14213D] text-white flex items-center justify-center shrink-0">
                <TrendingUp className="h-4 w-4 text-[var(--lms-accent)]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-[#14213D] leading-tight">Learning Progress</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-[#E2DADA] overflow-hidden">
                    <div className="h-full w-[86%] rounded-full bg-[var(--lms-accent)]" />
                  </div>
                  <span className="text-[10px] font-bold text-[#14213D] tabular-nums">86%</span>
                </div>
              </div>
            </div>

            {/* Floating Card 2: AI-Powered Learning */}
            <div className="auth-glass-card auth-anim-float-2 hidden lg:flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl absolute top-6 -right-4 z-20">
              <div className="h-9 w-9 rounded-xl bg-[var(--lms-accent)]/15 text-[var(--lms-accent)] flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#14213D] leading-tight">AI-Powered Learning</p>
                <p className="text-[10px] text-[#64748B] mt-0.5">Personalized tutoring</p>
              </div>
            </div>

            {/* Floating Card 3: Practice Assessments */}
            <div className="auth-glass-card-dark auth-anim-float-3 hidden lg:flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl absolute bottom-10 -left-4 z-20 text-white">
              <div className="h-9 w-9 rounded-xl bg-[var(--lms-accent)] text-[#14213D] flex items-center justify-center shrink-0">
                <ClipboardCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-white leading-tight">Practice Assessments</p>
                <p className="text-[10px] text-[#F4EDED]/75 mt-0.5">Timed topic &amp; chapter tests</p>
              </div>
            </div>

            {/* Floating Card 4: Academic Achievements */}
            <div className="auth-glass-card auth-anim-float-4 hidden lg:flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl absolute bottom-14 -right-5 z-20">
              <div className="h-9 w-9 rounded-xl bg-[#F4EDED] text-[#14213D] flex items-center justify-center shrink-0">
                <Award className="h-4 w-4 text-[var(--lms-accent)]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#14213D] leading-tight">Academic Achievements</p>
                <p className="text-[10px] text-[#64748B] mt-0.5">Earn badges &amp; rewards</p>
              </div>
            </div>

            {/* Floating Card 5: Course Completion */}
            <div className="auth-glass-card auth-anim-float-5 flex items-center gap-2.5 px-3.5 py-2 rounded-full absolute -bottom-1 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap">
              <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />
              <span className="text-[11px] font-semibold text-[#14213D]">Course Completion</span>
              <span className="px-2 py-0.5 rounded-full bg-[#14213D] text-white text-[10px] font-semibold tabular-nums">
                4 / 5 Units
              </span>
            </div>
          </div>

          {/* Mobile Compact Banner Photo + Feature Pills */}
          <div className="md:hidden space-y-3 auth-anim-enter-delay">
            <div className="relative rounded-2xl overflow-hidden border border-white/15 shadow-lg aspect-[16/9]">
              <img
                src={authHeroImg}
                alt="Students collaborating on a laptop with textbooks"
                className="w-full h-full object-cover object-center"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#14213D]/60 via-transparent to-transparent"
                aria-hidden="true"
              />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-medium text-white">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#14213D]/80 backdrop-blur-sm border border-white/15">
                  <TrendingUp className="h-3 w-3 text-[var(--lms-accent)]" />
                  86% Progress
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#14213D]/80 backdrop-blur-sm border border-white/15">
                  <CheckCircle2 className="h-3 w-3 text-[#16A34A]" />
                  4/5 Units
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'AI-Powered Learning', icon: <Sparkles className="h-3 w-3 text-[var(--lms-accent)]" /> },
                { label: 'Achievements', icon: <Award className="h-3 w-3 text-[var(--lms-accent)]" /> },
              ].map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-[#F4EDED]"
                >
                  {item.icon}
                  {item.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Supported Boards Footer */}
        <div className="relative z-10 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#F4EDED]/75">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(BOARDS) as BoardId[]).map((bId) => (
              <span
                key={bId}
                className="px-2.5 py-1 rounded-full bg-white/8 border border-white/12 text-[#F4EDED]/90 font-medium"
              >
                {BOARDS[bId].shortName}
              </span>
            ))}
          </div>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[#F4EDED]/70">
            <BookOpen className="h-3.5 w-3.5 text-[var(--lms-accent)]" />
            English &amp; தமிழ் · 8 Role Portals
          </span>
        </div>
      </section>

      {/* Right Section — 45% Authentication Form */}
      <main className="flex-1 lg:w-[45%] auth-form-bg flex items-center justify-center p-5 sm:p-8 lg:p-10 xl:p-14">
        <div className="w-full max-w-[460px]">
          <p role="note" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            Preview only. Sign-in services are offline. Use sample details only.
          </p>
          <div
            key={view}
            className="auth-form-shell auth-anim-swap bg-white border border-[var(--lms-border)] rounded-3xl p-6 sm:p-8"
          >
            {/* SIGN IN */}
            {view === 'signin' && (
              <>
                <div className="mb-6">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--lms-accent)]">
                    LMS Portal Access
                  </p>
                  <h2 className="mt-1.5 text-2xl sm:text-[26px] font-bold tracking-tight text-[#14213D]">
                    Welcome Back
                  </h2>
                  <p className="mt-1.5 text-sm text-[#64748B]">
                    Sign in to continue your learning journey and access your portal.
                  </p>
                </div>

                {/* Role Selection */}
                <div className="mb-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
                    Select Role
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {ROLE_ORDER.map((rId) => (
                      <button
                        type="button"
                        key={rId}
                        onClick={() => handleRolePick(rId)}
                        className={`px-2 py-2 rounded-xl text-[11px] font-medium border text-center transition-all ${
                          selectedRole === rId
                            ? 'bg-[var(--lms-accent)]/14 border-[var(--lms-accent)] text-[#14213D] font-semibold shadow-sm'
                            : 'bg-[#FBF9F9] border-[var(--lms-border)] text-[#64748B] hover:bg-[var(--lms-secondary)] hover:text-[#14213D]'
                        }`}
                      >
                        {ROLES[rId].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSignIn} className="space-y-4">
                  {error && <InlineAlert tone="error">{error}</InlineAlert>}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                      Email Address or Username
                    </label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-email"
                        type="text"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@school.edu.in"
                        autoComplete="username"
                        className="auth-input pl-10 pr-3.5 py-2.5 text-sm"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        className="auth-input pl-10 pr-11 py-2.5 text-sm"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#64748B] hover:text-[#14213D] transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label className="inline-flex items-center gap-2 text-xs text-[#64748B] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 rounded border-[#CFC4C4] accent-[#FF6B5B] cursor-pointer"
                      />
                      <span>Remember Me</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => switchView('forgot')}
                      className="text-xs font-semibold text-[var(--lms-accent)] hover:text-[#e55242] hover:underline"
                    >
                      Forgot Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="auth-primary-btn w-full h-11 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-70 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <>
                        <span>Sign In</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                <div className="mt-6 pt-5 border-t border-[var(--lms-border)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                  <p className="text-[#64748B]">
                    New to LMS?{' '}
                    <button
                      type="button"
                      onClick={() => switchView('register')}
                      className="font-semibold text-[var(--lms-accent)] hover:text-[#e55242] hover:underline"
                    >
                      Create Account
                    </button>
                  </p>
                  <button
                    type="button"
                    onClick={() => switchView('otp')}
                    className="font-medium text-[#14213D] hover:text-[var(--lms-accent)] transition-colors"
                  >
                    Sign in with OTP
                  </button>
                </div>
              </>
            )}

            {/* REGISTER */}
            {view === 'register' && (
              <>
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#14213D] mb-4 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Sign In</span>
                </button>

                <div className="mb-5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--lms-accent)]">
                    Get Started
                  </p>
                  <h2 className="mt-1.5 text-2xl sm:text-[26px] font-bold tracking-tight text-[#14213D]">
                    Create Your Account
                  </h2>
                  <p className="mt-1 text-sm text-[#64748B]">
                    Register with your school-issued details to begin learning.
                  </p>
                </div>

                <form onSubmit={handleRegister} className="space-y-3.5">
                  {error && <InlineAlert tone="error">{error}</InlineAlert>}

                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-[#14213D] mb-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-name"
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="e.g., Priya Ramanathan"
                        className="auth-input pl-10 pr-3.5 py-2.5 text-sm"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-email" className="block text-xs font-semibold text-[#14213D] mb-1">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@school.edu.in"
                          className="auth-input pl-10 pr-3 py-2.5 text-sm"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#14213D] mb-1">
                        Mobile Number
                      </label>
                      <div className="relative">
                        <Phone className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-phone"
                          type="tel"
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          placeholder="+91 98400 00000"
                          className="auth-input pl-10 pr-3 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-pass" className="block text-xs font-semibold text-[#14213D] mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-pass"
                          type={showRegPassword ? 'text' : 'password'}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Min. 6 characters"
                          autoComplete="new-password"
                          className="auth-input pl-10 pr-10 py-2.5 text-sm"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#14213D]"
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        >
                          {showRegPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#14213D] mb-1">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-confirm"
                          type={showRegConfirmPassword ? 'text' : 'password'}
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          autoComplete="new-password"
                          className="auth-input pl-10 pr-10 py-2.5 text-sm"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#14213D]"
                          aria-label={showRegConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          {showRegConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-role" className="block text-xs font-semibold text-[#14213D] mb-1">
                      Role
                    </label>
                    <select
                      id="reg-role"
                      value={selectedRole === 'parent' || selectedRole === 'teacher' ? selectedRole : 'student'}
                      onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                      className="auth-input px-3.5 py-2.5 text-sm"
                    >
                      <option value="student">Student</option>
                      <option value="parent">Parent / Guardian</option>
                      <option value="teacher">Teacher / Faculty (Approval Required)</option>
                    </select>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#64748B] pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#CFC4C4] accent-[#FF6B5B] shrink-0 cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      I agree to the{' '}
                      <span className="font-semibold text-[#14213D]">Terms and Conditions</span>{' '}
                      and institutional privacy policy.
                    </span>
                  </label>

                  <button
                    type="submit"
                    className="auth-primary-btn w-full h-11 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Create Account</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                <div className="mt-5 pt-4 border-t border-[var(--lms-border)] text-center text-xs text-[#64748B]">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchView('signin')}
                    className="font-semibold text-[var(--lms-accent)] hover:text-[#e55242] hover:underline"
                  >
                    Sign In
                  </button>
                </div>
              </>
            )}

            {/* OTP VERIFICATION */}
            {view === 'otp' && (
              <>
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#14213D] mb-4"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Sign In</span>
                </button>
                <div className="flex items-center gap-2.5 mb-1">
                  <div className="h-9 w-9 rounded-xl bg-[var(--lms-accent)]/15 text-[var(--lms-accent)] flex items-center justify-center">
                    <KeyRound className="h-4.5 w-4.5" />
                  </div>
                  <h2 className="text-xl font-bold text-[#14213D]">OTP Verification</h2>
                </div>
                <p className="text-sm text-[#64748B] mt-1">
                  Enter the 6-digit verification code sent to <strong className="text-[#14213D]">{email}</strong>.
                </p>
                <div className="mt-6 flex justify-between gap-2">
                  {otp.map((digit, i) => (
                    <input
                      key={i}
                      maxLength={1}
                      value={digit}
                      onChange={(e) => {
                        const next = [...otp];
                        next[i] = e.target.value.replace(/\D/g, '');
                        setOtp(next);
                      }}
                      className="auth-input w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-semibold tabular-nums"
                      aria-label={`OTP digit ${i + 1}`}
                    />
                  ))}
                </div>
                <div className="mt-5 flex items-center justify-between text-xs text-[#64748B]">
                  <span>
                    Code expires in <strong className="tabular-nums text-[#14213D]">04:42</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => pushToast('OTP delivery is not connected.', 'info')}
                    className="text-[var(--lms-accent)] font-semibold hover:underline"
                  >
                    Resend OTP
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => switchView('select_context')}
                  className="auth-primary-btn w-full h-11 mt-5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Verify &amp; Proceed</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}

            {/* FORGOT PASSWORD */}
            {view === 'forgot' && (
              <>
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#14213D] mb-4"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Sign In</span>
                </button>
                <h2 className="text-2xl font-bold text-[#14213D]">Forgot Password</h2>
                <p className="text-sm text-[#64748B] mt-1">
                  We will send a password reset link and OTP to your verified email.
                </p>
                <div className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                      Registered Email
                    </label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="forgot-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="auth-input pl-10 pr-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      pushToast('Reset service unavailable. No link was sent.', 'success');
                      switchView('reset');
                    }}
                    className="auth-primary-btn w-full h-11 rounded-xl text-sm font-semibold cursor-pointer"
                  >
                    Send Reset Instructions
                  </button>
                </div>
              </>
            )}

            {/* RESET PASSWORD */}
            {view === 'reset' && (
              <>
                <h2 className="text-2xl font-bold text-[#14213D]">Reset Password</h2>
                <p className="text-sm text-[#64748B] mt-1">
                  Create a strong password (minimum 10 characters with number &amp; symbol).
                </p>
                <div className="mt-5 space-y-3.5">
                  <div>
                    <label htmlFor="new-pass" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                      New Password
                    </label>
                    <input
                      id="new-pass"
                      type="password"
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="Enter new password"
                      className="auth-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="confirm-new-pass" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      id="confirm-new-pass"
                      type="password"
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                      placeholder="Re-enter password"
                      className="auth-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      pushToast('Preview only. Password was not changed.', 'warning');
                      switchView('signin');
                    }}
                    className="auth-primary-btn w-full h-11 rounded-xl text-sm font-semibold cursor-pointer"
                  >
                    Update Password &amp; Sign In
                  </button>
                </div>
              </>
            )}

            {/* SELECT ACADEMIC CONTEXT */}
            {view === 'select_context' && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--lms-accent)]/15 text-[#14213D] text-xs font-semibold">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--lms-accent)]" />
                    {ROLES[selectedRole].label}
                  </span>
                  <button
                    type="button"
                    onClick={() => switchView('signin')}
                    className="text-xs font-medium text-[#64748B] hover:text-[#14213D]"
                  >
                    Change Role
                  </button>
                </div>
                <h2 className="text-xl font-bold text-[#14213D]">School, Board, Class &amp; Academic Year</h2>
                <p className="text-sm text-[#64748B] mt-1">
                  Each education board maintains its own curriculum structure, grading scale, and syllabus mapping.
                </p>

                <div className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="ctx-school" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                      School / Institution
                    </label>
                    <select
                      id="ctx-school"
                      value={school}
                      onChange={(e) => setSchool(e.target.value)}
                      className="auth-input px-3.5 py-2.5 text-sm"
                    >
                      {SCHOOLS.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name} ({s.city})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#14213D] mb-1.5">Education Board</label>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {(Object.keys(BOARDS) as BoardId[]).map((bId) => (
                        <button
                          type="button"
                          key={bId}
                          onClick={() => {
                            setBoard(bId);
                            if (!BOARDS[bId].classes.includes(classLevel)) {
                              setClassLevel(BOARDS[bId].classes[0]);
                            }
                          }}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            board === bId
                              ? 'bg-[var(--lms-accent)]/12 border-[var(--lms-accent)] ring-1 ring-[var(--lms-accent)]'
                              : 'bg-[#FBF9F9] border-[var(--lms-border)] hover:bg-[var(--lms-secondary)]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#14213D]">{BOARDS[bId].shortName}</span>
                            {board === bId && <CheckCircle2 className="h-4 w-4 text-[var(--lms-accent)]" />}
                          </div>
                          <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">{BOARDS[bId].name}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#14213D] mb-1.5">Class</label>
                      <div className="flex gap-1.5">
                        {availableClasses.map((cl) => (
                          <button
                            type="button"
                            key={cl}
                            onClick={() => setClassLevel(cl)}
                            className={`flex-1 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                              classLevel === cl
                                ? 'bg-[#14213D] text-white border-[#14213D]'
                                : 'bg-white text-[#14213D] border-[var(--lms-border)] hover:bg-[var(--lms-secondary)]'
                            }`}
                          >
                            {cl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ctx-year" className="block text-xs font-semibold text-[#14213D] mb-1.5">
                        Academic Year
                      </label>
                      <select
                        id="ctx-year"
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        className="auth-input px-3.5 py-2 text-sm"
                      >
                        {ACADEMIC_YEARS.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <InlineAlert tone="info" title={`${BOARDS[board].shortName} Structure`}>
                    {BOARDS[board].assessmentStructure}
                  </InlineAlert>

                  <button
                    type="button"
                    onClick={() => signIn(selectedRole, school, board, classLevel, academicYear)}
                    className="auth-primary-btn w-full h-11 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Enter {ROLES[selectedRole].label} Portal</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
