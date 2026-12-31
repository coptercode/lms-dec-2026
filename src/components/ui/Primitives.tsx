import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Lock,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}> = ({ children, className = '', onClick }) => (
  <div
    onClick={onClick}
    className={`bg-white border border-[var(--lms-border)] rounded-xl shadow-[0_1px_2px_rgba(20,33,61,0.05)] ${
      onClick ? 'cursor-pointer hover:border-[var(--lms-accent)]/60 transition-colors' : ''
    } ${className}`}
  >
    {children}
  </div>
);

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger' | 'success' | 'outline';
    size?: 'sm' | 'md' | 'lg';
    loading?: boolean;
  }
> = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  ...props
}) => {
  const variants = {
    primary: 'bg-[var(--lms-primary)] text-white hover:bg-[var(--lms-primary-hover)] active:bg-[#0b1325] border border-[var(--lms-primary)]',
    secondary: 'bg-[var(--lms-secondary)] text-[var(--lms-primary)] hover:bg-[#e8dede] active:bg-[#ddd1d1] border border-[var(--lms-border)]',
    accent: 'bg-[var(--lms-accent)] text-[#14213D] font-semibold hover:bg-[var(--lms-accent-hover)] border border-[var(--lms-accent)]',
    outline: 'bg-white text-[var(--lms-primary)] hover:bg-[var(--lms-secondary)] active:bg-[#e8dede] border border-[var(--lms-border)]',
    ghost: 'bg-transparent text-[var(--lms-primary)] hover:bg-[var(--lms-secondary)] active:bg-[#e8dede] border border-transparent',
    danger: 'bg-[var(--lms-error)] text-white hover:bg-[#b91c1c] active:bg-[#991b1b] border border-[var(--lms-error)]',
    success: 'bg-[var(--lms-success)] text-white hover:bg-[#15803d] active:bg-[#166534] border border-[var(--lms-success)]',
  };
  const sizes = {
    sm: 'text-xs px-2.5 py-1.5 rounded-lg gap-1.5',
    md: 'text-sm px-3.5 py-2 rounded-lg gap-2',
    lg: 'text-sm px-5 py-2.5 rounded-lg gap-2 font-medium',
  };
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span className="h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
      )}
      {children}
    </button>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'primary' | 'sand' | 'coral';
  className?: string;
}> = ({ children, tone = 'slate', className = '' }) => {
  const tones = {
    slate: 'bg-[var(--lms-secondary)] text-[var(--lms-muted)] border-[var(--lms-border)]',
    primary: 'bg-[var(--lms-primary)]/10 text-[var(--lms-primary)] border-[var(--lms-primary)]/20',
    sand: 'bg-[var(--lms-secondary)] text-[var(--lms-primary)] border-[var(--lms-border)]',
    coral: 'bg-[var(--lms-accent)]/20 text-[#14213D] border-[var(--lms-accent)]/40 font-semibold',
    blue: 'bg-[#2563EB]/10 text-[#1d4ed8] border-[#2563EB]/25',
    green: 'bg-[#16A34A]/10 text-[#15803d] border-[#16A34A]/25',
    amber: 'bg-[#F59E0B]/15 text-[#b45309] border-[#F59E0B]/30',
    red: 'bg-[#DC2626]/10 text-[#b91c1c] border-[#DC2626]/25',
    violet: 'bg-[#FF6B5B]/15 text-[#14213D] border-[#FF6B5B]/35',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full border ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const ProgressBar: React.FC<{
  value: number;
  max?: number;
  color?: 'blue' | 'green' | 'amber' | 'red' | 'slate' | 'primary' | 'coral';
  height?: 'sm' | 'md';
  showLabel?: boolean;
  label?: string;
}> = ({ value, max = 100, color = 'coral', height = 'sm', showLabel = false, label }) => {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  const colors = {
    coral: 'bg-[var(--lms-accent)]',
    primary: 'bg-[var(--lms-primary)]',
    blue: 'bg-[#2563EB]',
    green: 'bg-[#16A34A]',
    amber: 'bg-[#F59E0B]',
    red: 'bg-[#DC2626]',
    slate: 'bg-[#64748B]',
  };
  return (
    <div className="w-full">
      {(showLabel || label) && (
        <div className="flex items-center justify-between text-xs text-[var(--lms-muted)] mb-1">
          <span>{label}</span>
          <span className="font-medium tabular-nums text-[var(--lms-primary)]">{pct}%</span>
        </div>
      )}
      <div
        className={`w-full bg-[var(--lms-secondary)] rounded-full overflow-hidden border border-[var(--lms-border)] ${
          height === 'sm' ? 'h-2' : 'h-2.5'
        }`}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${colors[color]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'primary' | 'coral';
  trend?: string;
}> = ({ label, value, sublabel, icon, tone = 'primary', trend }) => {
  const iconBg = {
    slate: 'bg-[var(--lms-secondary)] text-[var(--lms-muted)] border border-[var(--lms-border)]',
    primary: 'bg-[var(--lms-primary)]/10 text-[var(--lms-primary)]',
    coral: 'bg-[var(--lms-accent)]/20 text-[#14213D]',
    blue: 'bg-[#2563EB]/10 text-[#2563EB]',
    green: 'bg-[#16A34A]/10 text-[#16A34A]',
    amber: 'bg-[#F59E0B]/15 text-[#b45309]',
    red: 'bg-[#DC2626]/10 text-[#DC2626]',
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--lms-muted)] truncate">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-[var(--lms-primary)] tabular-nums">
            {value}
          </p>
          {sublabel && <p className="mt-1 text-xs text-[var(--lms-muted)] truncate">{sublabel}</p>}
        </div>
        {icon && (
          <div className={`shrink-0 p-2 rounded-lg ${iconBg[tone]}`}>{icon}</div>
        )}
      </div>
      {trend && (
        <div className="mt-2 pt-2 border-t border-[var(--lms-border)] text-[11px] font-medium text-[var(--lms-muted)]">
          {trend}
        </div>
      )}
    </Card>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
    <div>
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--lms-primary)]">{title}</h1>
      {subtitle && <p className="text-sm text-[var(--lms-muted)] mt-0.5">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}> = ({ open, onClose, title, subtitle, children, footer, size = 'md' }) => {
  if (!open) return null;
  const maxW = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#14213D]/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`bg-white border border-[var(--lms-border)] rounded-xl shadow-xl w-full ${maxW[size]} max-h-[90vh] flex flex-col`}>
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--lms-border)] bg-[var(--lms-primary)] text-white rounded-t-xl">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle && <p className="text-xs text-[#F4EDED]/80 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#F4EDED]/80 hover:text-white hover:bg-white/10"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-[var(--lms-border)] bg-[var(--lms-secondary)]/60 rounded-b-xl flex flex-wrap justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: 'danger' | 'primary';
}> = ({ open, onClose, onConfirm, title, description, confirmLabel = 'Confirm', variant = 'danger' }) => (
  <Modal
    open={open}
    onClose={onClose}
    title={title}
    size="sm"
    footer={
      <>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button
          variant={variant}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
      </>
    }
  >
    <p className="text-sm text-[var(--lms-muted)] leading-relaxed">{description}</p>
  </Modal>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-4 border border-dashed border-[var(--lms-border)] rounded-xl bg-white">
    <div className="p-3 rounded-full bg-[var(--lms-secondary)] text-[var(--lms-primary)] mb-3">
      {icon ?? <Info className="h-5 w-5" />}
    </div>
    <h3 className="text-sm font-semibold text-[var(--lms-primary)]">{title}</h3>
    <p className="text-xs text-[var(--lms-muted)] mt-1 max-w-sm">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ForbiddenState: React.FC<{ moduleName: string; roleName: string }> = ({ moduleName, roleName }) => (
  <div className="flex flex-col items-center justify-center text-center py-16 px-4 border border-[#DC2626]/30 rounded-xl bg-[#DC2626]/5">
    <div className="p-3 rounded-full bg-[#DC2626]/15 text-[#DC2626] mb-3">
      <ShieldAlert className="h-6 w-6" />
    </div>
    <h2 className="text-base font-semibold text-[var(--lms-primary)]">Access Restricted (403)</h2>
    <p className="text-sm text-[var(--lms-muted)] mt-1 max-w-md">
      Your active role (<strong className="text-[var(--lms-primary)]">{roleName}</strong>) is not authorized to access <strong className="text-[var(--lms-primary)]">{moduleName}</strong>.
      Only authorized modules and records are displayed for your role.
    </p>
  </div>
);

export const OfflineBanner: React.FC<{ onRetry?: () => void }> = ({ onRetry }) => (
  <div className="bg-[var(--lms-accent)]/20 border-b border-[var(--lms-accent)]/40 px-4 py-2 text-xs text-[var(--lms-primary)] flex flex-wrap items-center justify-between gap-2">
    <span className="inline-flex items-center gap-2 font-medium">
      <WifiOff className="h-3.5 w-3.5 text-[var(--lms-primary)]" />
      Offline Learning Mode active — Downloaded notes &amp; saved drafts remain available. Changes will sync when online.
    </span>
    {onRetry && (
      <button onClick={onRetry} className="underline font-semibold text-[var(--lms-primary)]">
        Reconnect
      </button>
    )}
  </div>
);

export const InlineAlert: React.FC<{
  tone: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tone, title, children, className = '' }) => {
  const styles = {
    info: 'bg-[#2563EB]/8 border-[#2563EB]/25 text-[var(--lms-primary)]',
    success: 'bg-[#16A34A]/8 border-[#16A34A]/25 text-[var(--lms-primary)]',
    warning: 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[var(--lms-primary)]',
    error: 'bg-[#DC2626]/8 border-[#DC2626]/25 text-[var(--lms-primary)]',
  };
  const icons = {
    info: <Info className="h-4 w-4 shrink-0 text-[#2563EB] mt-0.5" />,
    success: <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A] mt-0.5" />,
    warning: <AlertCircle className="h-4 w-4 shrink-0 text-[#F59E0B] mt-0.5" />,
    error: <Lock className="h-4 w-4 shrink-0 text-[#DC2626] mt-0.5" />,
  };
  return (
    <div className={`flex gap-2.5 p-3 rounded-lg border text-xs leading-relaxed ${styles[tone]} ${className}`}>
      {icons[tone]}
      <div>
        {title && <p className="font-semibold mb-0.5 text-[var(--lms-primary)]">{title}</p>}
        <div className="text-[var(--lms-primary)]/85">{children}</div>
      </div>
    </div>
  );
};

export const Tabs: React.FC<{
  tabs: { id: string; label: string; badge?: string | number }[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ tabs, active, onChange, className = '' }) => (
  <div className={`border-b border-[var(--lms-border)] overflow-x-auto ${className}`}>
    <div className="flex flex-wrap sm:flex-nowrap gap-0.5 min-w-0 sm:min-w-max" role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              isActive
                ? 'border-[var(--lms-accent)] text-[var(--lms-primary)]'
                : 'border-transparent text-[var(--lms-muted)] hover:text-[var(--lms-primary)] hover:border-[var(--lms-border)]'
            }`}
          >
            {tab.label}
            {tab.badge !== undefined && (
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  isActive
                    ? 'bg-[var(--lms-accent)]/25 text-[var(--lms-primary)]'
                    : 'bg-[var(--lms-secondary)] text-[var(--lms-muted)] border border-[var(--lms-border)]'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  </div>
);

export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
}> = ({ page, totalPages, onPageChange }) => (
  <div className="flex items-center justify-between gap-2 text-xs text-[var(--lms-muted)]">
    <span>
      Page <strong className="text-[var(--lms-primary)] tabular-nums">{page}</strong> of{' '}
      <strong className="text-[var(--lms-primary)] tabular-nums">{totalPages}</strong>
    </span>
    <div className="flex items-center gap-1">
      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <ChevronLeft className="h-3.5 w-3.5" /> Prev
      </Button>
      <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
        Next <ChevronRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  </div>
);

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-2.5 animate-pulse" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-12 rounded-lg bg-[var(--lms-secondary)] border border-[var(--lms-border)]" />
    ))}
  </div>
);
