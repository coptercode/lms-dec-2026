import React, { useState } from 'react';

interface StudyHourDatum {
  day: string;
  math: number;
  science: number;
  humanities: number;
}

export const WeeklyStudyChart: React.FC<{ data: StudyHourDatum[] }> = ({ data }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const maxTotal = Math.max(...data.map((d) => d.math + d.science + d.humanities), 4);
  const yMax = Math.ceil(maxTotal);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5770]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#55B3A7]" />
            Science
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F5BD08]" />
            Math
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#FF7163]" />
            Humanities
          </span>
        </div>
        {hoveredIndex !== null && (
          <span className="font-medium text-[#19162F] tabular-nums">
            {data[hoveredIndex].day}: {(data[hoveredIndex].math + data[hoveredIndex].science + data[hoveredIndex].humanities).toFixed(1)} hrs total
          </span>
        )}
      </div>

      <div className="relative h-52 flex items-end gap-3 pt-6 pb-2 px-1">
        {/* Horizontal guide lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
          <div
            key={frac}
            className="absolute left-7 right-0 border-t border-dashed border-[#19162F]/[0.08] pointer-events-none"
            style={{ bottom: `calc(${frac * 100}% * 0.78 + 26px)` }}
          >
            <span className="absolute -left-7 -top-2 text-[11px] text-[#5A5770] tabular-nums">
              {Math.round(frac * yMax)}h
            </span>
          </div>
        ))}

        <div className="flex-1 ml-7 flex items-end justify-between gap-2 sm:gap-3 h-full relative z-10">
          {data.map((d, i) => {
            const total = d.math + d.science + d.humanities;
            const totalPct = (total / yMax) * 78;
            const sciPct = (d.science / total) * 100;
            const mathPct = (d.math / total) * 100;
            const humPct = (d.humanities / total) * 100;
            const isHovered = hoveredIndex === i;

            return (
              <button
                key={d.day}
                type="button"
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                onFocus={() => setHoveredIndex(i)}
                onBlur={() => setHoveredIndex(null)}
                className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer bg-transparent border-0 p-0"
                aria-label={`${d.day}: ${total.toFixed(1)} hours studied`}
              >
                <div
                  className={`w-full max-w-[34px] rounded-xl overflow-hidden flex flex-col-reverse gap-0.5 transition-transform duration-150 ${
                    isHovered ? 'scale-y-105' : ''
                  }`}
                  style={{ height: `${Math.max(totalPct, 8)}%`, transformOrigin: 'bottom' }}
                >
                  <div className="w-full bg-[#55B3A7] rounded-b-lg" style={{ height: `${sciPct}%` }} />
                  <div className="w-full bg-[#F5BD08]" style={{ height: `${mathPct}%` }} />
                  <div className="w-full bg-[#FF7163] rounded-t-lg" style={{ height: `${humPct}%` }} />
                </div>
                <span
                  className={`mt-2.5 text-xs transition-colors ${
                    isHovered ? 'font-semibold text-[#19162F]' : 'text-[#5A5770]'
                  }`}
                >
                  {d.day}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const AttendanceDonut: React.FC<{
  present: number;
  late: number;
  excused: number;
  absent: number;
  label?: string;
}> = ({ present, late, excused, absent, label = 'Attendance' }) => {
  const total = Math.max(present + late + excused + absent, 1);
  const rate = Math.round(((present + late * 0.5) / total) * 100);
  const r = 42;
  const circ = 2 * Math.PI * r;

  const segments = [
    { name: 'Present', value: present, color: '#55B3A7' },
    { name: 'Late', value: late, color: '#F5BD08' },
    { name: 'Excused', value: excused, color: '#F5B5BE' },
    { name: 'Absent', value: absent, color: '#FF7163' },
  ];

  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-32 h-32 shrink-0">
        <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle cx="55" cy="55" r={r} fill="none" stroke="#F1F3F5" strokeWidth="14" />
          {segments.map((seg) => {
            if (seg.value <= 0) return null;
            const len = (seg.value / total) * circ;
            const currentOffset = offset;
            offset += len;
            return (
              <circle
                key={seg.name}
                cx="55"
                cy="55"
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth="14"
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={-currentOffset}
                strokeLinecap="butt"
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-[#19162F] tabular-nums leading-none">{rate}%</span>
          <span className="text-[11px] text-[#5A5770] mt-1">{label}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 w-full">
        {segments.map((seg) => (
          <div key={seg.name} className="flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 text-[#5A5770]">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
              {seg.name}
            </span>
            <span className="font-semibold text-[#19162F] tabular-nums">{seg.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

interface TrendDatum {
  label: string;
  primary: number;
  secondary?: number;
}

export const SmoothTrendChart: React.FC<{
  data: TrendDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  unit?: string;
  min?: number;
  max?: number;
  primaryColor?: string;
  secondaryColor?: string;
}> = ({
  data,
  primaryLabel,
  secondaryLabel,
  unit = '%',
  min = 70,
  max = 100,
  primaryColor = '#55B3A7',
  secondaryColor = '#FF7163',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 420;
  const h = 160;
  const padL = 34;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (i: number) => padL + (data.length <= 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const toY = (v: number) => padT + plotH - ((v - min) / (max - min)) * plotH;

  const primaryPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(d.primary)}`).join(' ');
  const areaPath = `${primaryPath} L ${toX(data.length - 1)} ${padT + plotH} L ${toX(0)} ${padT + plotH} Z`;
  const secondaryPath =
    secondaryLabel && data.every((d) => typeof d.secondary === 'number')
      ? data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(d.secondary as number)}`).join(' ')
      : '';

  const active = hoverIdx !== null ? data[hoverIdx] : data[data.length - 1];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5770]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: primaryColor }} />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: secondaryColor }} />
              {secondaryLabel}
            </span>
          )}
        </div>
        <span className="font-medium text-[#19162F] tabular-nums">
          {active.label}: {active.primary}
          {unit}
          {secondaryLabel && typeof active.secondary === 'number' ? ` · ${active.secondary}${unit}` : ''}
        </span>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 overflow-visible" role="img" aria-label={primaryLabel}>
        {[0, 0.5, 1].map((frac) => {
          const val = Math.round(min + frac * (max - min));
          const y = padT + plotH - frac * plotH;
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(25,22,47,0.08)" strokeDasharray="4 4" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#5A5770">
                {val}
                {unit}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={primaryColor} fillOpacity="0.12" />
        <path d={primaryPath} fill="none" stroke={primaryColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

        {secondaryPath && (
          <path
            d={secondaryPath}
            fill="none"
            stroke={secondaryColor}
            strokeWidth="2.2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {data.map((d, i) => (
          <g
            key={d.label}
            className="cursor-pointer"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <circle cx={toX(i)} cy={toY(d.primary)} r={hoverIdx === i ? 6 : 4.2} fill="#FFFFFF" stroke={primaryColor} strokeWidth="2.5" />
            {secondaryLabel && typeof d.secondary === 'number' && (
              <circle cx={toX(i)} cy={toY(d.secondary)} r="3.4" fill={secondaryColor} />
            )}
            <text x={toX(i)} y={h - 6} textAnchor="middle" fontSize="11" fill={hoverIdx === i ? '#19162F' : '#5A5770'} fontWeight={hoverIdx === i ? 600 : 400}>
              {d.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};
