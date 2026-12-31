import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Tone = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'violet';

const TONE_CLASSES: Record<Tone, { icon: string; value: string }> = {
  slate: { icon: 'bg-slate-100 text-slate-700', value: 'text-slate-900' },
  blue: { icon: 'bg-blue-100 text-blue-700', value: 'text-blue-900' },
  emerald: { icon: 'bg-emerald-100 text-emerald-700', value: 'text-emerald-800' },
  amber: { icon: 'bg-amber-100 text-amber-800', value: 'text-amber-900' },
  rose: { icon: 'bg-rose-100 text-rose-700', value: 'text-rose-800' },
  indigo: { icon: 'bg-indigo-100 text-indigo-700', value: 'text-indigo-900' },
  violet: { icon: 'bg-violet-100 text-violet-700', value: 'text-violet-900' },
};

interface StatCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
  tone?: Tone;
  to?: string;
}

export function StatCard({ label, value, subtitle, icon, tone = 'slate', to }: StatCardProps) {
  const styles = TONE_CLASSES[tone];
  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className={`mt-2 truncate text-2xl font-bold tabular-nums ${styles.value}`}>{value}</p>
        {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {icon && (
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${styles.icon}`}>
          {icon}
        </span>
      )}
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="block rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/30"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      {content}
    </div>
  );
}
