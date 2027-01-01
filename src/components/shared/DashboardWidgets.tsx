import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';

export type PastelTone = 'orange' | 'blue' | 'purple' | 'teal' | 'green' | 'cyan';

const PASTEL_STYLES: Record<
  PastelTone,
  { bg: string; iconBg: string; iconText: string; badgeBg: string; badgeText: string; border: string }
> = {
  orange: {
    bg: 'bg-[#FFF0E5]',
    iconBg: 'bg-[#F97316]',
    iconText: 'text-white',
    badgeBg: 'bg-white/75',
    badgeText: 'text-[#C2410C]',
    border: 'border-[#FDE0C8]',
  },
  blue: {
    bg: 'bg-[#E9EFFF]',
    iconBg: 'bg-[#3B82F6]',
    iconText: 'text-white',
    badgeBg: 'bg-white/75',
    badgeText: 'text-[#1D4ED8]',
    border: 'border-[#D5E1FF]',
  },
  purple: {
    bg: 'bg-[#F3E8FF]',
    iconBg: 'bg-[#9333EA]',
    iconText: 'text-white',
    badgeBg: 'bg-white/75',
    badgeText: 'text-[#7E22CE]',
    border: 'border-[#E6D1FF]',
  },
  teal: {
    bg: 'bg-[#E0F5F2]',
    iconBg: 'bg-[#0D9488]',
    iconText: 'text-white',
    badgeBg: 'bg-white/75',
    badgeText: 'text-[#0F766E]',
    border: 'border-[#C2EAE4]',
  },
  green: {
    bg: 'bg-[#E9F8E8]',
    iconBg: 'bg-[#16A34A]',
    iconText: 'text-white',
    badgeBg: 'bg-white/75',
    badgeText: 'text-[#15803D]',
    border: 'border-[#CEEED0]',
  },
  cyan: {
    bg: 'bg-[#E5F5FF]',
    iconBg: 'bg-[#0284C7]',
    iconText: 'text-white',
    badgeBg: 'bg-white/75',
    badgeText: 'text-[#0369A1]',
    border: 'border-[#C9EAFF]',
  },
};

export interface PastelStatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: string;
  icon: React.ReactNode;
  tone: PastelTone;
  onClick?: () => void;
}

export const PastelStatCard: React.FC<PastelStatCardProps> = ({
  title,
  value,
  subtitle,
  trend,
  icon,
  tone,
  onClick,
}) => {
  const s = PASTEL_STYLES[tone];
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`${s.bg} border ${s.border} rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 transition-all hover:shadow-sm ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`h-9 w-9 rounded-full ${s.iconBg} ${s.iconText} flex items-center justify-center shrink-0 shadow-xs`}>
          {icon}
        </div>
        {trend && (
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${s.badgeBg} ${s.badgeText} whitespace-nowrap`}>
            {trend}
          </span>
        )}
      </div>
      <div>
        <p className="text-[11px] font-medium text-[#14213D]/70 leading-tight">{title}</p>
        <p className="text-xl sm:text-2xl font-bold text-[#14213D] tabular-nums leading-tight mt-0.5">
          {value}
        </p>
        {subtitle && (
          <p className="text-[11px] text-[#64748B] mt-0.5 truncate">{subtitle}</p>
        )}
      </div>
    </div>
  );
};

export const DashboardHeader: React.FC<{
  title: string;
  subtitle: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ title, subtitle, meta, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#14213D]">{title}</h1>
        {meta}
      </div>
      <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">{subtitle}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, right, children, className = '' }) => (
  <div className={`bg-white rounded-2xl border border-[#EAE3E3] p-4 sm:p-5 ${className}`}>
    <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
      <div>
        <h2 className="text-sm font-bold text-[#14213D]">{title}</h2>
        {subtitle && <p className="text-[11px] text-[#64748B] mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
    {children}
  </div>
);

export interface CalendarEventItem {
  date: string; // YYYY-MM-DD
  title: string;
  time?: string;
  type: 'exam' | 'assignment' | 'live' | 'event';
}

const EVENT_COLORS: Record<CalendarEventItem['type'], { dot: string; bg: string; text: string; label: string }> = {
  exam: { dot: 'bg-[#FF6B5B]', bg: 'bg-[#FFF0E5]', text: 'text-[#C2410C]', label: 'Exam' },
  assignment: { dot: 'bg-[#3B82F6]', bg: 'bg-[#E9EFFF]', text: 'text-[#1D4ED8]', label: 'Deadline' },
  live: { dot: 'bg-[#0D9488]', bg: 'bg-[#E0F5F2]', text: 'text-[#0F766E]', label: 'Live Class' },
  event: { dot: 'bg-[#9333EA]', bg: 'bg-[#F3E8FF]', text: 'text-[#7E22CE]', label: 'Event' },
};

const DEFAULT_EVENTS: CalendarEventItem[] = [
  { date: '2026-12-31', title: 'Physics Ch 2 Gate Review', time: '10:30 AM', type: 'live' },
  { date: '2027-01-04', title: 'Mathematics Unit Test', time: '09:00 AM', type: 'exam' },
  { date: '2027-01-06', title: 'Chemistry Lab Worksheet Due', time: '05:00 PM', type: 'assignment' },
  { date: '2027-01-12', title: 'Faculty & Parent Connect', time: '02:30 PM', type: 'event' },
  { date: '2026-12-18', title: 'English Literature Viva', time: '11:00 AM', type: 'exam' },
  { date: '2026-12-22', title: 'CS Python Mini-Project', time: '04:00 PM', type: 'assignment' },
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const AcademicCalendarWidget: React.FC<{
  events?: CalendarEventItem[];
  title?: string;
}> = ({ events = DEFAULT_EVENTS, title = 'Academic Calendar' }) => {
  const today = new Date(2026, 11, 31); // matches app session date
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(fmtDate(today));

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr: Array<{ day: number | null; key: string }> = [];
    for (let i = 0; i < firstDay; i++) arr.push({ day: null, key: `empty-${i}` });
    for (let d = 1; d <= daysInMonth; d++) {
      arr.push({ day: d, key: fmtDate(new Date(viewYear, viewMonth, d)) });
    }
    return arr;
  }, [viewYear, viewMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    events.forEach((ev) => {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    });
    return map;
  }, [events]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else setViewMonth((m) => m - 1);
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else setViewMonth((m) => m + 1);
  };

  const selectedEvents = eventsByDate[selectedDate] || [];
  const todayStr = fmtDate(today);

  return (
    <div className="bg-white rounded-2xl border border-[#EAE3E3] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <CalendarIcon className="h-4 w-4 text-[#FF6B5B]" />
          <h3 className="text-sm font-bold text-[#14213D]">{title}</h3>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={prevMonth}
            className="p-1 rounded-lg hover:bg-[#F4EDED] text-[#14213D]"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-semibold text-[#14213D] min-w-[96px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            className="p-1 rounded-lg hover:bg-[#F4EDED] text-[#14213D]"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
        {WEEKDAYS.map((w) => (
          <span key={w} className="text-[10px] font-semibold text-[#64748B] py-1">
            {w}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {cells.map((c) => {
          if (!c.day) return <span key={c.key} className="h-8" />;
          const dayEvents = eventsByDate[c.key] || [];
          const isSelected = c.key === selectedDate;
          const isToday = c.key === todayStr;
          return (
            <button
              type="button"
              key={c.key}
              onClick={() => setSelectedDate(c.key)}
              className={`h-8 rounded-lg text-[11px] font-medium flex flex-col items-center justify-center relative transition-colors ${
                isSelected
                  ? 'bg-[#14213D] text-white font-semibold'
                  : isToday
                  ? 'bg-[#FF6B5B]/15 text-[#14213D] font-bold'
                  : 'text-[#14213D] hover:bg-[#F4EDED]'
              }`}
            >
              <span className="leading-none tabular-nums">{c.day}</span>
              {dayEvents.length > 0 && (
                <span className="flex items-center gap-0.5 mt-0.5">
                  {dayEvents.slice(0, 3).map((ev, idx) => (
                    <span
                      key={idx}
                      className={`h-1 w-1 rounded-full ${isSelected ? 'bg-[#FF6B5B]' : EVENT_COLORS[ev.type].dot}`}
                    />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected date details */}
      <div className="mt-3 pt-3 border-t border-[#EAE3E3] space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          })}
        </p>
        {selectedEvents.length === 0 ? (
          <p className="text-xs text-[#64748B]">No scheduled events on this date.</p>
        ) : (
          selectedEvents.map((ev, i) => {
            const st = EVENT_COLORS[ev.type];
            return (
              <div key={i} className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl ${st.bg}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`h-2 w-2 rounded-full shrink-0 ${st.dot}`} />
                  <p className="text-xs font-semibold text-[#14213D] truncate">{ev.title}</p>
                </div>
                {ev.time && (
                  <span className={`text-[10px] font-medium ${st.text} shrink-0 tabular-nums`}>
                    {ev.time}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export interface DonutSlice {
  name: string;
  value: number;
  color: string;
}

export const SummaryDonutWidget: React.FC<{
  title: string;
  centerValue: string;
  centerLabel: string;
  data: DonutSlice[];
}> = ({ title, centerValue, centerLabel, data }) => {
  const total = data.reduce((sum, d) => sum + d.value, 0) || 1;
  return (
    <div className="bg-white rounded-2xl border border-[#EAE3E3] p-4">
      <h3 className="text-sm font-bold text-[#14213D] mb-2">{title}</h3>
      <div className="flex items-center gap-3">
        <div className="relative h-28 w-28 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                innerRadius={34}
                outerRadius={50}
                paddingAngle={2}
                strokeWidth={0}
              >
                {data.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  borderRadius: '10px',
                  border: '1px solid #EAE3E3',
                  fontSize: '11px',
                  padding: '6px 10px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-base font-bold text-[#14213D] tabular-nums leading-none">
              {centerValue}
            </span>
            <span className="text-[10px] text-[#64748B] mt-0.5">{centerLabel}</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          {data.map((d) => {
            const pct = Math.round((d.value / total) * 100);
            return (
              <div key={d.name} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 text-[#14213D] font-medium truncate">
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </span>
                  <span className="font-semibold text-[#14213D] tabular-nums">{pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#F4EDED] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: d.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface FeedItem {
  title: string;
  meta: string;
  badge?: string;
  tone?: PastelTone;
  onClick?: () => void;
}

export const CompactFeedWidget: React.FC<{
  title: string;
  items: FeedItem[];
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, items, actionLabel, onAction }) => (
  <div className="bg-white rounded-2xl border border-[#EAE3E3] p-4">
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-sm font-bold text-[#14213D]">{title}</h3>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="text-[11px] font-semibold text-[#FF6B5B] hover:underline"
        >
          {actionLabel}
        </button>
      )}
    </div>
    <div className="space-y-2">
      {items.map((item, idx) => {
        const st = PASTEL_STYLES[item.tone || 'blue'];
        return (
          <div
            key={idx}
            onClick={item.onClick}
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border border-[#F1EBEB] hover:bg-[#FBF8F8] transition-colors ${
              item.onClick ? 'cursor-pointer' : ''
            }`}
          >
            <span className={`h-2 w-2 rounded-full mt-1.5 shrink-0 ${st.iconBg}`} />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[#14213D] truncate">{item.title}</p>
              <p className="text-[11px] text-[#64748B] flex items-center gap-1 mt-0.5 truncate">
                <Clock className="h-3 w-3 shrink-0" />
                {item.meta}
              </p>
            </div>
            {item.badge && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${st.bg} ${st.badgeText}`}>
                {item.badge}
              </span>
            )}
          </div>
        );
      })}
    </div>
  </div>
);
